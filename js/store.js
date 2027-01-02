// Reactive local store with multi-error analytics, smart progression recommendation,
// and contextual student appreciation engine. (No heavy parent live polling.)
import {
  DRIVE_CONFIG,
  INITIAL_BOOKS,
  INITIAL_ERROR_TEMPLATES,
  INITIAL_SOP,
} from "./seed.js";
import { GAS_WEB_APP_URL } from "./config.js";
import { TAJWID_CHAPTERS, getTajwidChapterById } from "./tajwidCurriculum.js";
import {
  buildSurahLabel,
  getCalibratedQuranPdfPage,
  getNextQuranPosition,
  getSurahByNum,
} from "./quranData.js";
import {
  formatCalibratedBookRange,
  getCalibratedBookPdfPage,
  getNextBookPosition,
  isIqroBook,
  isUmmiBook,
} from "./bookCalibration.js";

const STORAGE_KEY = "quranic_elearning_state_v7";
const SYNC_CHANNEL = "quranic_guru_siswa_sync_v7";

export const DAYS_ID = ["Ahad", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export const GRADE_OPTIONS = [
  "Mumtaz",
  "Jayyid Jiddan",
  "Jayyid",
  "Maqbul",
  "Belum Sempurna / Perlu Ulang",
];

// Passing threshold: minimal "Maqbul"
export function isGradePassing(grade) {
  if (!grade) return false;
  const g = String(grade).toLowerCase();
  return (
    g.includes("mumtaz") ||
    g.includes("jiddan") ||
    g.includes("jayyid") ||
    g.includes("maqbul")
  );
}

/**
 * Inspects a student's most recent completed sessions to find the latest saved
 * Tahsin & Tahfidz outcome and determine whether to ADVANCE (if minimal Maqbul & passed)
 * or REPEAT (if not yet sempurna).
 */
export function getPreviousModuleProgress(studentId, moduleKey) {
  const sessions = getStudentSessions(studentId);
  for (const sess of sessions) {
    const mod = sess.modules?.[moduleKey];
    if (mod) {
      const passed = Boolean(mod.passed) && isGradePassing(mod.grade);
      const book = getBookById(mod.bookId);
      const isQuran = mod.bookId === "book_quran";

      if (isQuran) {
        const endSurah = mod.endSurahNum || mod.surahNum || 78;
        const endAyah = mod.ayahEnd || 10;
        const startSurah = mod.surahNum || endSurah;
        const startAyah = mod.ayahStart || 1;

        if (passed) {
          const nxt = getNextQuranPosition(endSurah, endAyah);
          const nextLabel = buildSurahLabel(nxt.surahNum, nxt.ayahStart, nxt.ayahEnd);
          return {
            session: sess,
            module: mod,
            passed: true,
            grade: mod.grade,
            isQuran: true,
            bookId: mod.bookId,
            bookTitle: book.title,
            prevPage: mod.endPage || mod.page || getCalibratedQuranPdfPage(endSurah, endAyah),
            suggestedPage: nxt.pdfPage,
            suggestedSurahNum: nxt.surahNum,
            suggestedAyahStart: nxt.ayahStart,
            suggestedAyahEnd: nxt.ayahEnd,
            suggestedLabel: nextLabel,
            decisionText: `Sesi lalu lancar (${mod.grade}, selesai sampai QS. ${getSurahByNum(endSurah).name} Ayat ${endAyah}) → Lanjut ${nextLabel} (Hal. ${nxt.pdfPage})`,
          };
        }

        const repeatPage = getCalibratedQuranPdfPage(startSurah, startAyah);
        const repeatLabel = buildSurahLabel(startSurah, startAyah, endAyah, endSurah);
        return {
          session: sess,
          module: mod,
          passed: false,
          grade: mod.grade,
          isQuran: true,
          bookId: mod.bookId,
          bookTitle: book.title,
          prevPage: repeatPage,
          suggestedPage: repeatPage,
          suggestedSurahNum: startSurah,
          suggestedAyahStart: startAyah,
          suggestedAyahEnd: endAyah,
          suggestedLabel: `${repeatLabel} (Mengulang)`,
          decisionText: `Sesi lalu belum sempurna (${mod.grade || "Perlu Ulang"}) → Mengulang ${repeatLabel} (Hal. ${repeatPage})`,
        };
      }

      // Calibrated Buku Ajar (Iqro' Jilid 1-6 & UMMI Jilid 1-6)
      const prevJilid = mod.jilid || 1;
      const prevStartBookPage = Number(mod.bookPage || mod.page) || 1;
      const prevEndBookPage = Number(mod.endBookPage || mod.bookPage || mod.endPage || mod.page) || prevStartBookPage;

      if (isIqroBook(mod.bookId) || isUmmiBook(mod.bookId)) {
        if (passed) {
          const nxt = getNextBookPosition(mod.bookId, prevEndBookPage, prevJilid);
          return {
            session: sess,
            module: mod,
            passed: true,
            grade: mod.grade,
            isQuran: nxt.bookId === "book_quran",
            bookId: nxt.bookId,
            bookTitle: getBookById(nxt.bookId).title,
            jilid: nxt.jilid,
            prevPage: mod.endPage || getCalibratedBookPdfPage(mod.bookId, prevEndBookPage, prevJilid),
            suggestedBookPage: nxt.bookPage,
            suggestedPage: nxt.pdfPage,
            suggestedLabel: nxt.label,
            decisionText: `Sesi lalu lancar (${mod.grade}, sampai Hal. ${prevEndBookPage}) → Lanjut ${nxt.label} (PDF p.${nxt.pdfPage})`,
          };
        }

        const repeatPdfPage = getCalibratedBookPdfPage(mod.bookId, prevStartBookPage, prevJilid);
        const repeatLabel = formatCalibratedBookRange({
          bookId: mod.bookId,
          bookTitle: book.title,
          jilid: prevJilid,
          startBookPage: prevStartBookPage,
          endBookPage: prevEndBookPage,
        });
        return {
          session: sess,
          module: mod,
          passed: false,
          grade: mod.grade,
          isQuran: false,
          bookId: mod.bookId,
          bookTitle: book.title,
          jilid: prevJilid,
          prevPage: repeatPdfPage,
          suggestedBookPage: prevStartBookPage,
          suggestedPage: repeatPdfPage,
          suggestedLabel: `${repeatLabel} (Mengulang)`,
          decisionText: `Sesi lalu belum sempurna (${mod.grade || "Perlu Ulang"}) → Mengulang ${repeatLabel} (PDF p.${repeatPdfPage})`,
        };
      }

      // Generic fallback book
      const prevEndPage = Math.max(1, Number(mod.endPage || mod.page) || 1);
      const prevStartPage = Math.max(1, Number(mod.page) || 1);
      const maxPages = book.pageCount || 30;
      const suggestedPage = passed ? Math.min(maxPages, prevEndPage + 1) : prevStartPage;
      return {
        session: sess,
        module: mod,
        passed,
        grade: mod.grade,
        isQuran: false,
        bookId: mod.bookId,
        bookTitle: book.title,
        prevPage: prevEndPage,
        suggestedBookPage: suggestedPage,
        suggestedPage,
        suggestedLabel: passed
          ? `${book.title} — Hal. ${suggestedPage}`
          : `${book.title} — Hal. ${prevStartPage} (Mengulang)`,
        decisionText: passed
          ? `Sesi lalu lancar (${mod.grade}, sampai Hal. ${prevEndPage}) → Lanjut ke Hal. ${suggestedPage}`
          : `Sesi lalu belum sempurna (${mod.grade || "Perlu Ulang"}) → Mengulang Hal. ${prevStartPage}`,
      };
    }
  }
  return null;
}

function createDefaultState() {
  return {
    version: 2,
    currentUserId: null,
    activeRoute: "dashboard",
    gasUrl: GAS_WEB_APP_URL,
    authToken: null,
    authUserId: null,
    driveConfig: structuredClone(DRIVE_CONFIG),
    books: structuredClone(INITIAL_BOOKS),
    studentBookAccess: Object.fromEntries(INITIAL_BOOKS.map((book) => [book.id, !/^book_ummi_/i.test(book.id)])),
    sop: structuredClone(INITIAL_SOP),
    errorTemplates: structuredClone(INITIAL_ERROR_TEMPLATES),
    schedules: [],
    users: [],
    annotations: {},
    sessions: [],
    tajwidProgress: {},
    performanceNotes: {},
    // Active session synced ONLY to Teacher & the participating Student (never live-streamed to Parent!)
    activeSession: null,
    // Student check-in timestamp map before/when session starts: { [studentId]: isoString }
    studentCheckIns: {},
    // Per-book preferred PDF rotation angle (0, 90, 180, 270)
    bookRotations: {},
  };
}

export function hydrateStudentProgressFromSessions(targetState = state) {
  if (!targetState || !Array.isArray(targetState.users) || !Array.isArray(targetState.sessions)) return;
  const sessionsByStudent = new Map();
  targetState.sessions.forEach((sess) => {
    if (!sess || !sess.studentId) return;
    const list = sessionsByStudent.get(sess.studentId) || [];
    list.push(sess);
    sessionsByStudent.set(sess.studentId, list);
  });
  for (const list of sessionsByStudent.values()) {
    list.sort((a, b) => new Date(b.startedAt || b.date || 0) - new Date(a.startedAt || a.date || 0));
  }
  targetState.users.forEach((u) => {
    if (!u || u.role !== "siswa") return;
    if (!u.progress || typeof u.progress !== "object") u.progress = {};
    const list = sessionsByStudent.get(u.id) || [];
    const latestTahsinSess = list.find((sess) => sess.modules?.tahsin);
    if (latestTahsinSess) {
      const tm = latestTahsinSess.modules.tahsin;
      const cur = u.progress.tahsin || {};
      const passed = Boolean(tm.passed) && isGradePassing(tm.grade);
      const countPassed = list.filter((x) => x.modules?.tahsin?.passed).length;
      const countAll = list.filter((x) => x.modules?.tahsin).length;
      if (!cur.label || !cur.bookId || !cur.lastGrade) {
        u.progress.tahsin = {
          bookId: tm.bookId || cur.bookId || "book_iqro",
          jilid: tm.jilid || cur.jilid || 1,
          bookPage: tm.endBookPage || tm.bookPage || cur.bookPage || 1,
          page: Number(tm.endPage || tm.page || cur.page) || 1,
          label: tm.rangeLabel || cur.label || "Tahsin",
          lastGrade: tm.grade || cur.lastGrade || "",
          lastPassed: passed,
          percent: cur.percent || Math.min(100, 15 + countPassed * 8 + (countAll - countPassed) * 2),
          nextTarget: latestTahsinSess.nextTarget || cur.nextTarget || "",
        };
      }
    }
    const latestTahfidzSess = list.find((sess) => sess.modules?.tahfidz);
    if (latestTahfidzSess) {
      const hm = latestTahfidzSess.modules.tahfidz;
      const cur = u.progress.tahfidz || {};
      const passed = Boolean(hm.passed) && isGradePassing(hm.grade);
      const countPassed = list.filter((x) => x.modules?.tahfidz?.passed).length;
      const countAll = list.filter((x) => x.modules?.tahfidz).length;
      if (!cur.surah || !cur.bookId || !cur.lastGrade) {
        u.progress.tahfidz = {
          bookId: hm.bookId || cur.bookId || "book_quran",
          page: Number(hm.endPage || hm.page || cur.page) || 545,
          surah: hm.rangeLabel || cur.surah || "Tahfidz",
          juz: cur.juz || "Juz 30",
          lastGrade: hm.grade || cur.lastGrade || "",
          lastPassed: passed,
          percent: cur.percent || Math.min(100, 15 + countPassed * 8 + (countAll - countPassed) * 2),
          nextTarget: latestTahfidzSess.nextTarget || cur.nextTarget || "",
        };
      }
    }
  });
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const merged = { ...createDefaultState(), ...parsed };
    merged.gasUrl = String(parsed.gasUrl || GAS_WEB_APP_URL);
    // A persisted demo identity is never accepted as a signed-in account.
    merged.authUserId = merged.authToken ? (parsed.authUserId || parsed.currentUserId || null) : null;
    const hasCachedAuthUser = Boolean(
      merged.authToken &&
      merged.authUserId &&
      Array.isArray(merged.users) &&
      merged.users.some((u) => u && u.id === merged.authUserId)
    );
    merged.currentUserId = hasCachedAuthUser ? merged.authUserId : null;
    merged.studentBookAccess = {
      ...Object.fromEntries(INITIAL_BOOKS.map((book) => [book.id, !/^book_ummi_/i.test(book.id)])),
      ...(parsed.studentBookAccess && typeof parsed.studentBookAccess === "object" ? parsed.studentBookAccess : {}),
    };
    // Ensure book metadata (such as real pageCount & localPdfPath) stays up-to-date
    if (Array.isArray(merged.books)) {
      merged.books = merged.books.filter(b => !["book_tajwid", "book_makhraj"].includes(b.id) && !/^(makhraj|tajwid)[.]pdf$/i.test(b.fileName)).map((b) => {
        const seedBook = INITIAL_BOOKS.find((sb) => sb.id === b.id);
        return seedBook ? { ...seedBook, ...b, pageCount: seedBook.pageCount } : b;
      });
      const knownBookIds = new Set(merged.books.map((book) => book.id));
      INITIAL_BOOKS.forEach((book) => {
        if (!knownBookIds.has(book.id)) merged.books.push(structuredClone(book));
      });
    }
    hydrateStudentProgressFromSessions(merged);
    return merged;
  } catch {
    return createDefaultState();
  }
}

let state = loadState();
const listeners = new Set();
let channel = null;

// A follower may still have a previous page open when the teacher ends a lesson.
function acceptTabState(incoming) {
  if (state.authToken || incoming?.authToken) {
    if (!state.authToken || state.authUserId !== incoming?.authUserId) return false;
  }
  if (state.users.some(u => u.id === state.currentUserId && u.role === "guru") &&
      incoming.currentUserId !== state.currentUserId) return false;
  return true;
}

try {
  channel = new BroadcastChannel(SYNC_CHANNEL);
  channel.onmessage = (event) => {
    if (event.data && event.data.type === "STATE_SYNC") {
      if (!acceptTabState(event.data.payload)) return;
      const localUser = state.currentUserId;
      const localRoute = state.activeRoute;
      state = {
        ...event.data.payload,
        currentUserId: localUser,
        authToken: state.authToken,
        authUserId: state.authUserId,
        activeRoute: localRoute,
      };
      // Only trigger immediate UI re-render for Guru or the participating Siswa (keep Wali async & lightweight)
      const cur = state.users.find((u) => u.id === localUser);
      if (!cur || cur.role !== "wali") {
        listeners.forEach((fn) => fn(state, true));
      }
    }
  };
} catch {
  // BroadcastChannel unavailable
}

window.addEventListener("storage", (e) => {
  if (channel) return; // BroadcastChannel sudah mengirim pembaruan yang sama.
  if (e.key === STORAGE_KEY && e.newValue) {
    try {
      const incoming = JSON.parse(e.newValue);
      if (!acceptTabState(incoming)) return;
      const localUser = state.currentUserId;
      const localRoute = state.activeRoute;
      state = { ...incoming, currentUserId: localUser, authToken: state.authToken, authUserId: state.authUserId, activeRoute: localRoute };
      const cur = state.users.find((u) => u.id === localUser);
      if (!cur || cur.role !== "wali") {
        listeners.forEach((fn) => fn(state, true));
      }
    } catch {
      // ignore
    }
  }
});

function stripHeavyMediaForStorage(st) {
  const MAX_DATA_URL_LEN = 32000;
  const slimMedia = (v) => (typeof v === "string" && v.startsWith("data:") && v.length > MAX_DATA_URL_LEN ? null : v);
  const slimSession = (sess) => {
    if (!sess) return sess;
    return {
      ...sess,
      fullRecitationAudioUrl: slimMedia(sess.fullRecitationAudioUrl),
      summaryAudioUrl: slimMedia(sess.summaryAudioUrl),
      proofImageUrl: slimMedia(sess.proofImageUrl),
    };
  };
  const slimAnnotations = {};
  if (st.annotations && typeof st.annotations === "object") {
    for (const [k, v] of Object.entries(st.annotations)) {
      if (!v || typeof v !== "object") continue;
      slimAnnotations[k] = {
        ...v,
        pins: Array.isArray(v.pins)
          ? v.pins.map((p) => ({
              ...p,
              audioDataUrl: slimMedia(p.audioDataUrl),
              snapshotDataUrl: slimMedia(p.snapshotDataUrl),
            }))
          : [],
      };
    }
  }
  return {
    ...st,
    activeSession: slimSession(st.activeSession),
    sessions: Array.isArray(st.sessions) ? st.sessions.map(slimSession) : [],
    annotations: slimAnnotations,
  };
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stripHeavyMediaForStorage(state)));
  } catch (err) {
    console.warn("Storage quota warning:", err);
  }
  if (channel) {
    try {
      channel.postMessage({ type: "STATE_SYNC", payload: state });
    } catch {
      // ignore
    }
  }
}

function notify() {
  persist();
  listeners.forEach((fn) => fn(state));
}

export function getState() {
  return state;
}

const quietListeners = new Set();
export function subscribe(fn, includeQuiet = false) {
  if (includeQuiet) quietListeners.add(fn);
  listeners.add(fn);
  return () => { quietListeners.delete(fn); listeners.delete(fn); };
}

export function updateState(mutator) {
  mutator(state);
  notify();
}

export function updateStateQuiet(mutator) {
  mutator(state);
  persist();
  if (state.activeSession?.teacherId === state.currentUserId) quietListeners.forEach(fn => fn(state));
}

export function updateStateRemote(mutator) {
  mutator(state);
  persist();
  listeners.forEach((fn) => fn(state, true));
}

export function resetDemoData() {
  const keepUser = state.currentUserId;
  state = createDefaultState();
  state.currentUserId = keepUser;
  notify();
}

// ---------- Selectors & Multi-Error Helpers ----------
export function getCurrentUser() {
  return state.users.find((u) => u.id === state.currentUserId) || null;
}

export function getUserById(id) {
  return state.users.find((u) => u.id === id) || null;
}

export function getBookById(id) {
  return state.books.find((b) => b.id === id) || state.books[0];
}

export function isBookAvailableToStudents(bookOrId) {
  const book = typeof bookOrId === "string"
    ? state.books.find((entry) => entry.id === bookOrId)
    : bookOrId;
  const id = typeof bookOrId === "string" ? bookOrId : book?.id;
  if (!id) return false;
  if (typeof state.studentBookAccess?.[id] === "boolean") return state.studentBookAccess[id];
  const metadata = `${id} ${book?.title || ""} ${book?.fileName || ""}`;
  return !/^book_ummi_/i.test(id) && !/(?:^|[^a-z])ummi(?:[^a-z]|$)/i.test(metadata);
}

export function getBooksAvailableToStudents() {
  return state.books.filter(isBookAvailableToStudents);
}

export function getStudentsForTeacher(teacherId) {
  return state.users.filter((u) => u.role === "siswa" && u.teacherId === teacherId);
}

export function getChildrenForParent(parentId) {
  const parent = getUserById(parentId);
  if (!parent) return [];
  if (Array.isArray(parent.childrenIds) && parent.childrenIds.length) {
    return parent.childrenIds.map(getUserById).filter(Boolean);
  }
  return state.users.filter((u) => u.role === "siswa" && u.parentId === parentId);
}

export function getAnnotationKey(studentId, bookId, page) {
  return `${studentId}::${bookId}::${page}`;
}

export function getPageAnnotations(studentId, bookId, page) {
  const key = getAnnotationKey(studentId, bookId, page);
  return state.annotations[key] || { strokes: [], pins: [] };
}

export function mergeAnnotationsMap(localMap, remoteMap) {
  const merged = { ...(localMap && typeof localMap === "object" ? localMap : {}) };
  if (!remoteMap || typeof remoteMap !== "object") return merged;
  for (const [key, remoteVal] of Object.entries(remoteMap)) {
    if (!remoteVal || typeof remoteVal !== "object") continue;
    const localVal = merged[key];
    if (!localVal || typeof localVal !== "object") {
      merged[key] = remoteVal;
      continue;
    }
    const localPins = Array.isArray(localVal.pins) ? localVal.pins : [];
    const remotePins = Array.isArray(remoteVal.pins) ? remoteVal.pins : [];
    const remotePinById = new Map(remotePins.filter((p) => p && p.id).map((p) => [p.id, p]));
    const seenIds = new Set();
    const mergedPins = localPins.map((lp) => {
      if (!lp?.id) return lp;
      seenIds.add(lp.id);
      const rp = remotePinById.get(lp.id);
      if (rp && !lp.audioFileId && rp.audioFileId) {
        return { ...lp, audioFileId: rp.audioFileId };
      }
      return lp;
    });
    for (const rp of remotePins) {
      if (rp?.id && !seenIds.has(rp.id)) mergedPins.push(rp);
    }
    const pickArray = (a, b) => (Array.isArray(a) && a.length ? a : (Array.isArray(b) ? b : []));
    merged[key] = {
      ...remoteVal,
      ...localVal,
      pins: mergedPins,
      strokes: pickArray(localVal.strokes, remoteVal.strokes),
      wordMask: pickArray(localVal.wordMask, remoteVal.wordMask),
      blurRegions: pickArray(localVal.blurRegions, remoteVal.blurRegions),
    };
  }
  return merged;
}

export function getPinErrors(pin) {
  if (!pin) return [];
  if (Array.isArray(pin.errors) && pin.errors.length > 0) return pin.errors;
  // Backwards compatibility for legacy single-error pins
  if (pin.templateLabel || pin.category) {
    return [
      {
        category: pin.category || "lazim",
        templateId: pin.templateId || "",
        templateLabel: pin.templateLabel || "Catatan Koreksi",
        tip: "",
      },
    ];
  }
  return [];
}

export function getPinSeverity(pin) {
  const errs = getPinErrors(pin);
  if (errs.some((e) => e.category === "jali")) return "jali";
  if (errs.some((e) => e.category === "khafi")) return "khafi";
  return "lazim";
}

export function summarizePinErrors(pins) {
  let jali = 0;
  let khafi = 0;
  let lazim = 0;
  const byTemplate = new Map();

  for (const pin of pins || []) {
    for (const err of getPinErrors(pin)) {
      if (err.category === "jali") jali += 1;
      else if (err.category === "khafi") khafi += 1;
      else lazim += 1;

      const label = err.templateLabel || "Catatan Lain";
      const prev = byTemplate.get(label) || { label, category: err.category, count: 0 };
      prev.count += 1;
      byTemplate.set(label, prev);
    }
  }

  return {
    jali,
    khafi,
    lazim,
    total: jali + khafi + lazim,
    byTemplate,
  };
}

export function getStudentSessions(studentId) {
  return state.sessions
    .filter((s) => s.studentId === studentId)
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
}

export function getStudentSchedule(studentId) {
  return (state.schedules || []).find((sc) => sc.studentId === studentId) || null;
}

/**
 * Calibrates student punctuality by comparing actual check-in/session start time
 * against their Admin-configured routine or flexible schedule + tolerance minutes.
 */
export function calibratePunctuality(studentId, actualIso = new Date().toISOString(), customAgreedTime = null) {
  const sch = getStudentSchedule(studentId);
  const actual = new Date(actualIso);
  const actualMin = actual.getHours() * 60 + actual.getMinutes();
  const todayName = DAYS_ID[actual.getDay()];

  const targetTimeStr = customAgreedTime || sch?.startTime || null;
  const tolerance = Number(sch?.toleranceMin ?? 5);

  if (!sch && !targetTimeStr) {
    return {
      status: "fleksibel",
      lateMinutes: 0,
      scheduledTime: "-",
      attendance: "Hadir",
      label: "Belum ada jadwal terdaftar",
    };
  }

  const [hStr, mStr] = (targetTimeStr || "08:00").split(":");
  const scheduledMin = Number(hStr || 0) * 60 + Number(mStr || 0);
  const diffMin = actualMin - scheduledMin;

  if (sch?.type === "rutin") {
    const isScheduledDay = Array.isArray(sch.days) && sch.days.includes(todayName);
    if (!isScheduledDay && !customAgreedTime) {
      return {
        status: "fleksibel",
        lateMinutes: 0,
        scheduledTime: targetTimeStr,
        attendance: "Hadir",
        label: `Sesi Pengganti / Tambahan (Jadwal rutin: ${(sch.days || []).join(", ")} ${targetTimeStr})`,
      };
    }
    if (diffMin <= tolerance) {
      return {
        status: "tepat_waktu",
        lateMinutes: 0,
        scheduledTime: targetTimeStr,
        attendance: "Hadir",
        label:
          diffMin <= 0
            ? `Tepat Waktu (${Math.abs(diffMin)} mnt lebih awal • Jadwal ${targetTimeStr})`
            : `Tepat Waktu (+${diffMin} mnt dlm toleransi ${tolerance} mnt • Jadwal ${targetTimeStr})`,
      };
    }
    return {
      status: "terlambat",
      lateMinutes: diffMin,
      scheduledTime: targetTimeStr,
      attendance: "Terlambat",
      label: `Terlambat ${diffMin} menit (Jadwal ${targetTimeStr}, toleransi ${tolerance} mnt)`,
    };
  }

  // Flexible schedule: calibrate against agreed start time if provided
  if (diffMin <= tolerance) {
    return {
      status: "tepat_waktu",
      lateMinutes: 0,
      scheduledTime: targetTimeStr,
      attendance: "Hadir",
      label: `Tepat Waktu • Fleksibel (Kesepakatan ${targetTimeStr})`,
    };
  }
  return {
    status: "terlambat",
    lateMinutes: diffMin,
    scheduledTime: targetTimeStr,
    attendance: "Terlambat",
    label: `Terlambat ${diffMin} mnt • Fleksibel (Kesepakatan ${targetTimeStr})`,
  };
}

export function getStudentPunctualityStats(studentId) {
  const sessions = getStudentSessions(studentId);
  if (!sessions.length) return { total: 0, onTime: 0, late: 0, rate: 100 };
  let onTime = 0;
  let late = 0;
  sessions.forEach((s) => {
    if (s.punctuality?.status === "terlambat") late += 1;
    else onTime += 1;
  });
  return {
    total: sessions.length,
    onTime,
    late,
    rate: Math.round((onTime / sessions.length) * 100),
  };
}

// ---------- Tajwid Module Progress & 4-Pillar Performance Analytics ----------
export const TAJWID_KKM = 75;

export function getStudentTajwidProgress(studentId) {
  const raw = state.tajwidProgress?.[studentId] || {};
  return {
    pretest: raw.pretest || null,
    completedChapters: Array.isArray(raw.completedChapters) ? raw.completedChapters : [],
    chapterQuizzes: raw.chapterQuizzes && typeof raw.chapterQuizzes === "object" ? raw.chapterQuizzes : {},
    finalExam: raw.finalExam || null,
    oralChecks: Array.isArray(raw.oralChecks) ? raw.oralChecks : [],
  };
}

export function getRecommendedTajwidChapterForStudent(studentId) {
  const tp = getStudentTajwidProgress(studentId);
  // 1. Prioritize any chapter whose quiz score is below KKM (75)
  for (const ch of TAJWID_CHAPTERS) {
    const q = tp.chapterQuizzes[ch.id];
    if (q && q.score < TAJWID_KKM) return ch.id;
  }
  // 2. Next, pick the first chapter not yet passed or not yet completed
  for (const ch of TAJWID_CHAPTERS) {
    const q = tp.chapterQuizzes[ch.id];
    if (!q || q.score < TAJWID_KKM) return ch.id;
  }
  // 3. Otherwise default to Bab 8 or the latest oral check chapter
  return TAJWID_CHAPTERS[TAJWID_CHAPTERS.length - 1].id;
}

function gradeToNumericScore(grade) {
  if (!grade) return 70;
  const g = String(grade).toLowerCase();
  if (g.includes("mumtaz")) return 95;
  if (g.includes("jiddan")) return 88;
  if (g.includes("jayyid")) return 80;
  if (g.includes("maqbul")) return 72;
  if (g.includes("baru mulai")) return 70;
  return 60;
}

export function scoreToPredicate(score) {
  if (score >= 90) return { label: "Mumtaz (Istimewa)", grade: "Mumtaz", badgeClass: "badge-success" };
  if (score >= 82) return { label: "Jayyid Jiddan (Sangat Baik)", grade: "Jayyid Jiddan", badgeClass: "badge-primary" };
  if (score >= 75) return { label: "Jayyid (Baik)", grade: "Jayyid", badgeClass: "badge-gold" };
  if (score >= 65) return { label: "Maqbul (Cukup)", grade: "Maqbul", badgeClass: "badge-khafi" };
  return { label: "Perlu Pendalaman", grade: "Belum Sempurna / Perlu Ulang", badgeClass: "badge-jali" };
}

/**
 * Computes a complete 4-pillar learning performance profile for a student:
 * (1) Tahsin, (2) Tahfidz, (3) Self-Paced Tajwid Module (Pretest/Ulangan/Ujian),
 * (4) Live Oral Q&A + Schedule Punctuality Discipline.
 */
export function computeStudentPerformanceSummary(studentId) {
  const student = getUserById(studentId);
  if (!student) return null;

  const teacher = getUserById(student.teacherId);
  const parent = getUserById(student.parentId);
  const schedule = getStudentSchedule(studentId);
  const sessions = getStudentSessions(studentId);
  const pins = getStudentAllPins(studentId);
  const errSummary = summarizePinErrors(pins);
  const pStats = getStudentPunctualityStats(studentId);
  const tp = getStudentTajwidProgress(studentId);

  const tahsin = student.progress?.tahsin || {};
  const tahfidz = student.progress?.tahfidz || {};
  const tahsinScore = gradeToNumericScore(tahsin.lastGrade);
  const tahfidzScore = gradeToNumericScore(tahfidz.lastGrade);

  // Tajwid chapter-by-chapter matrix
  const oralByChapter = new Map();
  tp.oralChecks.forEach((chk) => {
    const prev = oralByChapter.get(chk.chapterId) || [];
    prev.push(chk);
    oralByChapter.set(chk.chapterId, prev);
  });

  const chapterRows = TAJWID_CHAPTERS.map((ch) => {
    const isRead = tp.completedChapters.includes(ch.id);
    const pretestOk = tp.pretest?.byChapter ? tp.pretest.byChapter[ch.id] : null;
    const quiz = tp.chapterQuizzes[ch.id] || null;
    const finalChPct = tp.finalExam?.byChapter ? tp.finalExam.byChapter[ch.id] : null;
    const chOrals = oralByChapter.get(ch.id) || [];
    let oralPaham = 0;
    let oralTotal = 0;
    chOrals.forEach((c) => {
      (c.items || []).forEach((it) => {
        oralTotal += 1;
        if (it.rating === "paham") oralPaham += 1;
      });
    });

    let status = "Belum Mulai";
    let statusClass = "badge-neutral";
    if (quiz && quiz.score >= TAJWID_KKM) {
      status = "Tuntas";
      statusClass = "badge-success";
    } else if (quiz && quiz.score < TAJWID_KKM) {
      status = "Perlu Remedial";
      statusClass = "badge-jali";
    } else if (isRead) {
      status = "Sudah Dibaca";
      statusClass = "badge-gold";
    }

    return {
      chapter: ch,
      isRead,
      pretestOk,
      quiz,
      finalChPct,
      oralTotal,
      oralPaham,
      status,
      statusClass,
    };
  });

  const quizEntries = Object.values(tp.chapterQuizzes);
  const avgQuizScore = quizEntries.length
    ? Math.round(quizEntries.reduce((acc, q) => acc + (Number(q.score) || 0), 0) / quizEntries.length)
    : null;
  const passedQuizCount = quizEntries.filter((q) => (Number(q.score) || 0) >= TAJWID_KKM).length;
  const pretestScore = tp.pretest ? Number(tp.pretest.score) : null;
  const finalExamScore = tp.finalExam ? Number(tp.finalExam.score) : null;
  const deltaFromPretest =
    pretestScore !== null && (finalExamScore !== null || avgQuizScore !== null)
      ? (finalExamScore !== null ? finalExamScore : avgQuizScore) - pretestScore
      : null;

  // Tajwid composite score (blends quiz mastery, chapter completion, and final exam if taken)
  const completionPct = Math.round((tp.completedChapters.length / TAJWID_CHAPTERS.length) * 100);
  const tajwidScore =
    finalExamScore !== null
      ? Math.round(finalExamScore * 0.5 + (avgQuizScore ?? finalExamScore) * 0.35 + completionPct * 0.15)
      : avgQuizScore !== null
        ? Math.round(avgQuizScore * 0.7 + completionPct * 0.3)
        : pretestScore !== null
          ? pretestScore
          : 60;

  // Live Oral Q&A statistics
  let oralTotalItems = 0;
  let oralPaham = 0;
  let oralSebagian = 0;
  let oralUlang = 0;
  tp.oralChecks.forEach((chk) => {
    (chk.items || []).forEach((it) => {
      oralTotalItems += 1;
      if (it.rating === "paham") oralPaham += 1;
      else if (it.rating === "sebagian") oralSebagian += 1;
      else oralUlang += 1;
    });
  });
  const oralMasteryPct = oralTotalItems
    ? Math.round(((oralPaham * 1 + oralSebagian * 0.55) / oralTotalItems) * 100)
    : null;

  const effectiveOralScore = oralMasteryPct !== null ? oralMasteryPct : tajwidScore;
  const compositeScore = Math.round(
    tahsinScore * 0.3 +
      tahfidzScore * 0.25 +
      tajwidScore * 0.25 +
      effectiveOralScore * 0.1 +
      pStats.rate * 0.1
  );
  const predicate = scoreToPredicate(compositeScore);

  const weakChapters = chapterRows
    .filter((r) => (r.quiz && r.quiz.score < TAJWID_KKM) || (r.pretestOk === false && !r.quiz))
    .map((r) => r.chapter);

  // Auto-generate contextual strengths, focus areas & recommendations
  const strengths = [];
  if (isGradePassing(tahsin.lastGrade)) {
    strengths.push(`Bacaan Tahsin mencapai predikat ${tahsin.lastGrade} (${tahsin.label || "-"}).`);
  }
  if (isGradePassing(tahfidz.lastGrade)) {
    strengths.push(`Hafalan Tahfidz berjalan lancar dengan predikat ${tahfidz.lastGrade} (${tahfidz.surah || "-"}).`);
  }
  if (deltaFromPretest !== null && deltaFromPretest > 0) {
    strengths.push(
      `Peningkatan pemahaman teori Modul Tajwid +${deltaFromPretest} poin dibanding skor Pretest awal (${pretestScore} → ${finalExamScore ?? avgQuizScore}).`
    );
  }
  if (finalExamScore !== null && finalExamScore >= TAJWID_KKM) {
    strengths.push(`Lulus Ujian Akhir Tajwid Komprehensif dengan nilai ${finalExamScore}/100.`);
  } else if (passedQuizCount > 0) {
    strengths.push(`Berhasil menuntaskan ${passedQuizCount}/${TAJWID_CHAPTERS.length} Ulangan Bab Modul Tajwid di atas KKM (${TAJWID_KKM}).`);
  }
  if (oralMasteryPct !== null && oralMasteryPct >= 75) {
    strengths.push(`Mampu menjawab pertanyaan lisan & memberikan contoh bacaan bersama guru (${oralMasteryPct}% penguasaan lisan).`);
  }
  if (pStats.rate >= 80) {
    strengths.push(`Kedisiplinan kehadiran sangat baik (${pStats.rate}% tepat waktu sesuai jadwal).`);
  }
  if (strengths.length === 0) {
    strengths.push("Menunjukkan komitmen mengikuti pembelajaran Tahsin, Tahfidz, dan Modul Tajwid secara bertahap.");
  }

  const focusAreas = [];
  if (errSummary.jali > 0) {
    focusAreas.push(`Masih tercatat ${errSummary.jali} kesalahan berat (Lahn Jali) pada anotasi PDF yang perlu dimantapkan.`);
  }
  const topErrList = [...errSummary.byTemplate.values()].sort((a, b) => b.count - a.count).slice(0, 2);
  if (topErrList.length > 0) {
    focusAreas.push(`Pola koreksi dominan di PDF: ${topErrList.map((e) => `${e.label} (${e.count}x)`).join(", ")}.`);
  }
  if (weakChapters.length > 0) {
    focusAreas.push(
      `Materi Tajwid yang perlu pendalaman/remedial: ${weakChapters
        .slice(0, 3)
        .map((c) => `Bab ${c.number} (${c.shortTitle})`)
        .join(", ")}.`
    );
  }
  if (finalExamScore === null) {
    focusAreas.push(`Belum menyelesaikan Ujian Akhir Tajwid (${tp.completedChapters.length}/8 bab telah dibaca).`);
  }
  if (pStats.rate < 80) {
    focusAreas.push(`Ketepatan waktu hadir (${pStats.rate}%) perlu ditingkatkan dengan konfirmasi portal 5 menit sebelum jadwal.`);
  }
  if (focusAreas.length === 0) {
    focusAreas.push("Tidak ada kendala mendasar; terus jaga konsistensi muraja'ah harian dan kualitas makhraj.");
  }

  const recommendations = [];
  if (weakChapters.length > 0) {
    const ch0 = weakChapters[0];
    recommendations.push(
      `Jadwalkan pembahasan langsung Bab ${ch0.number} (${ch0.shortTitle}) pada sesi live berikutnya disertai praktik lisan & remedial ulangan.`
    );
  }
  if (!tahsin.lastPassed) {
    recommendations.push(`Mantapkan kembali ${tahsin.label || "halaman tahsin terakhir"} sambil memutar rekaman suara pada pin PDF sebelum naik tingkat.`);
  } else {
    recommendations.push(`Lanjutkan target Tahsin: ${tahsin.nextTarget || "halaman berikutnya"} dan Tahfidz: ${tahfidz.nextTarget || "ayat berikutnya"}.`);
  }
  if (finalExamScore === null && tp.completedChapters.length >= 6) {
    recommendations.push("Siswa sudah siap mengerjakan Ujian Akhir Tajwid (16 soal) sebagai tolok ukur kelulusan teori tajwid.");
  } else if (finalExamScore === null) {
    recommendations.push("Arahkan siswa membaca mandiri 1–2 Bab Modul Tajwid per pekan di portal sebelum sesi live bersama guru.");
  }
  recommendations.push("Orang tua/wali dapat mendampingi muraja'ah di rumah melalui menu PDF Ber-Anotasi dan memantau ketuntasan 8 Bab Tajwid.");

  return {
    student,
    teacher,
    parent,
    schedule,
    generatedAt: new Date().toISOString(),
    tahsin: {
      label: tahsin.label || "-",
      percent: tahsin.percent || 0,
      lastGrade: tahsin.lastGrade || "-",
      lastPassed: Boolean(tahsin.lastPassed),
      score: tahsinScore,
      nextTarget: tahsin.nextTarget || "-",
    },
    tahfidz: {
      surah: tahfidz.surah || "-",
      juz: tahfidz.juz || "Juz 30",
      percent: tahfidz.percent || 0,
      lastGrade: tahfidz.lastGrade || "-",
      lastPassed: Boolean(tahfidz.lastPassed),
      score: tahfidzScore,
      nextTarget: tahfidz.nextTarget || "-",
    },
    tajwid: {
      pretestScore,
      pretest: tp.pretest,
      avgQuizScore,
      deltaFromPretest,
      finalExamScore,
      finalExam: tp.finalExam,
      completedCount: tp.completedChapters.length,
      passedQuizCount,
      totalChapters: TAJWID_CHAPTERS.length,
      completionPct,
      chapterRows,
      weakChapters,
      score: tajwidScore,
    },
    oral: {
      totalChecks: tp.oralChecks.length,
      totalItems: oralTotalItems,
      pahamCount: oralPaham,
      sebagianCount: oralSebagian,
      ulangCount: oralUlang,
      masteryPct: oralMasteryPct,
      recentChecks: [...tp.oralChecks].sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date)),
    },
    discipline: {
      totalSessions: sessions.length,
      onTime: pStats.onTime,
      late: pStats.late,
      punctualityRate: pStats.rate,
      errSummary,
      totalPins: pins.length,
    },
    compositeScore,
    predicate,
    strengths,
    focusAreas,
    recommendations,
    recommendedChapterId: getRecommendedTajwidChapterForStudent(studentId),
    getChapterTitle: (id) => getTajwidChapterById(id).shortTitle,
  };
}

export function getStudentAllPins(studentId) {
  const prefix = `${studentId}::`;
  const result = [];
  for (const [key, data] of Object.entries(state.annotations)) {
    if (!key.startsWith(prefix)) continue;
    const [, bookId, pageStr] = key.split("::");
    for (const pin of data.pins || []) {
      result.push({ ...pin, bookId, page: Number(pageStr) });
    }
  }
  return result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export function getAnnotatedPagesForBook(studentId, bookId) {
  const prefix = `${studentId}::${bookId}::`;
  const pages = [];
  for (const [key, data] of Object.entries(state.annotations)) {
    if (!key.startsWith(prefix)) continue;
    const pinCount = (data.pins || []).length;
    const strokeCount = (data.strokes || []).length;
    if (pinCount > 0 || strokeCount > 0) {
      const pageNum = Number(key.split("::")[2]);
      pages.push({ page: pageNum, pinCount, strokeCount });
    }
  }
  return pages.sort((a, b) => a.page - b.page);
}

export function getAnnotatedBooksForStudent(studentId) {
  const prefix = `${studentId}::`;
  const map = new Map();
  for (const [key, data] of Object.entries(state.annotations)) {
    if (!key.startsWith(prefix)) continue;
    const pinCount = (data.pins || []).length;
    const strokeCount = (data.strokes || []).length;
    if (pinCount === 0 && strokeCount === 0) continue;
    const [, bookId, pageStr] = key.split("::");
    const pageNum = Number(pageStr);
    const prev = map.get(bookId) || { bookId, pages: [], totalPins: 0 };
    prev.pages.push(pageNum);
    prev.totalPins += pinCount;
    map.set(bookId, prev);
  }
  for (const item of map.values()) {
    item.pages.sort((a, b) => a - b);
  }
  return [...map.values()];
}

/**
 * Smart system recommendation at end of session:
 * Advises teacher whether student should advance or repeat the page/level.
 */
export function computeSessionRecommendation({ currentPins, modeType, tahsinGrade, tahfidzGrade }) {
  const summary = summarizePinErrors(currentPins);
  const activeGrades = [];
  const modules = selectedModulesFor(modeType);
  if (modules.includes("tahsin")) activeGrades.push(tahsinGrade || "");
  if (modules.includes("tahfidz")) activeGrades.push(tahfidzGrade || "");

  const hasBelowMaqbul = activeGrades.some((g) => g && !isGradePassing(g));

  if (summary.jali > 0 || hasBelowMaqbul || summary.total >= 6) {
    const reasons = [];
    if (summary.jali > 0) reasons.push(`masih terdapat ${summary.jali} kesalahan berat (Lahn Jali)`);
    if (hasBelowMaqbul) reasons.push(`predikat evaluasi di bawah batas minimal Maqbul`);
    if (summary.total >= 6) reasons.push(`total catatan kesalahan mencapai ${summary.total} poin`);
    return {
      action: "repeat",
      badgeClass: "badge-jali",
      title: "Saran Sistem: Mengulang Halaman / Tingkat Ini",
      reason: `Disarankan mengulang terlebih dahulu karena ${reasons.join(" dan ")}. Pada sesi berikutnya sistem akan otomatis mengarahkan untuk mengulang halaman ini hingga minimal Maqbul.`,
      suggestedPassed: false,
    };
  }

  if (summary.khafi + summary.lazim >= 3) {
    return {
      action: "advance_review",
      badgeClass: "badge-khafi",
      title: "Saran Sistem: Lanjut (Minimal Maqbul) dengan Muraja'ah",
      reason: `0 Lahn Jali dan memenuhi batas minimal Maqbul, dengan ${summary.khafi + summary.lazim} catatan tajwid/kelancaran ringan. Sesi berikutnya otomatis diarahkan lanjut ke halaman berikutnya sambil merefleksikan catatan ini.`,
      suggestedPassed: true,
    };
  }

  return {
    action: "advance",
    badgeClass: "badge-success",
    title: "Saran Sistem: Lanjut ke Tingkat / Halaman Berikutnya",
    reason:
      summary.total === 0
        ? "Sempurna! 0 catatan kesalahan dan lulus minimal Maqbul. Sesi berikutnya akan otomatis dilanjutkan ke halaman berikutnya."
        : `Sangat baik! 0 Lahn Jali, lulus minimal Maqbul, dan hanya ${summary.total} catatan ringan. Sesi berikutnya otomatis dilanjutkan ke halaman berikutnya.`,
    suggestedPassed: true,
  };
}

export function selectedModulesFor(sessionOrMode) {
  if (Array.isArray(sessionOrMode?.selectedModules)) {
    return ["tahsin", "tahfidz", "tajwid"].filter((key) => sessionOrMode.selectedModules.includes(key));
  }
  const modeType = typeof sessionOrMode === "string" ? sessionOrMode : sessionOrMode?.modeType;
  if (modeType === "both") return ["tahsin", "tahfidz"];
  return String(modeType || "tahsin").split("+").filter((key) => ["tahsin", "tahfidz", "tajwid"].includes(key));
}

export function encodeSessionMode(modules) {
  const selected = ["tahsin", "tahfidz", "tajwid"].filter((key) => modules.includes(key));
  if (selected.length === 2 && selected.includes("tahsin") && selected.includes("tahfidz")) return "both";
  return selected.join("+") || "tahsin";
}

/**
 * Generates contextual appreciation for the student comparing today's errors
 * against the previous session's comments/errors!
 */
export function generateContextualAppreciation({ student, currentPins, previousSession, previousPins }) {
  const firstName = (student?.name || "Ananda").split(" ")[0];
  const curr = summarizePinErrors(currentPins);
  const prev = summarizePinErrors(previousPins || []);

  // Identify specific aspects that were errors previously but improved or disappeared today
  const improvedLabels = [];
  for (const [label, prevInfo] of prev.byTemplate.entries()) {
    const currCount = curr.byTemplate.get(label)?.count || 0;
    if (currCount < prevInfo.count) {
      improvedLabels.push(label);
    }
  }

  const remainingLabels = [...curr.byTemplate.keys()].slice(0, 2);

  // Case 1: Clean / virtually error-free session
  if (curr.jali === 0 && curr.total <= 1) {
    if (improvedLabels.length > 0) {
      return `MasyaAllah ${firstName}, luar biasa! Hari ini bacaanmu sangat bersih tanpa kesalahan berarti, dan ada perbaikan nyata pada aspek ${improvedLabels
        .slice(0, 2)
        .join(" & ")} dibanding pertemuan sebelumnya. Pertahankan terus ya!`;
    }
    return `MasyaAllah ${firstName}, bacaan hari ini sangat baik dan tidak ada kesalahan berarti (0 Lahn Jali)! Terus jaga tartil dan istiqamah muraja'ah di rumah ya.`;
  }

  // Case 2: Clear aspect improvement compared to previous meeting
  if (improvedLabels.length > 0) {
    const tail =
      remainingLabels.length > 0
        ? ` Tinggal sedikit lagi menyempurnakan aspek ${remainingLabels.join(" & ")} pada pin yang sudah ustadz/ustadzah tandai di PDF.`
        : " Pertahankan progres hebat ini!";
    return `Alhamdulillah ${firstName}, ada perbaikan yang sangat baik hari ini pada aspek ${improvedLabels
      .slice(0, 2)
      .join(" & ")} yang sebelumnya masih menjadi catatan!${tail}`;
  }

  // Case 3: Total error count dropped compared to previous session
  if (previousSession && prev.total > 0 && curr.total < prev.total) {
    return `Barakallahu fiik ${firstName}! Terlihat kemajuan dibanding pertemuan sebelumnya (catatan koreksi berkurang dari ${prev.total} menjadi ${curr.total}). Terus semangat berlatih ya!`;
  }

  // Case 4: Still working through errors — warm & actionable encouragement
  if (remainingLabels.length > 0) {
    return `Terima kasih sudah belajar dengan sungguh-sungguh hari ini, ${firstName}! Coba buka kembali file PDF dan klik pin catatan pada bagian ${remainingLabels.join(
      " & "
    )} agar pertemuan berikutnya semakin lancar.`;
  }

  return `Alhamdulillah ${firstName}, terima kasih atas semangat belajarmu hari ini! Terus istiqamah membaca Al-Qur'an setiap hari ya.`;
}

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function formatDateId(iso) {
  if (!iso) return "-";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatTimeId(iso) {
  if (!iso) return "-";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const STEP_META = [
  { num: 1, key: "opening", label: "Salam & Overview" },
  { num: 2, key: "opening_prayer", label: "Doa" },
  { num: 3, key: "mode_setup", label: "Apersepsi & Mode" },
  { num: 4, key: "tahsin", label: "Tahsin" },
  { num: 5, key: "tahfidz", label: "Tahfidz" },
  { num: 6, key: "tajwid", label: "Tajwid" },
  { num: 7, key: "evaluation", label: "Evaluasi & Apresiasi" },
  { num: 8, key: "closing", label: "Penutupan" },
];
