// Segmented Session Audio Recorder & Cross-Device Synchronized Pin Player
// Records up to 45+ minutes in lightweight 24kbps Opus segments (5 min each, ~900 KB)
// persisted immediately to IndexedDB, uploaded to Drive, and lazily fetched on ANY device.
import { fetchMediaFromDrive, listSessionAudioFromDrive, uploadAudioToDrive } from "./api.js";

const DB_NAME = "quranic-session-audio";
const DB_VERSION = 1;
const STORE_NAME = "segments";
const SEGMENT_DURATION_MS = 5 * 60 * 1000; // 5 minutes per segment (~900 KB at 24kbps)

function openAudioDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("bySession", "sessionId", { unique: false });
      }
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

export async function saveAudioSegment(record) {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function getSessionAudioSegments(sessionId) {
  if (!sessionId) return [];
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const idx = tx.objectStore(STORE_NAME).index("bySession");
    const req = idx.getAll(sessionId);
    tx.oncomplete = () => {
      db.close();
      const list = (req.result || []).sort((a, b) => a.index - b.index);
      resolve(list);
    };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export function formatAudioTime(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function pickSupportedMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl, fallbackMime = "audio/webm") {
  const str = String(dataUrl || "");
  const parts = str.split(",");
  const mimeMatch = (parts[0] || "").match(/data:([^;,]+)/);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const bin = atob(parts[1] || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// In-memory media cache for resolved Drive files (summary voice notes, pin voice notes, proof images)
const mediaCache = new Map();

export async function resolveMediaDataUrl(studentId, fileId, inlineDataUrl = null) {
  if (inlineDataUrl && typeof inlineDataUrl === "string" && inlineDataUrl.startsWith("data:")) {
    return inlineDataUrl;
  }
  if (!studentId || !fileId || fileId === "saved") return inlineDataUrl || null;
  const cacheKey = `${studentId}::${fileId}`;
  if (mediaCache.has(cacheKey)) return mediaCache.get(cacheKey);
  try {
    const res = await fetchMediaFromDrive(studentId, fileId);
    if (res?.ok && res.dataUrl) {
      mediaCache.set(cacheKey, res.dataUrl);
      return res.dataUrl;
    }
  } catch (err) {
    console.warn("Gagal memuat media dari Drive:", err?.message || err);
  }
  return inlineDataUrl || null;
}

// Active module-level recording state (survives step navigation re-renders)
const recState = {
  recording: false,
  sessionId: null,
  studentId: null,
  startedAt: 0,
  baseOffsetMs: 0,
  segmentIndex: 0,
  segmentStartedAt: 0,
  segmentStartOffsetMs: 0,
  stream: null,
  micStream: null,
  systemStream: null,
  audioCtx: null,
  audioDest: null,
  micSource: null,
  systemSource: null,
  hasSystemAudio: false,
  recorder: null,
  chunks: [],
  sliceTimer: null,
  onSegmentSaved: null,
  pendingFlush: null,
  pendingUploads: [],
  uploadedManifest: new Map(), // sessionId -> Map(index -> manifest entry)
  listeners: new Set(),
};

function notifyRecListeners() {
  const snap = getRecordingStatus();
  recState.listeners.forEach((fn) => {
    try { fn(snap); } catch { /* ignore */ }
  });
}

export function subscribeRecordingStatus(fn) {
  recState.listeners.add(fn);
  return () => recState.listeners.delete(fn);
}

export function getRecordingStatus() {
  const elapsedMs = recState.recording
    ? recState.baseOffsetMs + Math.max(0, Date.now() - recState.startedAt)
    : recState.baseOffsetMs;
  return {
    recording: recState.recording,
    sessionId: recState.sessionId,
    elapsedMs,
    segmentCount: recState.segmentIndex,
    startedAt: recState.startedAt,
    hasSystemAudio: recState.hasSystemAudio,
  };
}

export function getCurrentAudioOffsetMs(sessionId) {
  if (!recState.recording || !sessionId || recState.sessionId !== sessionId) return null;
  return recState.baseOffsetMs + Math.max(0, Date.now() - recState.startedAt);
}

function recordManifestEntry(sessionId, entry) {
  if (!sessionId || !entry) return;
  let map = recState.uploadedManifest.get(sessionId);
  if (!map) {
    map = new Map();
    recState.uploadedManifest.set(sessionId, map);
  }
  map.set(entry.index, entry);
}

export async function getSessionAudioManifest(sessionId) {
  const segs = await getSessionAudioSegments(sessionId);
  const memMap = recState.uploadedManifest.get(sessionId);
  return segs
    .map((s) => {
      const mem = memMap?.get(s.index);
      const fileId = mem?.fileId || s.driveFileId || "";
      if (!fileId) return null;
      return {
        index: s.index,
        fileId,
        startOffsetMs: s.startOffsetMs || 0,
        durationMs: s.durationMs || 0,
        mimeType: s.mimeType || "audio/webm",
        ext: s.ext || "webm",
        sizeKb: s.sizeKb || 0,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.index - b.index);
}

async function flushCurrentSegment(mimeType, sessionId, studentId, startOffsetMs, startedAt) {
  if (!recState.chunks.length || !sessionId) return null;
  const blob = new Blob(recState.chunks, { type: mimeType || "audio/webm" });
  recState.chunks = [];
  const durationMs = Math.max(500, Date.now() - startedAt);
  const idx = recState.segmentIndex++;
  const ext = (mimeType || "").includes("mp4") ? "m4a" : "webm";
  const record = {
    id: `${sessionId}_seg_${idx}`,
    sessionId,
    studentId,
    index: idx,
    startOffsetMs: Math.max(0, startOffsetMs),
    durationMs,
    mimeType: blob.type || mimeType || "audio/webm",
    ext,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    driveFileId: "",
    blob,
    createdAt: new Date().toISOString(),
  };
  await saveAudioSegment(record);

  const uploadTask = (async () => {
    try {
      const dataUrl = await blobToDataUrl(blob);
      const res = typeof recState.onSegmentSaved === "function"
        ? await recState.onSegmentSaved({ ...record, dataUrl })
        : await uploadAudioToDrive(studentId, `${sessionId}_seg${idx}.${ext}`, dataUrl);
      if (res?.ok && res.fileId) {
        record.driveFileId = res.fileId;
        await saveAudioSegment(record);
        const manifestEntry = {
          index: idx,
          fileId: res.fileId,
          startOffsetMs: record.startOffsetMs,
          durationMs: record.durationMs,
          mimeType: record.mimeType,
          ext: record.ext,
          sizeKb: record.sizeKb,
        };
        recordManifestEntry(sessionId, manifestEntry);
        return manifestEntry;
      }
    } catch (err) {
      console.warn("Gagal mengunggah segmen audio ke Drive:", err?.message || err);
    }
    return null;
  })();

  recState.pendingUploads.push({ sessionId, promise: uploadTask });
  uploadTask.finally(() => {
    recState.pendingUploads = recState.pendingUploads.filter((u) => u.promise !== uploadTask);
  });

  notifyRecListeners();
  return record;
}

export function hasPendingAudioUploads(sessionId) {
  return recState.pendingUploads.some((u) => !sessionId || u.sessionId === sessionId);
}

export function onPendingAudioUploadsSettled(sessionId, callback) {
  if (typeof callback !== "function") return;
  const tasks = recState.pendingUploads
    .filter((u) => !sessionId || u.sessionId === sessionId)
    .map((u) => u.promise);
  if (!tasks.length) return;
  Promise.allSettled(tasks).then(async () => {
    try {
      const manifest = await getSessionAudioManifest(sessionId);
      if (manifest.length) await callback(manifest);
    } catch { /* ignore */ }
  });
}

export async function flushPendingAudioUploads(sessionId, timeoutMs = 2500) {
  if (recState.pendingFlush) {
    await Promise.race([
      recState.pendingFlush.catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, Math.min(timeoutMs, 2000))),
    ]);
  }
  const tasks = recState.pendingUploads
    .filter((u) => !sessionId || u.sessionId === sessionId)
    .map((u) => u.promise);
  if (tasks.length) {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }
  return getSessionAudioManifest(sessionId);
}

function startNewMediaRecorderSlice(mimeType) {
  if (!recState.stream || !recState.recording) return;
  const options = { audioBitsPerSecond: 24000 };
  if (mimeType) options.mimeType = mimeType;
  const mr = new MediaRecorder(recState.stream, options);
  const sliceSessionId = recState.sessionId;
  const sliceStudentId = recState.studentId;
  const sliceStartedAt = Date.now();
  const sliceStartOffsetMs = recState.baseOffsetMs + Math.max(0, sliceStartedAt - recState.startedAt);
  recState.recorder = mr;
  recState.chunks = [];
  recState.segmentStartedAt = sliceStartedAt;
  recState.segmentStartOffsetMs = sliceStartOffsetMs;
  mr.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) recState.chunks.push(ev.data);
  };
  mr.onstop = () => {
    const flushPromise = flushCurrentSegment(
      mimeType,
      sliceSessionId,
      sliceStudentId,
      sliceStartOffsetMs,
      sliceStartedAt
    );
    recState.pendingFlush = flushPromise;
    if (recState.recording && recState.stream) {
      startNewMediaRecorderSlice(mimeType);
    }
    return flushPromise;
  };
  mr.start(1000);
  clearTimeout(recState.sliceTimer);
  recState.sliceTimer = setTimeout(() => {
    if (recState.recording && recState.recorder && recState.recorder.state === "recording") {
      recState.recorder.stop();
    }
  }, SEGMENT_DURATION_MS);
}

export async function startSessionRecording({ sessionId, studentId, onSegmentSaved } = {}) {
  if (!sessionId) throw new Error("ID sesi diperlukan untuk merekam.");
  if (recState.recording && recState.sessionId === sessionId) return getRecordingStatus();
  if (recState.recording) await stopSessionRecording();

  const existing = await getSessionAudioSegments(sessionId);
  const existingDuration = existing.reduce((sum, seg) => sum + (seg.durationMs || 0), 0);

  // Disable echoCancellation & noiseSuppression so student's voice (in-room or via speaker)
  // is NOT filtered out as echo/background noise by Chrome.
  const micStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
  });
  const mimeType = pickSupportedMimeType();

  let recordStream = micStream;
  let audioCtx = null;
  let audioDest = null;
  let micSource = null;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") await audioCtx.resume().catch(() => {});
      audioDest = audioCtx.createMediaStreamDestination();
      micSource = audioCtx.createMediaStreamSource(micStream);
      micSource.connect(audioDest);
      recordStream = audioDest.stream;
    }
  } catch (err) {
    console.warn("AudioContext mixer tidak tersedia, menggunakan stream mikrofon langsung:", err?.message || err);
  }

  recState.recording = true;
  recState.sessionId = sessionId;
  recState.studentId = studentId || null;
  recState.startedAt = Date.now();
  recState.baseOffsetMs = existingDuration;
  recState.segmentIndex = existing.length;
  recState.micStream = micStream;
  recState.systemStream = null;
  recState.audioCtx = audioCtx;
  recState.audioDest = audioDest;
  recState.micSource = micSource;
  recState.systemSource = null;
  recState.hasSystemAudio = false;
  recState.stream = recordStream;
  recState.onSegmentSaved = onSegmentSaved || null;

  startNewMediaRecorderSlice(mimeType);
  notifyRecListeners();
  return getRecordingStatus();
}

export function detachSystemAudioFromRecording() {
  if (recState.systemSource) {
    try { recState.systemSource.disconnect(); } catch { /* ignore */ }
    recState.systemSource = null;
  }
  if (recState.systemStream) {
    try { recState.systemStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    recState.systemStream = null;
  }
  recState.hasSystemAudio = false;
  notifyRecListeners();
}

export async function attachSystemAudioToRecording() {
  if (!recState.recording) {
    throw new Error("Mulai rekaman sesi terlebih dahulu sebelum menambahkan audio siswa.");
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error("Browser ini belum mendukung tangkapan audio tab/sistem. Gunakan speaker tanpa headset agar suara siswa masuk ke mikrofon.");
  }
  if (!recState.audioCtx || !recState.audioDest) {
    throw new Error("Mixer audio tidak aktif pada perangkat ini.");
  }

  detachSystemAudioFromRecording();

  const systemStream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });

  const audioTracks = systemStream.getAudioTracks();
  if (!audioTracks.length) {
    try { systemStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    throw new Error("Audio tab/sistem tidak dicentang. Saat memilih tab Meet/Zoom/WA, pastikan centang 'Bagikan audio tab' (Share tab audio).");
  }

  if (recState.audioCtx.state === "suspended") {
    await recState.audioCtx.resume().catch(() => {});
  }

  const audioOnlyStream = new MediaStream(audioTracks);
  const systemSource = recState.audioCtx.createMediaStreamSource(audioOnlyStream);
  systemSource.connect(recState.audioDest);

  recState.systemStream = systemStream;
  recState.systemSource = systemSource;
  recState.hasSystemAudio = true;

  audioTracks[0].onended = () => {
    detachSystemAudioFromRecording();
  };

  notifyRecListeners();
  return getRecordingStatus();
}

export async function stopSessionRecording() {
  if (!recState.recording) {
    if (recState.pendingFlush) {
      await Promise.race([
        recState.pendingFlush.catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
    }
    return getRecordingStatus();
  }
  clearTimeout(recState.sliceTimer);
  recState.recording = false;
  const elapsed = recState.baseOffsetMs + Math.max(0, Date.now() - recState.startedAt);
  recState.baseOffsetMs = elapsed;

  try {
    const mr = recState.recorder;
    if (mr && mr.state !== "inactive") {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(done, 2500);
        const prevStop = mr.onstop;
        mr.onstop = async (ev) => {
          try {
            if (prevStop) {
              await Promise.race([
                Promise.resolve(prevStop(ev)).catch(() => {}),
                new Promise((r) => setTimeout(r, 2000)),
              ]);
            }
          } finally {
            done();
          }
        };
        try { mr.stop(); } catch { done(); }
      });
    }
    if (recState.pendingFlush) {
      await Promise.race([
        recState.pendingFlush.catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
      recState.pendingFlush = null;
    }
  } finally {
    if (recState.systemSource) {
      try { recState.systemSource.disconnect(); } catch { /* ignore */ }
      recState.systemSource = null;
    }
    if (recState.micSource) {
      try { recState.micSource.disconnect(); } catch { /* ignore */ }
      recState.micSource = null;
    }
    if (recState.systemStream) {
      try { recState.systemStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      recState.systemStream = null;
    }
    if (recState.micStream) {
      try { recState.micStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      recState.micStream = null;
    }
    if (recState.stream) {
      try { recState.stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      recState.stream = null;
    }
    if (recState.audioCtx) {
      try { recState.audioCtx.close().catch(() => {}); } catch { /* ignore */ }
      recState.audioCtx = null;
    }
    recState.audioDest = null;
    recState.hasSystemAudio = false;
    recState.recorder = null;
    notifyRecListeners();
  }
  return getRecordingStatus();
}

// Loads session audio segments from IndexedDB, or fetches them from Google Drive on another device!
export async function ensureSessionAudioSegments(sessionId, studentId = null, sessionObj = null) {
  if (!sessionId) return [];
  const local = await getSessionAudioSegments(sessionId);
  if (local.length) return local;

  const sid = studentId || sessionObj?.studentId || "";
  if (!sid) return [];

  let entries = [];
  if (Array.isArray(sessionObj?.audioSegments) && sessionObj.audioSegments.length) {
    entries = [...sessionObj.audioSegments].sort((a, b) => (a.index || 0) - (b.index || 0));
  } else if (sessionObj?.fullAudioFileId && sessionObj.fullAudioFileId !== "saved") {
    entries = [{
      index: 0,
      fileId: sessionObj.fullAudioFileId,
      startOffsetMs: 0,
      durationMs: Math.max(0, Number(sessionObj.durationSec || 0) * 1000),
      mimeType: "audio/webm",
      ext: "webm",
    }];
  } else {
    try {
      const listed = await listSessionAudioFromDrive(sid, sessionId);
      if (listed?.ok && Array.isArray(listed.files) && listed.files.length) {
        entries = listed.files
          .filter((f) => !/_note\b|_proof\b/i.test(f.name || ""))
          .map((f, i) => {
            const m = /_seg(\d+)\./i.exec(f.name || "");
            const idx = m ? Number(m[1]) : i;
            return {
              index: idx,
              fileId: f.fileId,
              startOffsetMs: idx * SEGMENT_DURATION_MS,
              durationMs: 0,
              mimeType: f.mimeType || "audio/webm",
              ext: (f.name || "").endsWith(".m4a") ? "m4a" : "webm",
              sizeKb: Math.max(1, Math.round((f.size || 0) / 1024)),
            };
          })
          .sort((a, b) => a.index - b.index);
      }
    } catch (err) {
      console.warn("Gagal memeriksa daftar audio sesi di Drive:", err?.message || err);
    }
  }

  if (!entries.length) return [];

  const fetched = [];
  for (const entry of entries) {
    if (!entry.fileId) continue;
    try {
      const media = await fetchMediaFromDrive(sid, entry.fileId);
      if (media?.ok && media.dataUrl) {
        const blob = dataUrlToBlob(media.dataUrl, entry.mimeType || "audio/webm");
        const record = {
          id: `${sessionId}_seg_${entry.index}`,
          sessionId,
          studentId: sid,
          index: entry.index,
          startOffsetMs: entry.startOffsetMs || 0,
          durationMs: entry.durationMs || 0,
          mimeType: media.mimeType || entry.mimeType || blob.type || "audio/webm",
          ext: entry.ext || ((media.mimeType || "").includes("mp4") ? "m4a" : "webm"),
          sizeKb: entry.sizeKb || Math.max(1, Math.round(blob.size / 1024)),
          driveFileId: entry.fileId,
          blob,
          createdAt: new Date().toISOString(),
        };
        await saveAudioSegment(record);
        fetched.push(record);
      }
    } catch (err) {
      console.warn("Gagal mengunduh segmen audio:", entry.fileId, err?.message || err);
    }
  }

  return fetched.sort((a, b) => a.index - b.index);
}

// Mounts a synchronized multi-segment audio player with clickable pin markers (loads locally OR from Drive)
export async function mountSessionAudioPlayer(
  container,
  { sessionId, studentId = null, sessionObj = null, pins = [], fallbackUrl = null } = {}
) {
  if (!container) return null;
  container.innerHTML = `<div class="muted" style="font-size:12.5px; padding:8px 0;">⏳ Memuat rekaman sesi...</div>`;

  const segments = await ensureSessionAudioSegments(sessionId, studentId, sessionObj);
  if (!container.isConnected) return null;

  if (!segments.length && !fallbackUrl) {
    container.innerHTML = `<div class="muted" style="font-size:12.5px; padding:8px 0;">Belum ada rekaman sesi utuh untuk sesi ini.</div>`;
    return null;
  }

  const urls = segments.length
    ? segments.map((s) => ({
        url: URL.createObjectURL(s.blob),
        startOffsetMs: s.startOffsetMs || 0,
        durationMs: s.durationMs || 0,
        index: s.index,
        sizeKb: s.sizeKb || 0,
      }))
    : [{ url: fallbackUrl, startOffsetMs: 0, durationMs: 0, index: 0, sizeKb: 0 }];

  const totalDurationMs = urls.reduce((sum, u) => sum + (u.durationMs || 0), 0);
  const syncedPins = pins.filter((p) => typeof p.audioOffsetMs === "number" && p.audioOffsetMs >= 0);

  let activeIdx = 0;
  container.innerHTML = `
    <div class="session-audio-player" style="background:var(--surface-subtle,#f8fafc); border:1px solid var(--border,#e2e8f0); border-radius:12px; padding:12px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <strong style="font-size:13px;">🎙️ Rekaman Sesi Utuh ${segments.length ? `(${segments.length} segmen${totalDurationMs ? ` • ${formatAudioTime(totalDurationMs)}` : ""})` : ""}</strong>
        <span class="badge badge-neutral" data-sap-seg-label>Segmen 1 / ${urls.length}</span>
      </div>
      <audio controls style="width:100%; height:36px;" data-sap-audio></audio>
      ${syncedPins.length ? `
        <div style="margin-top:8px;">
          <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:4px;">Lompat langsung ke momen pin (${syncedPins.length} pin tersinkron):</div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;" data-sap-markers>
            ${syncedPins.map((p, idx) => `
              <button type="button" class="btn btn-secondary btn-sm" data-sap-seek="${p.audioOffsetMs}" title="Putar 3 detik sebelum pin dibuat">
                ▶ #${idx + 1} ${formatAudioTime(p.audioOffsetMs)}${p.verseLabel ? ` (${p.verseLabel})` : ""}
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
    </div>
  `;

  const audioEl = container.querySelector("[data-sap-audio]");
  const segLabel = container.querySelector("[data-sap-seg-label]");

  function loadSegment(idx, seekSec = 0, autoplay = false) {
    activeIdx = Math.max(0, Math.min(urls.length - 1, idx));
    const seg = urls[activeIdx];
    if (audioEl.src !== seg.url) {
      audioEl.src = seg.url;
    }
    if (segLabel) segLabel.textContent = `Segmen ${activeIdx + 1} / ${urls.length}`;
    const applySeek = () => {
      try {
        const clamped = Number.isFinite(audioEl.duration) && audioEl.duration > 0
          ? Math.min(audioEl.duration, Math.max(0, seekSec))
          : Math.max(0, seekSec);
        audioEl.currentTime = clamped;
      } catch { /* ignore */ }
      if (autoplay) audioEl.play().catch(() => {});
    };
    if (audioEl.readyState >= 1) applySeek();
    else audioEl.addEventListener("loadedmetadata", applySeek, { once: true });
  }

  audioEl.addEventListener("ended", () => {
    if (activeIdx + 1 < urls.length) {
      loadSegment(activeIdx + 1, 0, true);
    }
  });

  function seekToMs(offsetMs, preRollMs = 3000) {
    const targetMs = Math.max(0, (Number(offsetMs) || 0) - preRollMs);
    let acc = 0;
    for (let i = 0; i < urls.length; i++) {
      const dur = urls[i].durationMs || Infinity;
      if (targetMs <= acc + dur || i === urls.length - 1) {
        loadSegment(i, (targetMs - acc) / 1000, true);
        return;
      }
      acc += dur;
    }
  }

  container.querySelectorAll("[data-sap-seek]").forEach((btn) => {
    btn.addEventListener("click", () => {
      seekToMs(Number(btn.dataset.sapSeek), 3000);
    });
  });

  loadSegment(0, 0, false);

  return {
    seekToMs,
    destroy() {
      if (segments.length) urls.forEach((u) => URL.revokeObjectURL(u.url));
    },
  };
}

// Returns a compact Data URL ONLY when there is a single segment <= 2.5 MB.
// Never concatenate separate WebM containers into one Blob (breaks seeking & playback).
export async function getSessionPlayableDataUrl(sessionId, maxBytes = 2500000) {
  const segments = await getSessionAudioSegments(sessionId);
  if (segments.length !== 1) return null;
  const blob = segments[0].blob;
  if (!blob || blob.size <= 0 || blob.size > maxBytes) return null;
  return blobToDataUrl(blob);
}

let activePinAudio = null;
export async function playSessionAudioAt(sessionId, offsetMs, optionsOrFallback = null, preRollMs = 3000) {
  if (activePinAudio) {
    try { activePinAudio.pause(); } catch { /* ignore */ }
    activePinAudio = null;
  }
  const opts = typeof optionsOrFallback === "string" || optionsOrFallback == null
    ? { fallbackUrl: optionsOrFallback || null, studentId: null, sessionObj: null }
    : optionsOrFallback;

  const segments = await ensureSessionAudioSegments(sessionId, opts.studentId, opts.sessionObj);
  const targetMs = Math.max(0, (Number(offsetMs) || 0) - preRollMs);
  let src = opts.fallbackUrl || null;
  let seekSec = targetMs / 1000;
  let revokeUrl = null;

  if (segments.length) {
    let acc = 0;
    let chosen = segments[segments.length - 1];
    let localMs = 0;
    for (const seg of segments) {
      const dur = seg.durationMs || SEGMENT_DURATION_MS;
      if (targetMs <= acc + dur) {
        chosen = seg;
        localMs = Math.max(0, targetMs - acc);
        break;
      }
      acc += dur;
    }
    revokeUrl = URL.createObjectURL(chosen.blob);
    src = revokeUrl;
    seekSec = localMs / 1000;
  }
  if (!src) return false;

  const audio = new Audio(src);
  activePinAudio = audio;
  audio.addEventListener("loadedmetadata", () => {
    try {
      const clamped = Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.min(audio.duration, Math.max(0, seekSec))
        : Math.max(0, seekSec);
      audio.currentTime = clamped;
    } catch { /* ignore */ }
    audio.play().catch(() => {});
  }, { once: true });
  audio.addEventListener("ended", () => {
    if (revokeUrl) URL.revokeObjectURL(revokeUrl);
  }, { once: true });
  audio.load();
  return true;
}
