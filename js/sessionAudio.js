// Segmented Session Audio Recorder & Synchronized Pin Player
// Records up to 45+ minutes in lightweight 24kbps Opus segments (5 min each, ~900 KB)
// persisted immediately to IndexedDB so recordings never vanish on refresh or step change.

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

// Active module-level recording state (survives step navigation re-renders)
const recState = {
  recording: false,
  sessionId: null,
  studentId: null,
  startedAt: 0,
  baseOffsetMs: 0,
  segmentIndex: 0,
  segmentStartedAt: 0,
  stream: null,
  recorder: null,
  chunks: [],
  sliceTimer: null,
  onSegmentSaved: null,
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
  };
}

export function getCurrentAudioOffsetMs(sessionId) {
  if (!recState.recording || !sessionId || recState.sessionId !== sessionId) return null;
  return recState.baseOffsetMs + Math.max(0, Date.now() - recState.startedAt);
}

async function flushCurrentSegment(mimeType) {
  if (!recState.chunks.length || !recState.sessionId) return null;
  const blob = new Blob(recState.chunks, { type: mimeType || "audio/webm" });
  recState.chunks = [];
  const durationMs = Math.max(500, Date.now() - recState.segmentStartedAt);
  const startOffsetMs = Math.max(0, getCurrentAudioOffsetMs(recState.sessionId) - durationMs);
  const idx = recState.segmentIndex++;
  const ext = (mimeType || "").includes("mp4") ? "m4a" : "webm";
  const record = {
    id: `${recState.sessionId}_seg_${idx}`,
    sessionId: recState.sessionId,
    studentId: recState.studentId,
    index: idx,
    startOffsetMs,
    durationMs,
    mimeType: blob.type || mimeType || "audio/webm",
    ext,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    blob,
    createdAt: new Date().toISOString(),
  };
  await saveAudioSegment(record);
  if (typeof recState.onSegmentSaved === "function") {
    try {
      const dataUrl = await blobToDataUrl(blob);
      recState.onSegmentSaved({ ...record, dataUrl });
    } catch { /* non-fatal */ }
  }
  notifyRecListeners();
  return record;
}

function startNewMediaRecorderSlice(mimeType) {
  if (!recState.stream || !recState.recording) return;
  const options = { audioBitsPerSecond: 24000 };
  if (mimeType) options.mimeType = mimeType;
  const mr = new MediaRecorder(recState.stream, options);
  recState.recorder = mr;
  recState.chunks = [];
  recState.segmentStartedAt = Date.now();
  mr.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) recState.chunks.push(ev.data);
  };
  mr.onstop = () => {
    void flushCurrentSegment(mimeType);
    if (recState.recording && recState.stream) {
      startNewMediaRecorderSlice(mimeType);
    }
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

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const mimeType = pickSupportedMimeType();

  recState.recording = true;
  recState.sessionId = sessionId;
  recState.studentId = studentId || null;
  recState.startedAt = Date.now();
  recState.baseOffsetMs = existingDuration;
  recState.segmentIndex = existing.length;
  recState.stream = stream;
  recState.onSegmentSaved = onSegmentSaved || null;

  startNewMediaRecorderSlice(mimeType);
  notifyRecListeners();
  return getRecordingStatus();
}

export async function stopSessionRecording() {
  if (!recState.recording) return getRecordingStatus();
  clearTimeout(recState.sliceTimer);
  recState.recording = false;
  const elapsed = recState.baseOffsetMs + Math.max(0, Date.now() - recState.startedAt);
  recState.baseOffsetMs = elapsed;

  const mr = recState.recorder;
  if (mr && mr.state !== "inactive") {
    await new Promise((resolve) => {
      const prevStop = mr.onstop;
      mr.onstop = async (ev) => {
        if (prevStop) await prevStop(ev);
        resolve();
      };
      try { mr.stop(); } catch { resolve(); }
    });
  }
  if (recState.stream) {
    recState.stream.getTracks().forEach((t) => t.stop());
    recState.stream = null;
  }
  recState.recorder = null;
  notifyRecListeners();
  return getRecordingStatus();
}

// Mounts a synchronized multi-segment audio player with clickable pin markers
export async function mountSessionAudioPlayer(container, { sessionId, pins = [], fallbackUrl = null } = {}) {
  if (!container) return null;
  const segments = await getSessionAudioSegments(sessionId);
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
    <div class="session-audio-player" style="background:var(--bg-subtle,#f8fafc); border:1px solid var(--border,#e2e8f0); border-radius:12px; padding:12px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <strong style="font-size:13px;">🎙️ Rekaman Sesi Utuh ${segments.length ? `(${segments.length} segmen • ${formatAudioTime(totalDurationMs)})` : ""}</strong>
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
      try { audioEl.currentTime = Math.max(0, seekSec); } catch { /* ignore */ }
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
