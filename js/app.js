// Main Application Shell, Router, Sidebar Navigation & Quick Role Switcher
import { icon } from "./icons.js";
import { getCurrentUser, getState, subscribe, updateState } from "./store.js";
import { isGasConnected } from "./api.js";
import { esc, initials } from "./ui.js";
import { renderLogin } from "./views/login.js";
import { renderAdminView } from "./views/admin.js";
import { renderTeacherView } from "./views/teacher.js";
import { renderStudentView } from "./views/student.js";
import { renderParentView } from "./views/parent.js";
import { openSettingsModal } from "./views/settingsModal.js";

const NAV_BY_ROLE = {
  admin: [
    { key: "dashboard", label: "Ringkasan Lembaga", icon: "layoutDashboard" },
    { key: "schedules", label: "Jadwal & Ketepatan Waktu", icon: "clock" },
    { key: "users", label: "Pengguna & Relasi", icon: "users" },
    { key: "books", label: "Buku PDF Drive", icon: "bookOpen" },
    { key: "curriculum", label: "SOP, Doa & Tajwid", icon: "clipboard" },
  ],
  guru: [
    { key: "dashboard", label: "Siswa Ampuan", icon: "users" },
    { key: "session", label: "Ruang Sesi Belajar", icon: "play" },
    { key: "history", label: "Riwayat Sesi", icon: "fileText" },
  ],
  siswa: [
    { key: "dashboard", label: "Progres & Jadwal", icon: "layoutDashboard" },
    { key: "live", label: "Ikuti Layar Guru", icon: "radio" },
    { key: "review", label: "Buka PDF Ber-Anotasi", icon: "bookOpen" },
  ],
  wali: [
    { key: "dashboard", label: "Pantauan Anak", icon: "layoutDashboard" },
    { key: "pdf", label: "Buka PDF Ber-Anotasi", icon: "bookOpen" },
    { key: "reports", label: "Laporan & Cetak PDF", icon: "fileText" },
  ],
};

const ROLE_LABELS = {
  admin: "Admin Lembaga",
  guru: "Guru Pengampu",
  siswa: "Siswa / Santri",
  wali: "Orang Tua / Wali",
};

let mobileSidebarOpen = false;

function renderApp() {
  const root = document.getElementById("app");
  if (!root) return;

  const s = getState();
  const user = getCurrentUser();

  if (!user) {
    renderLogin(root);
    return;
  }

  const navItems = NAV_BY_ROLE[user.role] || [];
  const activeNav = navItems.find((n) => n.key === s.activeRoute) || navItems[0];
  const currentRoute = activeNav ? activeNav.key : "dashboard";

  const connected = isGasConnected();
  const hasTeacherSession = user.role === "guru" && Boolean(s.activeSession);
  const hasStudentLiveSession =
    user.role === "siswa" && Boolean(s.activeSession && s.activeSession.studentId === user.id);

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
          <div class="role-switch-label">Ganti Peran Demo</div>
          <div class="role-switch-grid">
            ${["guru", "wali", "siswa", "admin"]
              .map(
                (r) => `
                <button type="button" class="role-chip ${user.role === r ? "active" : ""}" data-switch-role="${r}">
                  ${r === "wali" ? "Orang Tua" : r.charAt(0).toUpperCase() + r.slice(1)}
                </button>`
              )
              .join("")}
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-logout" style="width:100%; justify-content:center;">
            ${icon("logout")} Keluar / Pilih Akun
          </button>
        </div>
      </aside>

      <div class="main-wrap">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="btn btn-ghost btn-icon mobile-menu-btn" id="btn-mobile-menu" aria-label="Menu">
              ${icon("menu")}
            </button>
            <h1 class="page-title">${esc(activeNav?.label || "Dashboard")}</h1>
          </div>

          <div class="row" style="gap:8px;">
            ${
              hasTeacherSession
                ? `<span class="badge badge-success">● Sesi Guru Berjalan</span>`
                : hasStudentLiveSession
                  ? `<span class="badge badge-live"><span class="live-dot"></span> Sesi Dimulai — Ikuti Layar Guru</span>`
                  : ""
            }
            <button type="button" class="btn btn-secondary btn-sm" id="btn-open-settings" title="Hubungkan Google Drive / Apps Script">
              ${icon("cloud")}
              <span>${connected ? "Google Drive Aktif" : "Mode Prototipe Lokal"}</span>
            </button>
          </div>
        </header>

        <main class="main-content" id="view-outlet"></main>
      </div>
    </div>
  `;

  root.querySelectorAll("[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mobileSidebarOpen = false;
      updateState((st) => {
        st.activeRoute = btn.dataset.route;
      });
    });
  });

  root.querySelectorAll("[data-switch-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetRole = btn.dataset.switchRole;
      const targetUser = getState().users.find((u) => u.role === targetRole);
      if (!targetUser) return;
      mobileSidebarOpen = false;
      updateState((st) => {
        st.currentUserId = targetUser.id;
        st.activeRoute = "dashboard";
      });
    });
  });

  root.querySelector("#btn-logout")?.addEventListener("click", () => {
    mobileSidebarOpen = false;
    updateState((st) => {
      st.currentUserId = null;
      st.activeRoute = "dashboard";
    });
  });

  root.querySelector("#btn-mobile-menu")?.addEventListener("click", () => {
    mobileSidebarOpen = !mobileSidebarOpen;
    root.querySelector("#app-sidebar")?.classList.toggle("open", mobileSidebarOpen);
  });

  root.querySelector("#btn-open-settings")?.addEventListener("click", () => {
    openSettingsModal();
  });

  const outlet = root.querySelector("#view-outlet");
  if (user.role === "admin") renderAdminView(outlet, currentRoute);
  else if (user.role === "guru") renderTeacherView(outlet, currentRoute);
  else if (user.role === "siswa") renderStudentView(outlet, currentRoute);
  else if (user.role === "wali") renderParentView(outlet, currentRoute);
}

subscribe(renderApp);
renderApp();
