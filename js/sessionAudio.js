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
  role: "guru",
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
    role: recState.role,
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

async function flushCurrentSegment(mimeType, sessionId, studentId, startOffsetMs, startedAt, role = "guru") {
  if (!recState.chunks.length || !sessionId) return null;
  const blob = new Blob(recState.chunks, { type: mimeType || "audio/webm" });
  recState.chunks = [];
  const durationMs = Math.max(500, Date.now() - startedAt);
  const idx = recState.segmentIndex++;
  const ext = (mimeType || "").includes("mp4") ? "m4a" : "webm";
  const track = role === "siswa" ? "siswa" : "guru";
  const safeOffset = Math.max(0, Math.round(startOffsetMs || 0));
  const record = {
    id: track === "siswa" ? `${sessionId}_student_seg_${idx}` : `${sessionId}_seg_${idx}`,
    sessionId,
    studentId,
    track,
    index: idx,
    startOffsetMs: safeOffset,
    durationMs,
    mimeType: blob.type || mimeType || "audio/webm",
    ext,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    driveFileId: "",
    blob,
    createdAt: new Date().toISOString(),
  };
  await saveAudioSegment(record);

  const fileName = track === "siswa"
    ? `${sessionId}_student_seg${idx}_off${safeOffset}.${ext}`
    : `${sessionId}_seg${idx}.${ext}`;

  const uploadTask = (async () => {
    try {
      const dataUrl = await blobToDataUrl(blob);
      const res = typeof recState.onSegmentSaved === "function"
        ? await recState.onSegmentSaved({ ...record, fileName, dataUrl })
        : await uploadAudioToDrive(studentId, fileName, dataUrl);
      if (res?.ok && res.fileId) {
        record.driveFileId = res.fileId;
        await saveAudioSegment(record);
        const manifestEntry = {
          index: idx,
          track,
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
  const sliceRole = recState.role;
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
      sliceStartedAt,
      sliceRole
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

export async function startSessionRecording({ sessionId, studentId, role = "guru", sessionStartedAt = null, onSegmentSaved } = {}) {
  if (!sessionId) throw new Error("ID sesi diperlukan untuk merekam.");
  const normalizedRole = role === "siswa" ? "siswa" : "guru";
  if (recState.recording && recState.sessionId === sessionId && recState.role === normalizedRole) return getRecordingStatus();
  if (recState.recording) await stopSessionRecording();

  const existingAll = await getSessionAudioSegments(sessionId);
  const existing = existingAll.filter((seg) => (seg.track || "guru") === normalizedRole);
  const existingDuration = existing.reduce((sum, seg) => sum + (seg.durationMs || 0), 0);

  // For student device: enable echoCancellation so student's mic captures clean student voice without echoing teacher.
  // For teacher device: disable echoCancellation/noiseSuppression so in-room or speaker audio isn't filtered out.
  const audioConstraints = normalizedRole === "siswa"
    ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    : { echoCancellation: false, noiseSuppression: false, autoGainControl: true };

  const micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
  const mimeType = pickSupportedMimeType();

  let recordStream = micStream;
  let audioCtx = null;
  let audioDest = null;
  let micSource = null;
  if (normalizedRole === "guru") {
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
  }

  const now = Date.now();
  const parsedSessionStart = sessionStartedAt ? new Date(sessionStartedAt).getTime() : 0;
  const syncedOffset = parsedSessionStart > 0 && now >= parsedSessionStart
    ? Math.min(4 * 3600 * 1000, now - parsedSessionStart)
    : existingDuration;

  recState.recording = true;
  recState.role = normalizedRole;
  recState.sessionId = sessionId;
  recState.studentId = studentId || null;
  recState.startedAt = now;
  recState.baseOffsetMs = normalizedRole === "siswa" ? syncedOffset : existingDuration;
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

function parseDriveAudioMeta(file, fallbackIndex = 0) {
  const name = String(file?.name || "");
  const isStudent = /_student_seg\d+/i.test(name);
  const idxMatch = /_seg(\d+)/i.exec(name);
  const offMatch = /_off(\d+)/i.exec(name);
  const idx = idxMatch ? Number(idxMatch[1]) : fallbackIndex;
  const startOffsetMs = offMatch ? Number(offMatch[1]) : idx * SEGMENT_DURATION_MS;
  return {
    track: isStudent ? "siswa" : "guru",
    index: idx,
    fileId: file.fileId,
    startOffsetMs,
    durationMs: 0,
    mimeType: file.mimeType || "audio/webm",
    ext: name.endsWith(".m4a") ? "m4a" : "webm",
    sizeKb: Math.max(1, Math.round((file.size || 0) / 1024)),
  };
}

// Loads BOTH guru and siswa session audio segments from IndexedDB + Google Drive!
export async function ensureSessionAudioSegments(sessionId, studentId = null, sessionObj = null) {
  if (!sessionId) return [];
  const local = (await getSessionAudioSegments(sessionId)).map((s) => ({
    ...s,
    track: s.track || (String(s.id || "").includes("_student_") ? "siswa" : "guru"),
  }));

  const sid = studentId || sessionObj?.studentId || "";
  if (!sid) return local;

  const haveLocalIds = new Set(local.map((s) => s.id));
  const haveLocalFileIds = new Set(local.map((s) => s.driveFileId).filter(Boolean));
  const hasGuruLocal = local.some((s) => s.track === "guru");
  const hasSiswaLocal = local.some((s) => s.track === "siswa");

  // Always check Drive if either track is missing locally (e.g. teacher has guru locally, needs siswa from Drive!)
  let entries = [];
  if (!hasGuruLocal || !hasSiswaLocal) {
    try {
      const listed = await listSessionAudioFromDrive(sid, sessionId);
      if (listed?.ok && Array.isArray(listed.files) && listed.files.length) {
        entries = listed.files
          .filter((f) => !/_note\b|_proof\b/i.test(f.name || ""))
          .map((f, i) => parseDriveAudioMeta(f, i));
      }
    } catch (err) {
      console.warn("Gagal memeriksa daftar audio sesi di Drive:", err?.message || err);
    }

    if (!entries.length && !hasGuruLocal) {
      if (Array.isArray(sessionObj?.audioSegments) && sessionObj.audioSegments.length) {
        entries = sessionObj.audioSegments.map((s) => ({ ...s, track: s.track || "guru" }));
      } else if (sessionObj?.fullAudioFileId && sessionObj.fullAudioFileId !== "saved") {
        entries = [{
          track: "guru",
          index: 0,
          fileId: sessionObj.fullAudioFileId,
          startOffsetMs: 0,
          durationMs: Math.max(0, Number(sessionObj.durationSec || 0) * 1000),
          mimeType: "audio/webm",
          ext: "webm",
        }];
      }
    }
  }

  const fetched = [];
  for (const entry of entries) {
    if (!entry.fileId) continue;
    const track = entry.track === "siswa" ? "siswa" : "guru";
    const segId = track === "siswa" ? `${sessionId}_student_seg_${entry.index}` : `${sessionId}_seg_${entry.index}`;
    if (haveLocalIds.has(segId) || haveLocalFileIds.has(entry.fileId)) continue;
    try {
      const media = await fetchMediaFromDrive(sid, entry.fileId);
      if (media?.ok && media.dataUrl) {
        const blob = dataUrlToBlob(media.dataUrl, entry.mimeType || "audio/webm");
        const record = {
          id: segId,
          sessionId,
          studentId: sid,
          track,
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

  return [...local, ...fetched].sort((a, b) => {
    if ((a.track || "guru") !== (b.track || "guru")) return (a.track || "guru") === "guru" ? -1 : 1;
    return (a.index || 0) - (b.index || 0);
  });
}

function findSegmentForTimeline(list, targetMs) {
  if (!list.length) return null;
  for (let i = 0; i < list.length; i++) {
    const seg = list[i];
    const start = seg.startOffsetMs || 0;
    const dur = seg.durationMs || SEGMENT_DURATION_MS;
    if (targetMs >= start && targetMs < start + dur) {
      return { idx: i, seg, localSec: Math.max(0, (targetMs - start) / 1000) };
    }
  }
  const first = list[0];
  if (targetMs < (first.startOffsetMs || 0)) return null;
  const last = list[list.length - 1];
  return { idx: list.length - 1, seg: last, localSec: Math.max(0, (targetMs - (last.startOffsetMs || 0)) / 1000) };
}

// Mounts a synchronized dual-track (Guru + Siswa merged) multi-segment audio player with clickable pin markers
export async function mountSessionAudioPlayer(
  container,
  { sessionId, studentId = null, sessionObj = null, pins = [], fallbackUrl = null } = {}
) {
  if (!container) return null;
  container.innerHTML = `<div class="muted" style="font-size:12.5px; padding:8px 0;">⏳ Memuat rekaman sesi (Guru &amp; Siswa)...</div>`;

  const allSegments = await ensureSessionAudioSegments(sessionId, studentId, sessionObj);
  if (!container.isConnected) return null;

  const guruSegs = allSegments.filter((s) => (s.track || "guru") === "guru").sort((a, b) => a.index - b.index);
  const siswaSegs = allSegments.filter((s) => s.track === "siswa").sort((a, b) => a.index - b.index);

  if (!guruSegs.length && !siswaSegs.length && !fallbackUrl) {
    container.innerHTML = `<div class="muted" style="font-size:12.5px; padding:8px 0;">Belum ada rekaman sesi utuh untuk sesi ini.</div>`;
    return null;
  }

  const primaryRaw = guruSegs.length ? guruSegs : siswaSegs;
  const secondaryRaw = guruSegs.length && siswaSegs.length ? siswaSegs : [];
  const hasDualTrack = Boolean(guruSegs.length && siswaSegs.length);

  const primaryUrls = primaryRaw.length
    ? primaryRaw.map((s) => ({
        url: URL.createObjectURL(s.blob),
        startOffsetMs: s.startOffsetMs || 0,
        durationMs: s.durationMs || 0,
        index: s.index,
        sizeKb: s.sizeKb || 0,
      }))
    : [{ url: fallbackUrl, startOffsetMs: 0, durationMs: 0, index: 0, sizeKb: 0 }];

  const secondaryUrls = secondaryRaw.map((s) => ({
    url: URL.createObjectURL(s.blob),
    startOffsetMs: s.startOffsetMs || 0,
    durationMs: s.durationMs || 0,
    index: s.index,
    sizeKb: s.sizeKb || 0,
  }));

  const totalDurationMs = primaryUrls.reduce((sum, u) => sum + (u.durationMs || 0), 0);
  const syncedPins = pins.filter((p) => typeof p.audioOffsetMs === "number" && p.audioOffsetMs >= 0);

  let activeIdx = 0;
  let activeSecIdx = -1;
  let mixMode = "both"; // "both" | "guru" | "siswa"

  container.innerHTML = `
    <div class="session-audio-player" style="background:var(--surface-subtle,#f8fafc); border:1px solid var(--border,#e2e8f0); border-radius:12px; padding:12px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <strong style="font-size:13px;">🎙️ Rekaman Sesi Utuh ${hasDualTrack ? "(Gabungan Guru + Siswa)" : guruSegs.length ? "(Guru)" : "(Siswa)"} ${primaryRaw.length ? `• ${primaryRaw.length} segmen${totalDurationMs ? ` (${formatAudioTime(totalDurationMs)})` : ""}` : ""}</strong>
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          ${hasDualTrack ? `
            <select class="form-select" data-sap-mix-mode style="padding:2px 8px; font-size:11.5px; height:26px; width:auto;">
              <option value="both">🔊 Gabungan (Guru + Siswa)</option>
              <option value="guru">🎙️ Suara Guru Saja</option>
              <option value="siswa">🧑‍🎓 Suara Siswa Saja</option>
            </select>
          ` : ""}
          <span class="badge badge-neutral" data-sap-seg-label>Segmen 1 / ${primaryUrls.length}</span>
        </div>
      </div>
      <audio controls style="width:100%; height:36px;" data-sap-audio></audio>
      ${hasDualTrack ? `<audio style="display:none;" data-sap-audio-secondary></audio>` : ""}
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
  const secAudioEl = container.querySelector("[data-sap-audio-secondary]");
  const segLabel = container.querySelector("[data-sap-seg-label]");
  const mixSelect = container.querySelector("[data-sap-mix-mode]");

  function applyMixMute() {
    if (!hasDualTrack || !secAudioEl) return;
    audioEl.muted = mixMode === "siswa";
    secAudioEl.muted = mixMode === "guru";
  }

  function syncSecondaryToPrimary(forcePlay = false) {
    if (!hasDualTrack || !secAudioEl || !secondaryUrls.length) return;
    const primarySeg = primaryUrls[activeIdx];
    const timelineMs = (primarySeg?.startOffsetMs || 0) + (audioEl.currentTime || 0) * 1000;
    const match = findSegmentForTimeline(secondaryUrls, timelineMs);
    if (!match) {
      if (!secAudioEl.paused) secAudioEl.pause();
      return;
    }
    if (activeSecIdx !== match.idx || secAudioEl.src !== match.seg.url) {
      activeSecIdx = match.idx;
      secAudioEl.src = match.seg.url;
      secAudioEl.addEventListener("loadedmetadata", () => {
        try {
          const clamped = Number.isFinite(secAudioEl.duration) && secAudioEl.duration > 0
            ? Math.min(secAudioEl.duration, Math.max(0, match.localSec))
            : Math.max(0, match.localSec);
          secAudioEl.currentTime = clamped;
        } catch { /* ignore */ }
        if (!audioEl.paused || forcePlay) secAudioEl.play().catch(() => {});
      }, { once: true });
      secAudioEl.load();
      return;
    }
    const drift = Math.abs((secAudioEl.currentTime || 0) - match.localSec);
    if (drift > 0.35 && secAudioEl.readyState >= 1) {
      try {
        const clamped = Number.isFinite(secAudioEl.duration) && secAudioEl.duration > 0
          ? Math.min(secAudioEl.duration, Math.max(0, match.localSec))
          : Math.max(0, match.localSec);
        secAudioEl.currentTime = clamped;
      } catch { /* ignore */ }
    }
    if (secAudioEl.playbackRate !== audioEl.playbackRate) {
      secAudioEl.playbackRate = audioEl.playbackRate;
    }
    if ((!audioEl.paused || forcePlay) && secAudioEl.paused) {
      secAudioEl.play().catch(() => {});
    } else if (audioEl.paused && !forcePlay && !secAudioEl.paused) {
      secAudioEl.pause();
    }
  }

  if (mixSelect) {
    mixSelect.addEventListener("change", () => {
      mixMode = mixSelect.value;
      applyMixMute();
    });
  }

  if (hasDualTrack && secAudioEl) {
    audioEl.addEventListener("play", () => { applyMixMute(); syncSecondaryToPrimary(true); });
    audioEl.addEventListener("pause", () => { if (!secAudioEl.paused) secAudioEl.pause(); });
    audioEl.addEventListener("seeking", () => syncSecondaryToPrimary(false));
    audioEl.addEventListener("seeked", () => syncSecondaryToPrimary(!audioEl.paused));
    audioEl.addEventListener("ratechange", () => { secAudioEl.playbackRate = audioEl.playbackRate; });
    audioEl.addEventListener("timeupdate", () => {
      if (!audioEl.paused) syncSecondaryToPrimary(false);
    });
  }

  function loadSegment(idx, seekSec = 0, autoplay = false) {
    activeIdx = Math.max(0, Math.min(primaryUrls.length - 1, idx));
    const seg = primaryUrls[activeIdx];
    if (audioEl.src !== seg.url) {
      audioEl.src = seg.url;
    }
    if (segLabel) segLabel.textContent = `Segmen ${activeIdx + 1} / ${primaryUrls.length}`;
    const applySeek = () => {
      try {
        const clamped = Number.isFinite(audioEl.duration) && audioEl.duration > 0
          ? Math.min(audioEl.duration, Math.max(0, seekSec))
          : Math.max(0, seekSec);
        audioEl.currentTime = clamped;
      } catch { /* ignore */ }
      if (autoplay) {
        audioEl.play().catch(() => {});
        syncSecondaryToPrimary(true);
      } else {
        syncSecondaryToPrimary(false);
      }
    };
    if (audioEl.readyState >= 1) applySeek();
    else audioEl.addEventListener("loadedmetadata", applySeek, { once: true });
  }

  audioEl.addEventListener("ended", () => {
    if (activeIdx + 1 < primaryUrls.length) {
      loadSegment(activeIdx + 1, 0, true);
    } else if (secAudioEl && !secAudioEl.paused) {
      secAudioEl.pause();
    }
  });

  function seekToMs(offsetMs, preRollMs = 3000) {
    const targetMs = Math.max(0, (Number(offsetMs) || 0) - preRollMs);
    let acc = 0;
    for (let i = 0; i < primaryUrls.length; i++) {
      const dur = primaryUrls[i].durationMs || Infinity;
      if (targetMs <= acc + dur || i === primaryUrls.length - 1) {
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

  applyMixMute();
  loadSegment(0, 0, false);

  return {
    seekToMs,
    destroy() {
      if (secAudioEl) { try { secAudioEl.pause(); } catch { /* ignore */ } }
      if (primaryRaw.length) primaryUrls.forEach((u) => URL.revokeObjectURL(u.url));
      if (secondaryUrls.length) secondaryUrls.forEach((u) => URL.revokeObjectURL(u.url));
    },
  };
}

// Returns a compact Data URL ONLY when there is a single segment <= 2.5 MB.
// Never concatenate separate WebM containers into one Blob (breaks seeking & playback).
export async function getSessionPlayableDataUrl(sessionId, maxBytes = 2500000) {
  const segments = (await getSessionAudioSegments(sessionId)).filter((s) => (s.track || "guru") === "guru");
  if (segments.length !== 1) return null;
  const blob = segments[0].blob;
  if (!blob || blob.size <= 0 || blob.size > maxBytes) return null;
  return blobToDataUrl(blob);
}

let activePinAudios = [];
export async function playSessionAudioAt(sessionId, offsetMs, optionsOrFallback = null, preRollMs = 3000) {
  activePinAudios.forEach((a) => {
    try { a.pause(); } catch { /* ignore */ }
  });
  activePinAudios = [];

  const opts = typeof optionsOrFallback === "string" || optionsOrFallback == null
    ? { fallbackUrl: optionsOrFallback || null, studentId: null, sessionObj: null }
    : optionsOrFallback;

  const allSegments = await ensureSessionAudioSegments(sessionId, opts.studentId, opts.sessionObj);
  const guruSegs = allSegments.filter((s) => (s.track || "guru") === "guru").sort((a, b) => a.index - b.index);
  const siswaSegs = allSegments.filter((s) => s.track === "siswa").sort((a, b) => a.index - b.index);
  const targetMs = Math.max(0, (Number(offsetMs) || 0) - preRollMs);

  const playTrack = (segs, fallback = null) => {
    let src = fallback;
    let seekSec = targetMs / 1000;
    let revokeUrl = null;
    if (segs.length) {
      const match = findSegmentForTimeline(segs, targetMs);
      if (!match) return false;
      revokeUrl = URL.createObjectURL(match.seg.blob);
      src = revokeUrl;
      seekSec = match.localSec;
    }
    if (!src) return false;
    const audio = new Audio(src);
    activePinAudios.push(audio);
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
  };

  const playedGuru = playTrack(guruSegs, !guruSegs.length && !siswaSegs.length ? opts.fallbackUrl || null : null);
  const playedSiswa = playTrack(siswaSegs, null);
  return playedGuru || playedSiswa;
}
