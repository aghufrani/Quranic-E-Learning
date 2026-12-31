// Google Apps Script connector for authenticated account and learning data.

import { getState, updateState, updateStateRemote } from "./store.js";

export function isGasConnected() {
  return Boolean(getState().gasUrl && getState().gasUrl.trim().startsWith("https://"));
}

async function gasRequest(action, payload = null) {
  const { gasUrl, authToken } = getState();
  if (!gasUrl || !gasUrl.trim()) {
    throw new Error("URL backend belum dikonfigurasi.");
  }

  const url = payload
    ? gasUrl.trim()
    : `${gasUrl.trim()}?action=${action}${authToken ? `&token=${encodeURIComponent(authToken)}` : ""}`;
  const options = payload
    ? {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // avoids CORS preflight on GAS
        body: JSON.stringify({ action, ...payload, ...(authToken ? { token: authToken } : {}) }),
      }
    : { method: "GET" };

  if (action === "saveActiveSession" || action === "clearActiveSession" || action === "liveToken") {
    options.signal = AbortSignal.timeout?.(15000);
  }
  if (action === "archiveSession") options.signal = AbortSignal.timeout?.(90000);
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data && data.ok === false) throw new Error(data.error || `Aksi GAS ${action} gagal.`);
  return data;
}

async function authenticatedGet(action, token) {
  const { gasUrl } = getState();
  const res = await fetch(`${gasUrl.trim()}?action=${action}&token=${encodeURIComponent(token)}&t=${Date.now()}`,
    action === "getActiveSession" ? { signal: AbortSignal.timeout?.(10000) } : {});
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Gagal memuat data akun.");
  return data;
}

async function loadAccountData(token) {
  async function optional(action) {
    try {
      return await authenticatedGet(action, token);
    } catch (error) {
      if (String(error.message).includes("tidak dikenal")) return null;
      throw error;
    }
  }
  const [accountData, sessionData, scheduleData, liveData, accessData] = await Promise.all([
    authenticatedGet("getUsers", token),
    authenticatedGet("getSessions", token),
    optional("getSchedules"),
    optional("getActiveSession"),
    optional("getStudentBookAccess"),
  ]);
  const schedules = scheduleData?.schedules || [];
  const activeSession = liveData?.record?.session || null;
  if (activeSession && liveData.record.updatedAt) activeSession.remoteUpdatedAt = liveData.record.updatedAt;
  const studentBookAccess = accessData ? (accessData.access && typeof accessData.access === "object" ? accessData.access : {}) : null;
  return { users: accountData.users || [], sessions: sessionData.sessions || [], schedules, activeSession, studentBookAccess };
}

export async function loginToGas(email, password) {
  const { gasUrl } = getState();
  const response = await fetch(gasUrl.trim(), {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "login", email, password }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (!result.ok || !result.token || !result.user) throw new Error(result.error || "Login gagal.");
  try {
    const account = await loadAccountData(result.token);
    updateState((state) => {
      state.authToken = result.token;
      state.authUserId = result.user.id;
      state.currentUserId = result.user.id;
      state.activeRoute = result.user.role === "siswa" && account.activeSession ? "live" : "dashboard";
      state.users = account.users.some((u) => u.id === result.user.id)
        ? account.users : [...account.users, result.user];
      state.sessions = account.sessions;
      state.schedules = account.schedules;
      state.activeSession = account.activeSession;
      if (account.studentBookAccess) state.studentBookAccess = account.studentBookAccess;
      state.annotations = {};
      state.tajwidProgress = {};
    });
    syncBooksFromDrive().catch((err) => console.warn("Gagal memperbarui daftar buku:", err));
  } catch (err) {
    await fetch(gasUrl.trim(), {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "logout", token: result.token }),
    }).catch(() => {});
    throw err;
  }
  return result.user;
}

export async function restoreGasSession() {
  const { authToken } = getState();
  if (!authToken || !isGasConnected()) return false;
  try {
    const account = await loadAccountData(authToken);
    const user = account.users.find((u) => u.id === getState().authUserId);
    if (!user) throw new Error("Akun sesi tidak ditemukan.");
    updateState((state) => {
      state.users = account.users;
      state.sessions = account.sessions;
      state.schedules = account.schedules;
      state.activeSession = account.activeSession;
      if (account.studentBookAccess) state.studentBookAccess = account.studentBookAccess;
      state.currentUserId = user.id;
      state.annotations = state.annotations || {};
      state.tajwidProgress = state.tajwidProgress || {};
      const prevRoute = state.activeRoute;
      if (user.role === "siswa" && account.activeSession) {
        state.activeRoute = "live";
      } else if (user.role === "guru" && account.activeSession?.teacherId === user.id && prevRoute === "session") {
        state.activeRoute = "session";
      } else {
        state.activeRoute = prevRoute || "dashboard";
      }
    });
    return true;
  } catch (err) {
    const msg = String(err?.message || err || "");
    const isAuthError = /sesi.*(habis|tidak valid|berakhir|kedaluwarsa)|unauthorized|forbidden|invalid token|token.*(tidak|salah|kosong|expired|invalid)|belum masuk|login ulang|akun sesi tidak ditemukan/i.test(msg);
    if (!isAuthError && getState().currentUserId) return true;
    updateState((state) => {
      state.authToken = null;
      state.authUserId = null;
      state.currentUserId = null;
      state.users = [];
      state.sessions = [];
      state.schedules = [];
      state.activeRoute = "dashboard";
    });
    return false;
  }
}

export async function logoutFromGas() {
  const { authToken, gasUrl } = getState();
  const live = getState().activeSession;
  if (authToken && live?.teacherId === getState().currentUserId) {
    await gasRequest("clearActiveSession", { studentId:live.studentId, sessionId:live.id }).catch(() => {});
  }
  if (authToken && gasUrl) {
    await fetch(gasUrl.trim(), {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "logout", token: authToken }),
    }).catch(() => {});
  }
  updateState((state) => {
    state.authToken = null;
    state.authUserId = null;
    state.currentUserId = null;
    state.users = [];
    state.sessions = [];
    state.schedules = [];
    state.annotations = {};
    state.tajwidProgress = {};
    state.activeSession = null;
    state.activeRoute = "dashboard";
  });
}

// Only duration and action, no student identifiers or access tokens.
async function measureLive(action, request) {
  const start = performance.now();
  let status = "error";
  try {
    const result = await request();
    status = "ok";
    return result;
  } finally {
    const name = "quranic:" + action + ":" + status;
    try {
      if (performance.getEntriesByName(name, "measure").length >= 250) performance.clearMeasures(name);
      performance.measure(name, {start, end:performance.now()});
    } catch { /* Older browsers may lack User Timing Level 3. */ }
  }
}

export async function fetchActiveSession(token = getState().authToken) {
  const record = await fetchActiveSessionRecord(token);
  return record?.session || null;
}

export async function fetchActiveSessionRecord(token = getState().authToken) {
  const data = await measureLive("read", () => authenticatedGet("getActiveSession", token));
  const record = data.record || null;
  const session = record?.session;
  if (session && data.record.updatedAt) session.remoteUpdatedAt = data.record.updatedAt;
  return record;
}

export async function pollActiveSession() {
  const state = getState();
  if (state.users.find((user) => user.id === state.currentUserId)?.role !== "siswa") return;
  const remote = await fetchActiveSession();
  const current = getState().activeSession;
  if ((remote?.id || null) === (current?.id || null) && (remote?.remoteUpdatedAt || "") === (current?.remoteUpdatedAt || "")) return;
  updateStateRemote((next) => { next.activeSession = remote; });
}

export async function publishActiveSession(session) {
  return measureLive("write", () => gasRequest("saveActiveSession", { session }));
}

export async function clearActiveSession(studentId, sessionId) {
  return gasRequest("clearActiveSession", { studentId, sessionId });
}

export async function reportStudentFullscreenExit(sessionId, eventId) {
  return gasRequest("reportFullscreenExit", { sessionId, eventId });
}

export async function testGasConnection(urlToTest) {
  const res = await fetch(`${urlToTest.trim()}?action=ping`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function syncBooksFromDrive() {
  if (!isGasConnected()) throw new Error("Backend Google Apps Script tidak tersedia.");
  const data = await gasRequest("listBooks");
  if (data.ok && Array.isArray(data.books)) {
    updateState((s) => {
      data.books.forEach((b) => {
        if (/^(makhraj|tajwid)[.]pdf$/i.test(b.name)) return;
        const existing = s.books.find((x) => x.driveFileId === b.driveFileId);
        if (!existing) {
          s.books.push({
            id: `book_${b.driveFileId.slice(0, 8)}`,
            driveFileId: b.driveFileId,
            title: b.name.replace(/\.pdf$/i, ""),
            fileName: b.name,
            category: b.name.toLowerCase().includes("quran") ? "both" : "tahsin",
            size: b.sizeFormatted || "-",
            totalPages: 1,
            demoPages: [],
          });
        }
      });
    });
  }
  return data;
}

export async function saveStudentBookAccess(bookId, available) {
  if (!isGasConnected()) return { ok:true, local:true };
  return gasRequest("setStudentBookAccess", { bookId, available:Boolean(available) });
}

export async function saveAnnotationToDrive(studentId, bookId, page, pageData) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveAnnotation", { studentId, bookId, page, data: pageData });
  } catch (err) {
    console.warn("Background GAS annotation sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function fetchAnnotationFromDrive(studentId, bookId, page) {
  const { gasUrl, authToken } = getState();
  if (!isGasConnected() || !authToken) return null;
  const query = new URLSearchParams({ action:"getAnnotation", studentId, bookId, page:String(page), token:authToken });
  const response = await fetch(`${gasUrl.trim()}?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (!result.ok) throw new Error(result.error || "Gagal memuat anotasi.");
  return result.data || { strokes:[], pins:[] };
}

export function archiveSession(session, archiveId) {
  return gasRequest("archiveSession", { session, archiveId });
}

export async function uploadAudioToDrive(studentId, fileName, audioDataUrl) {
  if (!isGasConnected()) return { ok: true, local: true, audioDataUrl };
  try {
    return await gasRequest("uploadAudio", { studentId, fileName, base64DataUrl: audioDataUrl });
  } catch (err) {
    console.warn("Background GAS audio upload failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function uploadProofImageToDrive(studentId, fileName, imageDataUrl) {
  if (!isGasConnected()) return { ok: true, local: true, imageDataUrl };
  try {
    return await gasRequest("uploadProof", { studentId, fileName, base64DataUrl: imageDataUrl });
  } catch (err) {
    console.warn("Background GAS proof image upload failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function saveTemplateToDrive(templateObj) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveTemplate", { template: templateObj });
  } catch (err) {
    console.warn("Background GAS template sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function saveScheduleToDrive(schedule) {
  return gasRequest("saveSchedule", { schedule });
}

export async function deleteScheduleFromDrive(scheduleId) {
  return gasRequest("deleteSchedule", { scheduleId });
}

export async function saveUserToDrive(user, password) {
  return gasRequest("saveUser", { user, password });
}

export async function deleteUserFromDrive(userId) {
  return gasRequest("deleteUser", { userId });
}

export async function saveTajwidProgressToDrive(studentId, progressObj) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveTajwidProgress", { studentId, progress: progressObj });
  } catch (err) {
    console.warn("Background GAS tajwid sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function fetchPdfBase64FromDrive(driveFileId) {
  if (!isGasConnected()) return null;
  const data = await gasRequest(`getBookPdf&fileId=${encodeURIComponent(driveFileId)}`);
  if (data.ok && data.base64) return data.base64;
  return null;
}

export function requestLiveToken(session) {
  return gasRequest("liveToken", {sessionId:session.id, studentId:session.studentId});
}
