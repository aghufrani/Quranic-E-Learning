// Google Apps Script connector for authenticated account and learning data.

import { getState, hydrateStudentProgressFromSessions, mergeAnnotationsMap, updateState, updateStateQuiet, updateStateRemote } from "./store.js";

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
    options.signal = AbortSignal.timeout?.(10000);
  }
  if (action === "archiveSession" || action === "uploadAudio" || action === "uploadProof") {
    options.signal = AbortSignal.timeout?.(90000);
  }
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data && data.ok === false) throw new Error(data.error || `Aksi GAS ${action} gagal.`);
  return data;
}

async function authenticatedGet(action, token, extraParams = {}) {
  const { gasUrl } = getState();
  const params = new URLSearchParams({ action, token, t: String(Date.now()), ...extraParams });
  const res = await fetch(
    `${gasUrl.trim()}?${params.toString()}`,
    action === "getActiveSession" ? { signal: AbortSignal.timeout?.(10000) } : {}
  );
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
  const [
    accountData,
    sessionData,
    scheduleData,
    liveData,
    accessData,
    annotationsData,
    tajwidData,
    sopData,
    templatesData,
  ] = await Promise.all([
    authenticatedGet("getUsers", token),
    authenticatedGet("getSessions", token),
    optional("getSchedules"),
    optional("getActiveSession"),
    optional("getStudentBookAccess"),
    optional("getStudentAnnotations"),
    optional("getTajwidProgress"),
    optional("getSop"),
    optional("getTemplates"),
  ]);
  const schedules = scheduleData?.schedules || [];
  const sessions = sessionData.sessions || [];
  let activeSession = liveData?.record?.session || null;
  if (activeSession && sessions.some((s) => s && s.id === activeSession.id)) {
    activeSession = null;
  }
  if (activeSession && liveData?.record?.updatedAt) activeSession.remoteUpdatedAt = liveData.record.updatedAt;
  const studentBookAccess = accessData ? (accessData.access && typeof accessData.access === "object" ? accessData.access : {}) : null;
  return {
    users: accountData.users || [],
    sessions,
    schedules,
    activeSession,
    studentBookAccess,
    annotations: annotationsData?.annotations && typeof annotationsData.annotations === "object" ? annotationsData.annotations : null,
    tajwidProgress: tajwidData?.tajwidProgress && typeof tajwidData.tajwidProgress === "object" ? tajwidData.tajwidProgress : null,
    sop: sopData?.sop || null,
    errorTemplates: Array.isArray(templatesData?.templates) && templatesData.templates.length ? templatesData.templates : null,
  };
}

function applyAccountDataToState(state, user, token, account, preserveExisting = false) {
  state.authToken = token;
  state.authUserId = user.id;
  state.currentUserId = user.id;
  state.users = account.users.some((u) => u.id === user.id)
    ? account.users
    : [...account.users, user];

  if (preserveExisting && Array.isArray(state.sessions) && state.sessions.length) {
    // Keep any local session not yet present on the server (e.g. just finished & pending archive)
    const remoteIds = new Set(account.sessions.map((s) => s.id));
    const localOnly = state.sessions.filter((s) => s && s.id && !remoteIds.has(s.id));
    state.sessions = [...localOnly, ...account.sessions];
  } else {
    state.sessions = account.sessions;
  }

  state.schedules = account.schedules;
  let validActive = account.activeSession || null;
  if (validActive) {
    if (user.role === "siswa" && String(validActive.studentId) !== String(user.id)) validActive = null;
    else if (user.role === "guru" && String(validActive.teacherId) !== String(user.id)) validActive = null;
    else if (state.sessions.some((s) => s && s.id === validActive.id)) validActive = null;
  }
  state.activeSession = validActive;
  if (account.studentBookAccess) state.studentBookAccess = account.studentBookAccess;
  if (account.sop) state.sop = account.sop;
  if (account.errorTemplates) state.errorTemplates = account.errorTemplates;

  if (account.annotations) {
    state.annotations = preserveExisting
      ? mergeAnnotationsMap(state.annotations || {}, account.annotations)
      : account.annotations;
  } else if (!preserveExisting) {
    state.annotations = {};
  } else {
    state.annotations = state.annotations || {};
  }

  if (account.tajwidProgress) {
    state.tajwidProgress = preserveExisting
      ? { ...(state.tajwidProgress || {}), ...account.tajwidProgress }
      : account.tajwidProgress;
  } else if (!preserveExisting) {
    state.tajwidProgress = {};
  } else {
    state.tajwidProgress = state.tajwidProgress || {};
  }

  hydrateStudentProgressFromSessions(state);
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
      applyAccountDataToState(state, result.user, result.token, account, false);
      state.activeRoute = result.user.role === "siswa" && account.activeSession ? "live" : "dashboard";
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

export async function loginWithGoogleToGas(idToken) {
  const { gasUrl } = getState();
  const response = await fetch(gasUrl.trim(), {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "loginGoogle", idToken }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (!result.ok || !result.token || !result.user) throw new Error(result.error || "Login Google gagal.");
  try {
    const account = await loadAccountData(result.token);
    updateState((state) => {
      applyAccountDataToState(state, result.user, result.token, account, false);
      state.activeRoute = result.user.role === "siswa" && account.activeSession ? "live" : "dashboard";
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
      const prevRoute = state.activeRoute;
      applyAccountDataToState(state, user, authToken, account, true);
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
    const isAuthError = /sesi.*(habis|tidak valid|berakhir|kedaluwarsa)|unauthorized|forbidden|invalid token|token.*(tidak|salah|kosong|expired|invalid)|AUTH_REQUIRED|AUTH_EXPIRED|AUTH_INVALID|belum masuk|login ulang|akun sesi tidak ditemukan/i.test(msg);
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
  loadedAllAnnotations.clear();
  try {
    const { stopSessionRecording } = await import("./sessionAudio.js");
    await Promise.race([
      stopSessionRecording().catch(() => {}),
      new Promise((r) => setTimeout(r, 2000)),
    ]);
  } catch { /* ignore */ }
  const { authToken, gasUrl } = getState();
  const live = getState().activeSession;
  if (authToken && live?.teacherId === getState().currentUserId) {
    await Promise.race([
      gasRequest("clearActiveSession", { studentId: live.studentId, sessionId: live.id }).catch(() => {}),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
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
      performance.measure(name, { start, end: performance.now() });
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

export async function clearActiveSession(studentId, sessionId = "") {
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
  if (!isGasConnected()) return { ok: true, local: true };
  return gasRequest("setStudentBookAccess", { bookId, available: Boolean(available) });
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
  const query = new URLSearchParams({ action: "getAnnotation", studentId, bookId, page: String(page), token: authToken });
  const response = await fetch(`${gasUrl.trim()}?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (!result.ok) throw new Error(result.error || "Gagal memuat anotasi.");
  return result.data || { strokes: [], pins: [] };
}

export async function fetchStudentAnnotationsFromDrive(studentId) {
  const { authToken } = getState();
  if (!isGasConnected() || !authToken) return null;
  const params = studentId ? { studentId } : {};
  return authenticatedGet("getStudentAnnotations", authToken, params);
}

const loadedAllAnnotations = new Set();
export async function ensureAllStudentAnnotationsLoaded(studentId, force = false) {
  if (!studentId || !isGasConnected() || !getState().authToken) return false;
  if (!force && loadedAllAnnotations.has(studentId)) return true;
  loadedAllAnnotations.add(studentId);
  try {
    const res = await fetchStudentAnnotationsFromDrive(studentId);
    if (res?.ok && res.annotations && typeof res.annotations === "object") {
      updateStateQuiet((st) => {
        st.annotations = mergeAnnotationsMap(st.annotations || {}, res.annotations);
      });
      return true;
    }
  } catch (err) {
    const msg = String(err?.message || err || "");
    if (!/tidak dikenal/i.test(msg)) {
      loadedAllAnnotations.delete(studentId);
      console.warn("Gagal memuat seluruh anotasi siswa:", msg);
      return false;
    }
    // Fallback for older GAS deployments: fetch pages referenced in sessions
    const sessions = (getState().sessions || []).filter((s) => s.studentId === studentId);
    const pages = new Map();
    sessions.forEach((s) => {
      ["tahsin", "tahfidz"].forEach((k) => {
        const m = s.modules?.[k];
        if (!m?.bookId) return;
        const start = Math.max(1, Number(m.page) || 1);
        const end = Math.max(start, Math.min(start + 4, Number(m.endPage || start) || start));
        for (let pg = start; pg <= end; pg++) {
          pages.set(`${m.bookId}::${pg}`, { bookId: m.bookId, page: pg });
        }
      });
    });
    const entries = [...pages.values()].slice(0, 20);
    await Promise.allSettled(
      entries.map(async ({ bookId, page }) => {
        const data = await fetchAnnotationFromDrive(studentId, bookId, page);
        if (data) {
          updateStateQuiet((st) => {
            const key = `${studentId}::${bookId}::${page}`;
            st.annotations = mergeAnnotationsMap(st.annotations || {}, { [key]: data });
          });
        }
      })
    );
    return true;
  }
  return false;
}

export async function fetchTajwidProgressFromDrive(studentId) {
  const { authToken } = getState();
  if (!isGasConnected() || !authToken) return null;
  const params = studentId ? { studentId } : {};
  return authenticatedGet("getTajwidProgress", authToken, params);
}

export async function listSessionAudioFromDrive(studentId, sessionId) {
  const { authToken } = getState();
  if (!isGasConnected() || !authToken || !studentId || !sessionId) return null;
  return authenticatedGet("listSessionAudio", authToken, { studentId, sessionId });
}

export async function fetchMediaFromDrive(studentId, fileId) {
  const { authToken } = getState();
  if (!isGasConnected() || !authToken || !studentId || !fileId) return null;
  return authenticatedGet("getMedia", authToken, { studentId, fileId });
}

export function archiveSession(session, archiveId) {
  return gasRequest("archiveSession", { session, archiveId });
}

export async function deleteSessionFromDrive(sessionId) {
  return gasRequest("deleteSession", { sessionId });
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

export async function saveSopToDrive(sop) {
  if (!isGasConnected()) return { ok: true, local: true };
  return gasRequest("saveSop", { sop });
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

export async function deleteTemplateFromDrive(templateId) {
  if (!isGasConnected()) return { ok: true, local: true };
  return gasRequest("deleteTemplate", { templateId });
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
  return gasRequest("liveToken", { sessionId: session.id, studentId: session.studentId });
}
