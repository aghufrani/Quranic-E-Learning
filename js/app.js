import { syncFastPage, preserveFastPage } from "./firebaseLive.js";
import { flushArchives } from "./archives.js";
// Main Application Shell, Router, Sidebar Navigation & Quick Role Switcher
import { leaveReader } from "./reader.js?v=20270102e";
import { icon } from "./icons.js";
import { getCurrentUser, getState, subscribe, updateState, updateStateRemote } from "./store.js";
import { clearActiveSession, fetchActiveSession, fetchActiveSessionRecord, logoutFromGas, publishActiveSession, reportStudentFullscreenExit, restoreGasSession } from "./api.js";
import { esc, initials, showToast } from "./ui.js";
import { renderLogin } from "./views/login.js";
import { renderAdminView } from "./views/admin.js";
import { renderTeacherView, stopLocalTimer } from "./views/teacher.js";
import { renderStudentView } from "./views/student.js";
import { renderParentView } from "./views/parent.js";

const NAV_BY_ROLE = {
  admin: [
    { key: "dashboard", label: "Ringkasan Lembaga", icon: "layoutDashboard" },
    { key: "users", label: "Pengguna & Relasi", icon: "users" },
    { key: "schedules", label: "Jadwal & Ketepatan Waktu", icon: "clock" },
    { key: "sessions", label: "Sesi & Rekaman", icon: "play" },
    { key: "annotations", label: "PDF & Pin Siswa", icon: "pin" },
    { key: "performance", label: "Laporan Perkembangan", icon: "fileText" },
    { key: "books", label: "Buku PDF Drive", icon: "bookOpen" },
    { key: "curriculum", label: "SOP, Doa & Tajwid", icon: "clipboard" },
  ],
  guru: [
    { key: "dashboard", label: "Siswa Ampuan", icon: "users" },
    { key: "session", label: "Ruang Sesi Belajar", icon: "play" },
    { key: "history", label: "Riwayat Sesi", icon: "fileText" },
    { key: "performance", label: "Laporan Perkembangan", icon: "fileText" },
  ],
  siswa: [
    { key: "dashboard", label: "Progres & Jadwal", icon: "layoutDashboard" },
    { key: "tajwid", label: "Modul Tajwid", icon: "bookOpen" },
    { key: "live", label: "Ikuti Layar Guru", icon: "radio" },
    { key: "review", label: "Buka PDF Ber-Anotasi", icon: "bookOpen" },
    { key: "performance", label: "Laporan Perkembangan", icon: "fileText" },
  ],
  wali: [
    { key: "dashboard", label: "Pantauan Anak", icon: "layoutDashboard" },
    { key: "pdf", label: "Buka PDF Ber-Anotasi", icon: "bookOpen" },
    { key: "reports", label: "Laporan & Cetak PDF", icon: "fileText" },
    { key: "performance", label: "Laporan Perkembangan", icon: "fileText" },
  ],
};

const ROLE_LABELS = {
  admin: "Admin Lembaga",
  guru: "Guru Pengampu",
  siswa: "Siswa / Santri",
  wali: "Orang Tua / Wali",
};

let mobileSidebarOpen = false;

const shortLabels = {
  dashboard: "Beranda", session: "Sesi", sessions: "Sesi", annotations: "Anotasi", history: "Riwayat",
  performance: "Progres", review: "Buku", pdf: "Buku", reports: "Rapor", tajwid: "Tajwid",
  live: "Kelas", schedules: "Jadwal", users: "Akun", books: "Buku", curriculum: "Materi"
};
function setMenu(open) {
  mobileSidebarOpen = open;
  document.querySelector("#app-sidebar")?.classList.toggle("open",open);
  document.querySelector("#btn-mobile-menu")?.setAttribute("aria-expanded",String(open));
}
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && mobileSidebarOpen) setMenu(false);
});

let lastScreen = "";
let livePollTimer = null;
let teacherFocusPollTimer = null;
let liveHeartbeatTimer = null;
let livePublishTimer = null;
let pendingLiveSession = null;
let pendingLiveHeartbeat = false;
let publishingLiveSession = false;
let lastPublishedSession = "";
let teacherSessionId = null;
let teacherStudentId = null;
let livePollInFlight = false;
let liveSyncError = "";
let teacherFocusPollInFlight = false;
let seenFocusSessionId = null;
const seenFocusEventIds = new Set();
let studentFullscreenSessionId = null;

function focusEventId() {
  return globalThis.crypto?.randomUUID?.() || `focus-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function pollTeacherFullscreenEvents(session) {
  if (teacherFocusPollInFlight) return;
  teacherFocusPollInFlight = true;
  fetchActiveSessionRecord()
    .then((record) => {
      if (record?.session?.id !== session.id) return;
      if (seenFocusSessionId !== session.id) {
        seenFocusSessionId = session.id;
        seenFocusEventIds.clear();
      }
      const student = getState().users.find((entry) => entry.id === session.studentId);
      for (const event of record.focusEvents || []) {
        if (event.type !== "fullscreen-exit" || seenFocusEventIds.has(event.id)) continue;
        seenFocusEventIds.add(event.id);
        showToast(`${student?.name || "Siswa"} keluar dari layar penuh.`);
      }
    })
    .catch((error) => console.warn("Gagal memeriksa status fokus siswa:", error))
    .finally(() => { teacherFocusPollInFlight = false; });
}

function currentStudentLiveSession() {
  const state = getState();
  const user = state.users.find((entry) => entry.id === state.currentUserId);
  const session = state.activeSession;
  return user?.role === "siswa" && session?.studentId === user.id ? session : null;
}

function reportFullscreenExit(sessionId, eventId, attempt = 0) {
  reportStudentFullscreenExit(sessionId, eventId).catch((error) => {
    if (attempt < 2 && currentStudentLiveSession()?.id === sessionId) {
      setTimeout(() => reportFullscreenExit(sessionId, eventId, attempt + 1), 900);
      return;
    }
    console.warn("Gagal mengirim notifikasi keluar fullscreen:", error);
  });
}

function noteStudentFullscreenState() {
  const session = currentStudentLiveSession();
  if (!session) {
    studentFullscreenSessionId = null;
    return;
  }
  document.body.classList.add("student-session-focus");
  if (document.fullscreenElement) studentFullscreenSessionId = session.id;
  const control = document.querySelector("[data-student-fullscreen-button]");
  if (control) control.hidden = Boolean(document.fullscreenElement);
}

document.addEventListener("fullscreenchange", () => {
  const session = currentStudentLiveSession();
  if (!session) return;
  const control = document.querySelector("[data-student-fullscreen-button]");
  if (document.fullscreenElement) {
    studentFullscreenSessionId = session.id;
    if (control) control.hidden = true;
    return;
  }
  if (control) control.hidden = false;
  if (studentFullscreenSessionId !== session.id) return;
  studentFullscreenSessionId = null;
  reportFullscreenExit(session.id, focusEventId());
});

function showLiveSyncStatus(message, error = false) {
  liveSyncError = error ? message : "";
  const badge = document.querySelector("#live-sync-state");
  if (!badge) return;
  badge.textContent = message;
  badge.title = error ? message : "Sesi guru dan siswa tersinkron melalui Apps Script.";
  badge.classList.toggle("badge-khafi", error);
  badge.classList.toggle("badge-success", !error);
}

const endedSessionIds = new Set();

export function endLiveSessionSync(studentId, sessionId) {
  if (sessionId) endedSessionIds.add(sessionId);
  clearTimeout(livePublishTimer); livePublishTimer = null;
  clearInterval(liveHeartbeatTimer); liveHeartbeatTimer = null;
  clearInterval(teacherFocusPollTimer); teacherFocusPollTimer = null;
  seenFocusSessionId = null; seenFocusEventIds.clear();
  pendingLiveSession = null;
  pendingLiveHeartbeat = false;
  teacherSessionId = null;
  teacherStudentId = null;
  lastPublishedSession = "";
  liveSyncError = "";
  syncFastPage({ ...getState(), activeSession: null }, getCurrentUser());
  if (studentId && getState().authToken) {
    clearActiveSession(studentId, sessionId || "").catch(() => {
      setTimeout(() => {
        if (getState().authToken) clearActiveSession(studentId, sessionId || "").catch(() => {});
      }, 800);
    });
  }
}
window.__endLiveSessionSync = endLiveSessionSync;

function queueLivePublish(session, force = false) {
  if (session?.operation !== "clear" && session?.id && endedSessionIds.has(session.id)) return;
  const { proofImageUrl, fullRecitationAudioUrl, summaryAudioUrl, ...live } = session;
  pendingLiveSession = structuredClone(live);
  pendingLiveHeartbeat ||= force;
  if (livePublishTimer) return;
  livePublishTimer = setTimeout(async () => {
    livePublishTimer = null;
    if (publishingLiveSession || !pendingLiveSession) return;
    publishingLiveSession = true;
    try {
      while (pendingLiveSession) {
        const next = pendingLiveSession;
        const forceHeartbeat = pendingLiveHeartbeat;
        pendingLiveSession = null;
        pendingLiveHeartbeat = false;
        if (next.operation === "clear") {
          await clearActiveSession(next.studentId, next.sessionId);
          lastPublishedSession = "";
          continue;
        }
        if (next.id && endedSessionIds.has(next.id)) continue;
        const serialized = JSON.stringify(next);
        if (serialized === lastPublishedSession && !forceHeartbeat) continue;
        await publishActiveSession(next);
        if (getState().activeSession?.id === next.id) syncFastPage(getState(), getCurrentUser(), true);
        lastPublishedSession = serialized;
        showLiveSyncStatus("Perubahan diterima server");
      }
    } catch (error) {
      const msg = String(error?.message || error);
      if (/SESSION_ENDED|SESSION_ALREADY_ACTIVE|TEACHER_SESSION_ACTIVE|STUDENT_SESSION_ACTIVE/.test(msg)) {
        clearInterval(liveHeartbeatTimer); liveHeartbeatTimer = null;
        pendingLiveSession = null;
      }
      showLiveSyncStatus(`Sinkronisasi gagal: ${msg}`, true);
      console.error("Sinkronisasi sesi guru gagal:", error);
    } finally {
      publishingLiveSession = false;
      if (pendingLiveSession) queueLivePublish(pendingLiveSession);
    }
  }, 80);
}

function queueLiveClear(studentId, sessionId) {
  if (sessionId) endedSessionIds.add(sessionId);
  queueLivePublish({ operation:"clear", studentId, sessionId });
}

function pollStudentLiveSession() {
  if (livePollInFlight) return;
  livePollInFlight = true;
  const token = getState().authToken;
  return fetchActiveSession(token)
    .then((rawRemote) => {
      if (token !== getState().authToken) return;
      const st = getState();
      const remote = rawRemote
        && String(rawRemote.studentId) === String(st.currentUserId)
        && !st.sessions.some((s) => s && s.id === rawRemote.id)
        ? rawRemote
        : null;
      const current = st.activeSession;
      showLiveSyncStatus(remote ? "Mengikuti sesi guru" : "Menunggu sesi guru");
      if ((remote?.id || null) === (current?.id || null) && (remote?.remoteUpdatedAt || "") === (current?.remoteUpdatedAt || "")) return;
      updateStateRemote((state) => {
        const wasActive = Boolean(state.activeSession?.studentId === state.currentUserId);
        state.activeSession = preserveFastPage(remote);
        if (remote?.studentId === state.currentUserId) state.activeRoute = "live";
        else if (wasActive && state.activeRoute === "live") state.activeRoute = "dashboard";
      });
    })
    .catch((error) => showLiveSyncStatus(`Koneksi sesi gagal: ${error.message}`, true))
    .finally(() => { livePollInFlight = false; });
}

function syncSessionAcrossDevices(state) {
  const user = state.users.find((entry) => entry.id === state.currentUserId);
  const rawActive = state.activeSession;
  const activeSafe = rawActive && !endedSessionIds.has(rawActive.id) ? rawActive : null;
  syncFastPage(activeSafe === rawActive ? state : { ...state, activeSession: null }, user);
  if (!user || !state.authToken) {
    clearTimeout(livePollTimer); livePollTimer = null;
    clearInterval(teacherFocusPollTimer); teacherFocusPollTimer = null;
    clearInterval(liveHeartbeatTimer); liveHeartbeatTimer = null;
    clearTimeout(livePublishTimer); livePublishTimer = null;
    teacherSessionId = null; lastPublishedSession = ""; pendingLiveSession = null;
    return;
  }
  if (user.role === "guru") {
    clearTimeout(livePollTimer); livePollTimer = null;
    const active = activeSafe?.teacherId === user.id ? activeSafe : null;
    if (active) {
      if (teacherSessionId !== active.id) {
        teacherSessionId = active.id; teacherStudentId = active.studentId; lastPublishedSession = ""; liveSyncError = "";
        showLiveSyncStatus("Menghubungkan siswa…");
      }
      queueLivePublish(active);
      if (!teacherFocusPollTimer) {
        pollTeacherFullscreenEvents(active);
        teacherFocusPollTimer = setInterval(() => {
          const latest = getState();
          if (latest.currentUserId === user.id && latest.activeSession?.teacherId === user.id && !endedSessionIds.has(latest.activeSession.id)) {
            pollTeacherFullscreenEvents(latest.activeSession);
          }
        }, 2500);
      }
      if (!liveHeartbeatTimer) liveHeartbeatTimer = setInterval(() => {
        const latest = getState();
        if (latest.currentUserId === user.id && latest.activeSession?.teacherId === user.id && !endedSessionIds.has(latest.activeSession.id)) {
          queueLivePublish(latest.activeSession, true);
        }
      }, 20000);
    } else if (teacherSessionId) {
      const previousId = teacherSessionId;
      const previousStudentId = teacherStudentId;
      teacherSessionId = null; lastPublishedSession = ""; pendingLiveSession = null; pendingLiveHeartbeat = false;
      clearInterval(teacherFocusPollTimer); teacherFocusPollTimer = null;
      seenFocusSessionId = null; seenFocusEventIds.clear();
      clearTimeout(livePublishTimer); livePublishTimer = null;
      if (previousStudentId) queueLiveClear(previousStudentId, previousId);
      teacherStudentId = null;
      clearInterval(liveHeartbeatTimer); liveHeartbeatTimer = null;
    }
    return;
  }
  clearInterval(liveHeartbeatTimer); liveHeartbeatTimer = null;
  clearInterval(teacherFocusPollTimer); teacherFocusPollTimer = null;
  if (user.role === "siswa" && !livePollTimer) {
    const tick = async () => {
      const timer = livePollTimer;
      const start = Date.now();
      await pollStudentLiveSession();
      if (timer !== livePollTimer) return;
      const interval = getState().activeSession ? 1200 : 2500;
      livePollTimer = setTimeout(tick, Math.max(300, interval - (Date.now() - start)));
    };
    livePollTimer = setTimeout(tick, 0);
  } else if (user.role !== "siswa") {
    clearTimeout(livePollTimer); livePollTimer = null;
  }
}
function renderApp(_, remote = false) {
  const root = document.getElementById("app");
  if (!root) return;

  const s = getState();
  const user = getCurrentUser();

  if (!user) {
    stopLocalTimer();
    leaveReader();
    document.body.classList.remove("student-session-focus");
    lastScreen = "";
    renderLogin(root);
    return;
  }

  const studentSessionLocked = user.role === "siswa" && s.activeSession?.studentId === user.id;
  const navItems = studentSessionLocked
    ? (NAV_BY_ROLE[user.role] || []).filter((item) => item.key === "live")
    : NAV_BY_ROLE[user.role] || [];
  const activeNav = navItems.find((n) => n.key === s.activeRoute) || navItems[0];
  const currentRoute = activeNav ? activeNav.key : "dashboard";

  // Pembaruan sesi dari tab lain tidak boleh menghapus jawaban yang belum dikirim.
  if (currentRoute === "tajwid" && root.querySelector("#view-outlet form") &&
      root.querySelector("#view-outlet").dataset.moduleStudent === user.id) return;

  const active = s.activeSession;
  const screen = [user.id,currentRoute,...(["live","session"].includes(currentRoute) ?
    [active?.id,active?.currentStep,active?.oralStage] : [])].join(":");
  if (remote && screen === lastScreen) {
    const follow = root.querySelector("#student-follow-reader");
    if (follow?.reader && active?.studentId === user.id) {
      follow.reader.setContext(active.liveViewBookId,active.liveViewPage,active.liveViewMode);
      return;
    }
    // Sinkronisasi tab lain tidak boleh memutus rekaman atau goresan guru.
    if (root.querySelector("#teacher-reader-mount") || root.querySelector(".reader-full")) return;
  }
  if (lastScreen !== screen) window.scrollTo(0,0);
  lastScreen = screen;
  if (user.role !== "guru") stopLocalTimer();
  leaveReader();
  const hasTeacherSession = user.role === "guru" && Boolean(s.activeSession);
  const hasStudentLiveSession =
    user.role === "siswa" && Boolean(s.activeSession && s.activeSession.studentId === user.id);
  document.body.classList.toggle("student-session-focus", hasStudentLiveSession);
  if (hasStudentLiveSession) noteStudentFullscreenState();
  else studentFullscreenSessionId = null;

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar ${mobileSidebarOpen ? "open" : ""}" id="app-sidebar">
        <div class="sidebar-brand">
          <div class="brand-mark">${icon("bookOpen")}</div>
          <div>
            <div class="brand-name">Quranic E-Learning</div>
            <div class="brand-sub">Tahsin &amp; Tahfidz</div>
          </div>
        </div>

        <div class="sidebar-user">
          <div class="avatar ${esc(user.avatarColor || "")}">${initials(user.name)}</div>
          <div style="min-width:0;">
            <div style="font-weight:700; font-size:13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${esc(user.name)}
            </div>
            <div style="font-size:11.5px; color:var(--text-muted);">${esc(ROLE_LABELS[user.role])}</div>
          </div>
        </div>

        <nav class="sidebar-nav">
          <div class="nav-section-label">Menu Utama</div>
          ${navItems
            .map(
              (item) => `
              <button
                type="button"
                class="nav-item ${currentRoute === item.key ? "active" : ""}"
                data-route="${item.key}"
              >
                ${icon(item.icon)}
                <span>${esc(item.label)}</span>
                ${
                  item.key === "session" && hasTeacherSession
                    ? `<span class="badge badge-success" style="margin-left:auto; padding:2px 6px; font-size:10px;">Aktif</span>`
                    : item.key === "live" && hasStudentLiveSession
                      ? `<span class="badge badge-live" style="margin-left:auto; padding:2px 6px; font-size:10px;">LIVE</span>`
                      : ""
                }
              </button>`
            )
            .join("")}
        </nav>

        <div class="sidebar-footer">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-logout" style="width:100%; justify-content:center;">
            ${icon("logout")} Keluar
          </button>
        </div>
      </aside>
      <button class="nav-shade" aria-label="Tutup menu"></button>
      <nav class="phone-nav no-print" aria-label="Menu utama">
        ${navItems.map(item => `<button type="button" data-mobile-route="${item.key}"
          ${item.key===currentRoute ? 'aria-current="page"' : ""}
          class="${item.key==="live" && hasStudentLiveSession || item.key==="session" && hasTeacherSession ? "in-session" : ""}">
          ${icon(item.key==="performance" ? "barChart" : item.icon)}<span>${shortLabels[item.key]}</span>
        </button>`).join("")}
      </nav>

      <div class="main-wrap">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="btn btn-ghost btn-icon mobile-menu-btn" id="btn-mobile-menu" aria-label="Menu" aria-controls="app-sidebar" aria-expanded="${mobileSidebarOpen}" ${studentSessionLocked ? "hidden" : ""}>
              ${icon("menu")}
            </button>
            <h1 class="page-title">${esc(activeNav?.label || "Dashboard")}</h1>
          </div>

          <div class="row" style="gap:8px;">
            ${user.role === "guru" && hasTeacherSession ? `<span hidden class="badge badge-neutral" id="page-receipt" aria-live="polite"></span>` : ""}
            ${user.role === "guru" && hasTeacherSession || user.role === "siswa" && currentRoute === "live" ? `<span class="badge badge-neutral" id="live-sync-state">${liveSyncError ? esc(liveSyncError) : "Menghubungkan sesi…"}</span>` : ""}
            ${
              hasTeacherSession
                ? `<span class="badge badge-success">● Sesi Guru Berjalan</span>`
                : hasStudentLiveSession
                  ? `<span class="badge badge-live"><span class="live-dot"></span> Sesi Dimulai — Ikuti Layar Guru</span>`
                  : ""
            }
          </div>
        </header>

        <main class="main-content" id="view-outlet"></main>
      </div>
    </div>
  `;

  root.querySelector(".nav-shade").onclick = () => setMenu(false);
  root.querySelectorAll("[data-mobile-route]").forEach(b => {
    b.onclick = () => root.querySelector(`[data-route="${b.dataset.mobileRoute}"]`).click();
  });
  root.querySelectorAll("[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mobileSidebarOpen = false;
      updateState((st) => {
        st.activeRoute = btn.dataset.route;
      });
    });
  });

  root.querySelector("#btn-logout")?.addEventListener("click", () => {
    mobileSidebarOpen = false;
    logoutFromGas();
  });

  root.querySelector("#btn-mobile-menu")?.addEventListener("click", () => {
    setMenu(!mobileSidebarOpen);
  });

  const outlet = root.querySelector("#view-outlet");
  if (user.role === "admin") renderAdminView(outlet, currentRoute);
  else if (user.role === "guru") renderTeacherView(outlet, currentRoute);
  else if (user.role === "siswa") renderStudentView(outlet, currentRoute);
  else if (user.role === "wali") renderParentView(outlet, currentRoute);
  for (const table of outlet.querySelectorAll("table.table")) {
    if (!table.tHead) continue;
    const labels = [...table.tHead.querySelectorAll("th")].map(h => h.textContent.trim());
    table.classList.add("phone-cards");
    table.querySelectorAll("tbody tr").forEach(row => {
      [...row.cells].forEach((td,i) => { if (td.colSpan === 1) td.dataset.label = labels[i] || ""; });
    });
  }
}

subscribe(renderApp);
subscribe(syncSessionAcrossDevices, true);
renderApp();
let archiveToken = null;
subscribe(state => {
  if (archiveToken === state.authToken) return;
  archiveToken = state.authToken;
  if (archiveToken) void flushArchives();
});
window.addEventListener("online", flushArchives);
restoreGasSession().then(() => { archiveToken = getState().authToken; void flushArchives(); });
syncSessionAcrossDevices(getState());
