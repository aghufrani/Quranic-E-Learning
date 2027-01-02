// Admin Dashboard: Full Institution Overview, Users & Relations (Gmail + Password),
// All Sessions & Recordings Manager, Student PDF & Pin Manager, Performance Reports,
// Schedules, Drive Books Access, Curriculum SOP & Tajwid Templates.
import { icon } from "../icons.js";
import {
  DAYS_ID,
  formatDateId,
  formatTimeId,
  getState,
  getStudentAllPins,
  isBookAvailableToStudents,
  getStudentPunctualityStats,
  getUserById,
  uid,
  updateState,
} from "../store.js";
import {
  clearActiveSession,
  deleteScheduleFromDrive,
  deleteSessionFromDrive,
  deleteTemplateFromDrive,
  deleteUserFromDrive,
  ensureAllStudentAnnotationsLoaded,
  isGasConnected,
  saveScheduleToDrive,
  saveSopToDrive,
  saveStudentBookAccess,
  saveTemplateToDrive,
  saveUserToDrive,
  syncBooksFromDrive,
} from "../api.js";
import { mountSessionAudioPlayer, resolveMediaDataUrl } from "../sessionAudio.js";
import { mountPinDirectory } from "../pinDirectory.js";
import { mountInteractiveReader } from "../reader.js?v=20270102f";
import { renderPerformance } from "./tajwid.js";
import { categoryMeta, esc, gradeBadge, modeBadge, openImageLightbox, openModal, showToast } from "../ui.js";

let adminSelectedStudentId = null;
let adminUserFilter = "all";
let adminDirHandle = null;
let adminAudioPlayers = [];

function cleanupAdminResources() {
  adminDirHandle?.destroy?.();
  adminDirHandle = null;
  while (adminAudioPlayers.length) {
    try { adminAudioPlayers.pop()?.destroy?.(); } catch { /* ignore */ }
  }
}

export function renderAdminView(container, route) {
  cleanupAdminResources();
  if (route === "schedules") return renderAdminSchedules(container);
  if (route === "users") return renderAdminUsers(container);
  if (route === "sessions") return renderAdminSessions(container);
  if (route === "annotations") return renderAdminAnnotations(container);
  if (route === "performance") {
    const allStudents = getState().users.filter((u) => u.role === "siswa");
    return renderPerformance(container, allStudents);
  }
  if (route === "books") return renderAdminBooks(container);
  if (route === "curriculum") return renderAdminCurriculum(container);
  renderAdminOverview(container);
}

function renderAdminSessions(container) {
  const s = getState();
  const active = s.activeSession;
  const sessions = [...(s.sessions || [])].sort(
    (a, b) => new Date(b.startedAt || b.date || 0) - new Date(a.startedAt || a.date || 0)
  );
  const activeStu = active ? getUserById(active.studentId) : null;
  const activeGuru = active ? getUserById(active.teacherId) : null;

  container.innerHTML = `
    <div class="stack">
      ${
        active
          ? `<div class="card" style="border-color:#fca5a5; background:#fff5f5;">
               <div class="card-body row-between" style="padding:14px 18px;">
                 <div>
                   <span class="badge badge-live" style="margin-bottom:4px;"><span class="live-dot"></span> Sesi Live Aktif</span>
                   <div style="font-weight:700;">${esc(activeGuru?.name || active.teacherId)} sedang membimbing ${esc(activeStu?.name || active.studentId)}</div>
                   <div style="font-size:12px; color:var(--text-secondary);">Tahap ${active.currentStep}/8 • Media: ${esc(active.meetingChannel || "Zoom")}</div>
                 </div>
                 <button type="button" class="btn btn-danger btn-sm" id="btn-admin-force-clear">Paksa Hentikan Sesi Aktif</button>
               </div>
             </div>`
          : ""
      }

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("play")} Seluruh Sesi &amp; Rekaman (${sessions.length})</h3>
            <p class="card-subtitle">Admin dapat memutar ulang seluruh rekaman sesi, meninjau bukti, atau menghapus sesi duplikat/uji.</p>
          </div>
        </div>
        <div class="card-body stack" style="gap:12px;">
          ${
            sessions.length === 0
              ? `<div class="empty-state">Belum ada sesi tercatat.</div>`
              : sessions.map((sess) => {
                  const stu = getUserById(sess.studentId);
                  const guru = getUserById(sess.teacherId);
                  return `
                    <div style="border:1px solid var(--border); border-radius:12px; padding:14px 16px; background:var(--surface);">
                      <div class="row-between" style="gap:8px; margin-bottom:8px; flex-wrap:wrap;">
                        <div>
                          <strong>${esc(stu?.name || sess.studentId)}</strong>
                          <span style="font-size:12px; color:var(--text-muted);"> • Guru: ${esc(guru?.name || sess.teacherId)} • ${formatDateId(sess.startedAt)} ${formatTimeId(sess.startedAt)} (${Math.max(1, Math.round((sess.durationSec || 0) / 60))} mnt)</span>
                        </div>
                        <div class="row" style="gap:6px;">
                          ${modeBadge(sess.modeType)}
                          <span class="badge badge-jali">${sess.errorSummary?.jali || 0} Jali</span>
                          <span class="badge badge-khafi">${sess.errorSummary?.khafi || 0} Khafi</span>
                          <span class="badge badge-lazim">${sess.errorSummary?.lazim || 0} Lazim</span>
                          <button type="button" class="btn btn-soft btn-sm" data-admin-load-rec="${esc(sess.id)}">Putar Rekaman</button>
                          ${sess.proofImageUrl || sess.proofImageFileId ? `<button type="button" class="btn btn-secondary btn-sm" data-admin-view-proof="${esc(sess.id)}">${icon("image")} Bukti</button>` : ""}
                          <button type="button" class="btn btn-ghost btn-sm" data-admin-del-sess="${esc(sess.id)}" style="color:var(--jali);">${icon("trash")} Hapus</button>
                        </div>
                      </div>
                      ${sess.modules?.tahsin ? `<div style="font-size:12.5px;">📖 Tahsin: ${esc(sess.modules.tahsin.rangeLabel)} ${gradeBadge(sess.modules.tahsin.grade)}</div>` : ""}
                      ${sess.modules?.tahfidz ? `<div style="font-size:12.5px; margin-top:2px;">🧠 Tahfidz: ${esc(sess.modules.tahfidz.rangeLabel)} ${gradeBadge(sess.modules.tahfidz.grade)}</div>` : ""}
                      ${sess.teacherNote ? `<div style="font-size:12.5px; color:var(--text-secondary); margin-top:5px;"><strong>Catatan:</strong> ${esc(sess.teacherNote)}</div>` : ""}
                      <div data-admin-rec-slot="${esc(sess.id)}" style="margin-top:8px;"></div>
                    </div>`;
                }).join("")
          }
        </div>
      </div>
    </div>
  `;

  container.querySelector("#btn-admin-force-clear")?.addEventListener("click", async () => {
    if (!active || !confirm("Paksa hentikan sesi live aktif ini di server?")) return;
    try {
      await clearActiveSession(active.studentId, active.id);
      updateState((st) => { st.activeSession = null; });
      showToast("Sesi aktif dihentikan oleh Admin.");
    } catch (err) {
      showToast(`Gagal menghentikan sesi: ${err.message}`, "error");
    }
  });

  container.querySelectorAll("[data-admin-load-rec]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sess = sessions.find((x) => x.id === btn.dataset.adminLoadRec);
      if (!sess) return;
      const slot = container.querySelector(`[data-admin-rec-slot="${CSS.escape(sess.id)}"]`);
      if (!slot) return;
      btn.disabled = true;
      btn.textContent = "Memuat…";
      const pins = getStudentAllPins(sess.studentId).filter((p) => p.sessionId === sess.id);
      const player = await mountSessionAudioPlayer(slot, {
        sessionId: sess.id,
        studentId: sess.studentId,
        sessionObj: sess,
        pins,
        fallbackUrl: sess.fullRecitationAudioUrl || null,
      });
      if (player) adminAudioPlayers.push(player);
      btn.disabled = false;
      btn.textContent = "Putar Rekaman";
    });
  });

  container.querySelectorAll("[data-admin-view-proof]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sess = sessions.find((x) => x.id === btn.dataset.adminViewProof);
      if (!sess) return;
      const url = await resolveMediaDataUrl(sess.studentId, sess.proofImageFileId, sess.proofImageUrl);
      if (!url) { showToast("Bukti gambar belum tersedia di Drive.", "error"); return; }
      const stu = getUserById(sess.studentId);
      openImageLightbox(url, `Bukti Sesi ${stu?.name || sess.studentId} — ${formatDateId(sess.startedAt)}`);
    });
  });

  container.querySelectorAll("[data-admin-del-sess]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.adminDelSess;
      if (!confirm("Hapus riwayat sesi ini dari database?")) return;
      try {
        if (isGasConnected()) await deleteSessionFromDrive(id);
        updateState((st) => {
          st.sessions = st.sessions.filter((x) => x.id !== id);
        });
        showToast("Sesi dihapus.");
      } catch (err) {
        showToast(`Gagal menghapus sesi: ${err.message}`, "error");
      }
    });
  });
}

function renderAdminAnnotations(container) {
  const s = getState();
  const students = s.users.filter((u) => u.role === "siswa");
  if (!students.length) {
    container.innerHTML = `<div class="card"><div class="card-body empty-state">Belum ada siswa terdaftar.</div></div>`;
    return;
  }
  if (!adminSelectedStudentId || !students.some((u) => u.id === adminSelectedStudentId)) {
    adminSelectedStudentId = students[0].id;
  }
  const student = students.find((u) => u.id === adminSelectedStudentId);
  const startBook = student.progress?.tahsin?.bookId || s.books[0]?.id || "book_iqro";
  const startPage = student.progress?.tahsin?.page || 1;

  container.innerHTML = `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-body row-between" style="padding:12px 16px; gap:10px; flex-wrap:wrap;">
        <div class="row" style="gap:10px; flex-wrap:wrap;">
          <strong>Pilih Siswa:</strong>
          <select class="select" id="admin-ann-student" style="width:auto; min-width:220px;">
            ${students.map((st) => `<option value="${esc(st.id)}" ${st.id === student.id ? "selected" : ""}>${esc(st.name)} (${esc(st.className || "-")})</option>`).join("")}
          </select>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="admin-ann-refresh">Muat Ulang dari Drive</button>
      </div>
    </div>
    <div id="admin-pin-directory"></div>
    <div id="admin-reader-mount"></div>
  `;

  container.querySelector("#admin-ann-student")?.addEventListener("change", (e) => {
    adminSelectedStudentId = e.target.value;
    renderAdminAnnotations(container);
  });

  const readerApi = mountInteractiveReader(container.querySelector("#admin-reader-mount"), {
    studentId: student.id,
    bookId: startBook,
    page: startPage,
    mode: startBook === "book_quran" ? "tahfidz" : "tahsin",
    editable: true,
    allowBookSwitch: true,
  });

  adminDirHandle = mountPinDirectory(container.querySelector("#admin-pin-directory"), {
    studentId: student.id,
    onlyAvailableBooks: false,
    defaultOpen: true,
    title: `Seluruh Pin & Catatan Guru — ${student.name}`,
    onJumpToPin: ({ pinId, bookId, page }) => {
      if (readerApi?.setContext) {
        readerApi.setContext(bookId, page, bookId === "book_quran" ? "tahfidz" : "tahsin");
        readerApi.selectPin?.(pinId);
        container.querySelector("#admin-reader-mount")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
  });

  container.querySelector("#admin-ann-refresh")?.addEventListener("click", async () => {
    await ensureAllStudentAnnotationsLoaded(student.id, true);
    adminDirHandle?.refresh?.();
    showToast("Anotasi siswa dimuat ulang dari Drive.");
  });

  ensureAllStudentAnnotationsLoaded(student.id).then((updated) => {
    if (updated && container.isConnected) adminDirHandle?.refresh?.();
  });
}

function renderAdminSchedules(container) {
  const s = getState();
  const schedules = s.schedules || [];
  const students = s.users.filter((u) => u.role === "siswa");
  const rutinCount = schedules.filter((x) => x.type === "rutin").length;
  const fleksCount = schedules.filter((x) => x.type === "fleksibel").length;

  const avgRate = students.length
    ? Math.round(
        students.reduce((acc, st) => acc + getStudentPunctualityStats(st.id).rate, 0) / students.length
      )
    : 100;

  const openScheduleModal = (existing = null) => {
    const isEdit = Boolean(existing);
    const selectedDays = new Set(existing?.days || ["Senin", "Rabu", "Jumat"]);
    let typeVal = existing?.type || "rutin";

    openModal({
      title: `${icon("clock")} ${isEdit ? "Edit Jadwal Siswa" : "Tambah Jadwal Rutin / Fleksibel"}`,
      bodyHtml: `
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Siswa</label>
            <select class="select" id="sch-student" ${isEdit ? "disabled" : ""}>
              ${students
                .map(
                  (st) =>
                    `<option value="${esc(st.id)}" ${existing?.studentId === st.id ? "selected" : ""}>${esc(st.name)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Tipe Jadwal</label>
            <select class="select" id="sch-type">
              <option value="rutin" ${typeVal === "rutin" ? "selected" : ""}>Jadwal Rutin (Hari &amp; Jam Tetap)</option>
              <option value="fleksibel" ${typeVal === "fleksibel" ? "selected" : ""}>Jadwal Fleksibel (Kesepakatan Guru &amp; Siswa)</option>
            </select>
          </div>
        </div>

        <div class="form-group" id="sch-days-group" style="display:${typeVal === "rutin" ? "block" : "none"};">
          <label class="form-label">Hari Pertemuan Rutin</label>
          <div class="quick-tags">
            ${DAYS_ID.map(
              (d) => `
              <label style="display:inline-flex; align-items:center; gap:5px; padding:5px 10px; border:1px solid var(--border-strong); border-radius:999px; background:var(--surface-subtle); cursor:pointer; font-size:12px; font-weight:600;">
                <input type="checkbox" data-sch-day="${d}" ${selectedDays.has(d) ? "checked" : ""} style="accent-color:var(--primary);" />
                ${d}
              </label>`
            ).join("")}
          </div>
        </div>

        <div class="form-row" style="grid-template-columns: repeat(3, 1fr);">
          <div class="form-group">
            <label class="form-label">Jam Mulai Standar</label>
            <input type="time" class="input" id="sch-time" value="${esc(existing?.startTime || "08:00")}" />
          </div>
          <div class="form-group">
            <label class="form-label">Durasi (Menit)</label>
            <input type="number" min="10" max="120" class="input" id="sch-dur" value="${existing?.durationMin || 30}" />
          </div>
          <div class="form-group">
            <label class="form-label">Toleransi Telat (Mnt)</label>
            <input type="number" min="0" max="30" class="input" id="sch-tol" value="${existing?.toleranceMin ?? 5}" />
          </div>
        </div>

        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Catatan / Keterangan Jadwal</label>
          <input type="text" class="input" id="sch-note" value="${esc(existing?.note || "")}" placeholder="Contoh: Kelas pagi rutin via Zoom / Fleksibel 3x sepekan" />
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="sch-cancel">Batal</button>
        <button type="button" class="btn btn-primary" id="sch-save">${icon("check")} Simpan Jadwal</button>
      `,
      onMount: (root, close) => {
        const typeEl = root.querySelector("#sch-type");
        const daysGrp = root.querySelector("#sch-days-group");
        typeEl?.addEventListener("change", () => {
          daysGrp.style.display = typeEl.value === "rutin" ? "block" : "none";
        });
        root.querySelector("#sch-cancel")?.addEventListener("click", close);
        root.querySelector("#sch-save")?.addEventListener("click", async () => {
          const studentId = isEdit ? existing.studentId : root.querySelector("#sch-student").value;
          const stu = getUserById(studentId);
          const type = typeEl.value;
          const days =
            type === "rutin"
              ? [...root.querySelectorAll("[data-sch-day]:checked")].map((cb) => cb.dataset.schDay)
              : [];
          const startTime = root.querySelector("#sch-time").value || "08:00";
          const durationMin = Math.max(10, Number(root.querySelector("#sch-dur").value) || 30);
          const toleranceMin = Math.max(0, Number(root.querySelector("#sch-tol").value) || 0);
          const note = root.querySelector("#sch-note").value.trim();

          const payload = {
            id: existing?.id || uid("sch"), studentId,
            teacherId: stu?.teacherId || "", type, days, startTime,
            durationMin, toleranceMin, sessionsPerWeek: days.length || 3, note,
          };
          try {
            await saveScheduleToDrive(payload);
          } catch (error) {
            showToast(`Jadwal gagal disimpan: ${error.message}`, "error");
            return;
          }
          updateState((st) => {
            if (!Array.isArray(st.schedules)) st.schedules = [];
            const idx = st.schedules.findIndex((x) => x.studentId === studentId);
            if (idx >= 0) st.schedules[idx] = payload;
            else st.schedules.push(payload);
          });
          close();
          showToast(`Jadwal untuk ${stu?.name || "siswa"} berhasil disimpan.`);
        });
      },
    });
  };

  container.innerHTML = `
    <div class="grid-kpi">
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Jadwal Rutin</div>
          <div class="kpi-value">${rutinCount}</div>
          <div class="kpi-meta">Hari &amp; jam tetap</div>
        </div>
        <div class="kpi-icon">${icon("clock")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Jadwal Fleksibel</div>
          <div class="kpi-value">${fleksCount}</div>
          <div class="kpi-meta">Sesuai kesepakatan guru</div>
        </div>
        <div class="kpi-icon blue">${icon("sliders")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Rata-Rata Tepat Waktu</div>
          <div class="kpi-value">${avgRate}%</div>
          <div class="kpi-meta">Terkalibrasi otomatis</div>
        </div>
        <div class="kpi-icon gold">${icon("award")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Total Sesi Terkalibrasi</div>
          <div class="kpi-value">${s.sessions.length}</div>
          <div class="kpi-meta">Tercatat waktu hadir aktual</div>
        </div>
        <div class="kpi-icon">${icon("checkCircle")}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("clock")} Jadwal Rutin / Fleksibel &amp; Kalibrasi Ketepatan Waktu</h3>
          <p class="card-subtitle">Dipakai otomatis untuk mengkalibrasi ketepatan waktu hadir siswa saat masuk portal &amp; memulai sesi.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-add-schedule">${icon("plus")} Atur / Tambah Jadwal</button>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Siswa &amp; Guru</th>
              <th>Tipe</th>
              <th>Hari &amp; Jam</th>
              <th>Durasi / Toleransi</th>
              <th>Ketepatan Waktu</th>
              <th style="text-align:right;">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${
              schedules.length === 0
                ? `<tr><td colspan="6" class="empty-state">Belum ada jadwal terdaftar.</td></tr>`
                : schedules
                    .map((sc) => {
                      const stu = getUserById(sc.studentId);
                      const guru = getUserById(sc.teacherId);
                      const pStats = getStudentPunctualityStats(sc.studentId);
                      return `
                        <tr>
                          <td>
                            <div style="font-weight:700;">${esc(stu?.name || "-")}</div>
                            <div style="font-size:12px; color:var(--text-muted);">${esc(guru?.name || "-")}</div>
                          </td>
                          <td>
                            <span class="badge ${sc.type === "rutin" ? "badge-primary" : "badge-lazim"}">
                              ${sc.type === "rutin" ? "Rutin" : "Fleksibel"}
                            </span>
                          </td>
                          <td>
                            <div style="font-weight:700; font-size:13px;">
                              ${sc.type === "rutin" ? esc((sc.days || []).join(", ") || "-") : `Fleksibel (${sc.sessionsPerWeek || 3}x/pekan)`}
                            </div>
                            <div style="font-size:12px; color:var(--text-secondary);">Jam standar: <strong>${esc(sc.startTime)}</strong> ${sc.note ? `• ${esc(sc.note)}` : ""}</div>
                          </td>
                          <td style="font-size:12.5px;">
                            ${sc.durationMin} mnt • Toleransi <strong>${sc.toleranceMin} mnt</strong>
                          </td>
                          <td>
                            <div class="row" style="gap:6px;">
                              <span class="badge ${pStats.rate >= 80 ? "badge-success" : "badge-khafi"}">${pStats.rate}% Tepat Waktu</span>
                              <span style="font-size:11.5px; color:var(--text-muted);">(${pStats.onTime}/${pStats.total} sesi)</span>
                            </div>
                          </td>
                          <td style="text-align:right;">
                            <div class="row" style="justify-content:flex-end; gap:4px;">
                              <button type="button" class="btn btn-secondary btn-sm" data-edit-sch="${esc(sc.id)}">${icon("pen")} Edit</button>
                              <button type="button" class="btn btn-ghost btn-icon" data-del-sch="${esc(sc.id)}" style="color:var(--text-muted);">${icon("trash")}</button>
                            </div>
                          </td>
                        </tr>`;
                    })
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector("#btn-add-schedule")?.addEventListener("click", () => openScheduleModal(null));
  container.querySelectorAll("[data-edit-sch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = schedules.find((x) => x.id === btn.dataset.editSch);
      if (target) openScheduleModal(target);
    });
  });
  container.querySelectorAll("[data-del-sch]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.delSch;
      try {
        await deleteScheduleFromDrive(id);
        updateState((st) => { st.schedules = (st.schedules || []).filter((x) => x.id !== id); });
        showToast("Jadwal dihapus.");
      } catch (error) { showToast(`Jadwal gagal dihapus: ${error.message}`, "error"); }
    });
  });
}

function renderAdminOverview(container) {
  const s = getState();
  const students = s.users.filter((u) => u.role === "siswa");
  const teachers = s.users.filter((u) => u.role === "guru");
  const parents = s.users.filter((u) => u.role === "wali");

  container.innerHTML = `
    <div class="grid-kpi">
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Total Siswa Aktif</div>
          <div class="kpi-value">${students.length}</div>
          <div class="kpi-meta">${parents.length} akun Wali terhubung</div>
        </div>
        <div class="kpi-icon">${icon("users")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Guru Pengampu</div>
          <div class="kpi-value">${teachers.length}</div>
          <div class="kpi-meta">SOP kurikulum seragam</div>
        </div>
        <div class="kpi-icon blue">${icon("award")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Sesi Tercatat</div>
          <div class="kpi-value">${s.sessions.length}</div>
          <div class="kpi-meta">${s.activeSession ? "1 sesi guru berjalan" : "Semua sesi tersimpan"}</div>
        </div>
        <div class="kpi-icon gold">${icon("clock")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Katalog Buku Ajar</div>
          <div class="kpi-value">${s.books.length} PDF</div>
          <div class="kpi-meta">Drive + PDF lokal${isGasConnected() ? " · tersambung GAS" : ""}</div>
        </div>
        <div class="kpi-icon">${icon("bookOpen")}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("barChart")} Rekap Progres Seluruh Siswa</h3>
          <p class="card-subtitle">Pantauan lintas halaqah untuk koordinator kurikulum &amp; admin lembaga.</p>
        </div>
        <div class="row" style="gap:6px;">
          <button type="button" class="btn btn-secondary btn-sm" id="admin-goto-sessions">${icon("play")} Sesi &amp; Rekaman</button>
          <button type="button" class="btn btn-primary btn-sm" id="admin-goto-users">${icon("users")} Kelola Akun</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Siswa</th>
              <th>Guru Pengampu</th>
              <th>Wali</th>
              <th>Progres Tahsin</th>
              <th>Progres Tahfidz</th>
              <th style="text-align:right;">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${students
              .map((st) => {
                const guru = getUserById(st.teacherId);
                const wali = getUserById(st.parentId);
                return `
                  <tr>
                    <td>
                      <div style="font-weight:700;">${esc(st.name)}</div>
                      <div style="font-size:12px; color:var(--text-muted);">${esc(st.className || "-")}</div>
                    </td>
                    <td>${esc(guru?.name || "-")}</td>
                    <td>${esc(wali?.name || "-")}</td>
                    <td>
                      <div style="font-size:12.5px; font-weight:600;">${esc(st.progress?.tahsin?.label || "-")}</div>
                      <div class="row" style="gap:6px; margin-top:4px;">
                        <div class="progress-track" style="width:95px;"><div class="progress-fill" style="width:${st.progress?.tahsin?.percent || 0}%"></div></div>
                        ${gradeBadge(st.progress?.tahsin?.lastGrade)}
                      </div>
                    </td>
                    <td>
                      <div style="font-size:12.5px; font-weight:600;">${esc(st.progress?.tahfidz?.surah || "-")}</div>
                      <div class="row" style="gap:6px; margin-top:4px;">
                        <div class="progress-track" style="width:95px;"><div class="progress-fill gold" style="width:${st.progress?.tahfidz?.percent || 0}%"></div></div>
                        ${gradeBadge(st.progress?.tahfidz?.lastGrade)}
                      </div>
                    </td>
                    <td style="text-align:right;">
                      <div class="row" style="justify-content:flex-end; gap:4px;">
                        <button type="button" class="btn btn-secondary btn-sm" data-overview-pins="${esc(st.id)}">${icon("pin")} PDF/Pin</button>
                        <button type="button" class="btn btn-soft btn-sm" data-overview-perf="${esc(st.id)}">${icon("fileText")} Laporan</button>
                      </div>
                    </td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector("#admin-goto-users")?.addEventListener("click", () => {
    updateState((st) => { st.activeRoute = "users"; }, { broadcast: false });
  });
  container.querySelector("#admin-goto-sessions")?.addEventListener("click", () => {
    updateState((st) => { st.activeRoute = "sessions"; }, { broadcast: false });
  });
  container.querySelectorAll("[data-overview-pins]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminSelectedStudentId = btn.dataset.overviewPins;
      updateState((st) => { st.activeRoute = "annotations"; });
    });
  });
  container.querySelectorAll("[data-overview-perf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      updateState((st) => { st.activeRoute = "performance"; });
    });
  });
}

function renderAdminUsers(container) {
  const users = getState().users;
  const filtered = adminUserFilter === "all" ? users : users.filter((u) => u.role === adminUserFilter);
  const roleLabels = { admin: "Admin", guru: "Guru", siswa: "Siswa", wali: "Wali" };

  const openEditor = (existing = null, resetOnly = false) => {
    const creating = !existing;
    const makeId = existing?.id || uid("u_" + (existing?.role || "siswa"));
    const teachers = users.filter((u) => u.role === "guru");
    const parents = users.filter((u) => u.role === "wali");
    openModal({
      title: resetOnly ? `Atur ulang kata sandi · ${esc(existing.name)}` : (creating ? "Tambah akun" : "Edit akun"),
      bodyHtml: `
        ${resetOnly ? "" : `
          <div class="form-row">
            <div class="form-group"><label class="form-label" for="account-name">Nama</label><input id="account-name" class="input" value="${esc(existing?.name || "")}" required /></div>
            <div class="form-group"><label class="form-label" for="account-email">Email (Gmail dapat masuk via Google)</label><input id="account-email" class="input" type="email" value="${esc(existing?.email || "")}" required /></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="account-role">Peran</label>
            <select id="account-role" class="select">
              ${Object.entries(roleLabels).map(([value, label]) => `<option value="${value}" ${existing?.role === value ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </div>
          <div id="account-title-wrap" class="form-group">
            <label class="form-label" for="account-title">Kelas / Jabatan</label>
            <input id="account-title" class="input" value="${esc(existing?.className || existing?.title || "")}" />
          </div>
          <div id="account-links" class="form-row" style="display:${existing?.role === "siswa" || creating ? "grid" : "none"};">
            <div class="form-group"><label class="form-label" for="account-teacher">Guru</label><select id="account-teacher" class="select"><option value="">Pilih guru</option>${teachers.map((u) => `<option value="${esc(u.id)}" ${existing?.teacherId === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></div>
            <div class="form-group"><label class="form-label" for="account-parent">Wali</label><select id="account-parent" class="select"><option value="">Pilih wali</option>${parents.map((u) => `<option value="${esc(u.id)}" ${existing?.parentId === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></div>
          </div>
        `}
        <div class="form-group">
          <label class="form-label" for="account-password">${resetOnly ? "Kata sandi baru (minimal 12 karakter)" : creating ? "Kata sandi (opsional untuk @gmail.com, atau min. 12 karakter)" : "Kata sandi baru (kosongkan untuk mempertahankan)"}</label>
          <input id="account-password" class="input" type="password" minlength="12" autocomplete="new-password" ${resetOnly ? "required" : ""} />
          <div style="font-size:12px;color:var(--text-muted);margin-top:5px;">Akun berakhiran @gmail.com bisa langsung login memakai tombol "Masuk dengan Google (Gmail)" tanpa kata sandi.</div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="account-cancel">Batal</button><button type="button" class="btn btn-primary" id="account-save">${resetOnly ? "Simpan kata sandi" : "Simpan akun"}</button>`,
      onMount: (root, close) => {
        root.querySelector("#account-cancel")?.addEventListener("click", close);
        const roleSelect = root.querySelector("#account-role");
        roleSelect?.addEventListener("change", () => {
          root.querySelector("#account-links").style.display = roleSelect.value === "siswa" ? "grid" : "none";
          const titleLabel = root.querySelector("label[for=account-title]");
          if (titleLabel) titleLabel.textContent = roleSelect.value === "siswa" ? "Kelas / Halaqah" : "Jabatan / Keterangan";
        });
        root.querySelector("#account-save")?.addEventListener("click", async (event) => {
          const password = root.querySelector("#account-password").value;
          const role = resetOnly ? existing.role : roleSelect.value;
          const emailVal = resetOnly ? existing.email : root.querySelector("#account-email").value.trim();
          const isGmail = /@gmail\.com$/i.test(emailVal);
          if (resetOnly && password.length < 12) { showToast("Kata sandi minimal 12 karakter.", "error"); return; }
          if (creating && !isGmail && password.length < 12) { showToast("Kata sandi minimal 12 karakter (atau gunakan @gmail.com untuk login Google).", "error"); return; }
          if (password && password.length < 12) { showToast("Kata sandi minimal 12 karakter.", "error"); return; }
          const account = resetOnly ? existing : {
            id: makeId,
            name: root.querySelector("#account-name").value.trim(),
            email: emailVal,
            role,
            className: root.querySelector("#account-title").value.trim(),
            teacherId: role === "siswa" ? root.querySelector("#account-teacher").value : "",
            parentId: role === "siswa" ? root.querySelector("#account-parent").value : "",
          };
          if (!account.name || !account.email || (role === "siswa" && (!account.teacherId || !account.parentId))) {
            showToast("Lengkapi data akun dan relasi siswa.", "error"); return;
          }
          const button = event.currentTarget;
          button.disabled = true;
          try {
            const result = await saveUserToDrive(account, password);
            if (!result.ok || !result.user) throw new Error(result.error || "Backend tidak mengonfirmasi perubahan.");
            updateState((state) => {
              const i = state.users.findIndex((u) => u.id === result.user.id);
              if (i < 0) state.users.push(result.user); else state.users[i] = result.user;
              if (state.authUserId === result.user.id) state.currentUserId = result.user.id;
            });
            close();
            showToast(resetOnly ? "Kata sandi diperbarui." : "Akun tersimpan.");
          } catch (error) {
            button.disabled = false;
            showToast(`Perubahan akun gagal: ${error.message}`, "error");
          }
        });
      },
    });
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div><h3 class="card-title">${icon("users")} Manajemen Akun</h3><p class="card-subtitle">Admin dapat mengelola peran, relasi, login Gmail, dan kata sandi seluruh akun.</p></div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-add-account">${icon("plus")} Tambah akun</button>
      </div>
      <div class="card-body" style="padding-bottom:6px; padding-top:0;">
        <div class="tabs">
          ${[["all", "Semua"], ["admin", "Admin"], ["guru", "Guru"], ["siswa", "Siswa"], ["wali", "Wali"]].map(([k, lbl]) =>
            `<button type="button" class="tab-btn ${adminUserFilter === k ? "active" : ""}" data-user-filter="${k}">${lbl} (${k === "all" ? users.length : users.filter((u) => u.role === k).length})</button>`
          ).join("")}
        </div>
      </div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Nama</th><th>Peran</th><th>Email</th><th>Relasi / Keterangan</th><th>Aksi</th></tr></thead><tbody>
        ${filtered.map((user) => {
          let relation = user.title || "-";
          if (user.role === "siswa") relation = `Guru: ${getUserById(user.teacherId)?.name || "-"} · Wali: ${getUserById(user.parentId)?.name || "-"}`;
          else if (user.role === "guru") relation = `Mengampu ${users.filter((u) => u.role === "siswa" && u.teacherId === user.id).length} siswa`;
          const badge = user.role === "admin" ? "badge-neutral" : user.role === "guru" ? "badge-primary" : user.role === "wali" ? "badge-gold" : "badge-lazim";
          return `<tr><td style="font-weight:700;">${esc(user.name)}</td><td><span class="badge ${badge}">${esc(roleLabels[user.role] || user.role)}</span></td><td>${esc(user.email)}</td><td>${esc(relation)}</td><td><div class="row" style="gap:4px;"><button type="button" class="btn btn-secondary btn-sm" data-edit-account="${esc(user.id)}">Edit</button><button type="button" class="btn btn-secondary btn-sm" data-reset-account="${esc(user.id)}">Reset sandi</button><button type="button" class="btn btn-ghost btn-sm" data-delete-account="${esc(user.id)}" style="color:var(--jali);">Hapus</button></div></td></tr>`;
        }).join("")}
      </tbody></table></div>
    </div>
  `;
  container.querySelectorAll("[data-user-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminUserFilter = btn.dataset.userFilter;
      renderAdminUsers(container);
    });
  });
  container.querySelector("#btn-add-account")?.addEventListener("click", () => openEditor());
  container.querySelectorAll("[data-edit-account]").forEach((button) => button.addEventListener("click", () => openEditor(users.find((u) => u.id === button.dataset.editAccount))));
  container.querySelectorAll("[data-reset-account]").forEach((button) => button.addEventListener("click", () => openEditor(users.find((u) => u.id === button.dataset.resetAccount), true)));
  container.querySelectorAll("[data-delete-account]").forEach((button) => button.addEventListener("click", async () => {
    const user = users.find((u) => u.id === button.dataset.deleteAccount);
    if (!user || !window.confirm(`Hapus akun ${user.name}? Riwayat sesi tetap disimpan.`)) return;
    try {
      await deleteUserFromDrive(user.id);
      updateState((state) => { state.users = state.users.filter((u) => u.id !== user.id); });
      showToast("Akun dihapus.");
    } catch (error) { showToast(`Akun gagal dihapus: ${error.message}`, "error"); }
  }));
}

function renderAdminBooks(container) {
  const s = getState();
  container.innerHTML = `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("bookOpen")} Katalog &amp; Akses Buku Siswa</h3>
            <p class="card-subtitle">Tentukan buku yang dapat dibuka siswa dan wali. UMMI tetap tersimpan sebagai opsi, tetapi nonaktif sampai izin lembaga diperoleh.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-sync-drive-books">${icon("cloud")} Sinkronisasi Drive</button>
        </div>
        <div class="card-body" style="padding-top:0;">
          <div class="book-access-source">Katalog mencakup PDF dari Drive dan berkas lokal. Folder Drive: <strong>Quranic E-Learning / Buku ajar</strong> · ID <code>${esc(s.driveConfig.booksFolderId)}</code></div>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr><th>Judul buku</th><th>File</th><th>Materi</th><th>Ukuran</th><th>Akses siswa</th></tr>
            </thead>
            <tbody>
              ${s.books.map((book) => {
                const available = isBookAvailableToStudents(book);
                const isUmmi = /^book_ummi_/i.test(book.id) || /ummi/i.test(`${book.title} ${book.fileName || ""}`);
                return `
                  <tr>
                    <td style="font-weight:700;">${esc(book.title)}</td>
                    <td style="font-size:12px;color:var(--text-secondary);">${esc(book.fileName || book.name || "Buku lokal")}</td>
                    <td><span class="badge ${book.category === "both" ? "badge-primary" : book.category === "tajwid" ? "badge-gold" : "badge-success"}">${book.category === "both" ? "Tahsin & Tahfidz" : book.category === "tajwid" ? "Materi Tajwid" : "Tahsin"}</span></td>
                    <td>${esc(book.size || "—")}</td>
                    <td>
                      <label class="book-access-toggle ${available ? "is-on" : "is-off"}">
                        <input type="checkbox" data-book-access="${esc(book.id)}" ${available ? "checked" : ""} aria-label="Izinkan siswa membuka ${esc(book.title)}">
                        <span>${available ? "Tersedia" : "Tidak ditampilkan"}</span>
                      </label>
                      ${isUmmi ? `<div class="book-access-note">Opsi UMMI · aktifkan setelah izin lembaga disetujui.</div>` : ""}
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-book-access]").forEach((input) => {
    input.addEventListener("change", async () => {
      const bookId = input.dataset.bookAccess;
      const available = input.checked;
      input.disabled = true;
      try {
        const result = await saveStudentBookAccess(bookId, available);
        updateState((state) => {
          state.studentBookAccess ??= {};
          state.studentBookAccess[bookId] = available;
        });
        if (input.isConnected) {
          input.disabled = false;
          const label = input.closest(".book-access-toggle");
          label?.classList.toggle("is-on", available);
          label?.classList.toggle("is-off", !available);
          const status = label?.querySelector("span");
          if (status) status.textContent = available ? "Tersedia" : "Tidak ditampilkan";
        }
        showToast(result?.local
          ? "Perubahan hanya tersimpan pada perangkat ini. Hubungkan Apps Script untuk menerapkannya ke semua siswa."
          : available ? "Buku kini tersedia untuk siswa." : "Buku disembunyikan dari siswa.");
      } catch (error) {
        input.checked = !available;
        input.disabled = false;
        showToast(`Pengaturan akses buku gagal disimpan: ${error.message}`, "error");
      }
    });
  });

  container.querySelector("#btn-sync-drive-books")?.addEventListener("click", async () => {
    try {
      const res = await syncBooksFromDrive();
      showToast(
        res.local
          ? `${res.count} buku dari folder Buku ajar sudah termuat.`
          : "Sinkronisasi katalog Google Drive selesai."
      );
    } catch (err) {
      showToast(`Gagal sinkronisasi: ${err.message}`, "error");
    }
  });
}

function renderAdminCurriculum(container) {
  const s = getState();
  container.innerHTML = `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("clipboard")} SOP Kurikulum &amp; Doa Seragam</h3>
            <p class="card-subtitle">Perubahan disimpan ke Google Sheets &amp; otomatis diterapkan ke layar seluruh Guru.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-save-sop">${icon("check")} Simpan SOP</button>
        </div>
        <div class="card-body">
          <div class="form-group">
            <label class="form-label">Checklist Pembukaan Sesi (pisahkan per baris)</label>
            <textarea class="textarea" id="sop-checklist" rows="3">${esc(s.sop.openingChecklist.join("\n"))}</textarea>
          </div>
          <div class="grid-3">
            <div>
              <h4 style="margin:0 0 10px; font-size:14px;">1. Doa Pembuka</h4>
              <div class="form-group"><label class="form-label">Teks Arab</label><textarea class="textarea arabic" id="sop-open-ar" rows="3" style="font-size:19px;">${esc(s.sop.openingPrayer.arabic)}</textarea></div>
              <div class="form-group"><label class="form-label">Latin</label><input type="text" class="input" id="sop-open-lat" value="${esc(s.sop.openingPrayer.latin)}" /></div>
              <div class="form-group"><label class="form-label">Arti</label><textarea class="textarea" id="sop-open-mean" rows="2">${esc(s.sop.openingPrayer.meaning)}</textarea></div>
            </div>
            <div>
              <h4 style="margin:0 0 10px; font-size:14px;">2. Doa Khotmil Qur'an</h4>
              <div class="form-group"><label class="form-label">Teks Arab</label><textarea class="textarea arabic" id="sop-khotmil-ar" rows="3" style="font-size:19px;">${esc(s.sop.khotmilPrayer.arabic)}</textarea></div>
              <div class="form-group"><label class="form-label">Latin</label><input type="text" class="input" id="sop-khotmil-lat" value="${esc(s.sop.khotmilPrayer.latin)}" /></div>
              <div class="form-group"><label class="form-label">Arti</label><textarea class="textarea" id="sop-khotmil-mean" rows="2">${esc(s.sop.khotmilPrayer.meaning)}</textarea></div>
            </div>
            <div>
              <h4 style="margin:0 0 10px; font-size:14px;">3. Doa Kafaratul Majelis</h4>
              <div class="form-group"><label class="form-label">Teks Arab</label><textarea class="textarea arabic" id="sop-close-ar" rows="3" style="font-size:19px;">${esc(s.sop.closingPrayer.arabic)}</textarea></div>
              <div class="form-group"><label class="form-label">Latin</label><input type="text" class="input" id="sop-close-lat" value="${esc(s.sop.closingPrayer.latin)}" /></div>
              <div class="form-group"><label class="form-label">Arti</label><textarea class="textarea" id="sop-close-mean" rows="2">${esc(s.sop.closingPrayer.meaning)}</textarea></div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("sliders")} Master Template Kesalahan Tajwid &amp; Tahfidz</h3>
            <p class="card-subtitle">Muncul sebagai pilihan cepat saat guru menandai huruf/kata siswa.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-tpl">${icon("plus")} Tambah Template</button>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr><th>Kategori</th><th>Label Template</th><th>Panduan Perbaikan</th><th style="width:60px;"></th></tr>
            </thead>
            <tbody>
              ${s.errorTemplates.map((t) => {
                const cm = categoryMeta(t.category);
                return `
                  <tr>
                    <td><span class="badge ${cm.badgeClass}">${cm.label}</span></td>
                    <td style="font-weight:700;">${esc(t.label)}</td>
                    <td style="font-size:12.5px; color:var(--text-secondary);">${esc(t.tip)}</td>
                    <td><button type="button" class="btn btn-ghost btn-icon" data-del-tpl="${esc(t.id)}" title="Hapus" style="color:var(--text-muted);">${icon("trash")}</button></td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#btn-save-sop")?.addEventListener("click", async () => {
    const lines = container.querySelector("#sop-checklist").value.split("\n").map((l) => l.trim()).filter(Boolean);
    const updatedSop = structuredClone(getState().sop);
    updatedSop.openingChecklist = lines.length ? lines : updatedSop.openingChecklist;
    updatedSop.openingPrayer.arabic = container.querySelector("#sop-open-ar").value.trim();
    updatedSop.openingPrayer.latin = container.querySelector("#sop-open-lat").value.trim();
    updatedSop.openingPrayer.meaning = container.querySelector("#sop-open-mean").value.trim();
    updatedSop.khotmilPrayer.arabic = container.querySelector("#sop-khotmil-ar").value.trim();
    updatedSop.khotmilPrayer.latin = container.querySelector("#sop-khotmil-lat").value.trim();
    updatedSop.khotmilPrayer.meaning = container.querySelector("#sop-khotmil-mean").value.trim();
    updatedSop.closingPrayer.arabic = container.querySelector("#sop-close-ar").value.trim();
    updatedSop.closingPrayer.latin = container.querySelector("#sop-close-lat").value.trim();
    updatedSop.closingPrayer.meaning = container.querySelector("#sop-close-mean").value.trim();

    try {
      await saveSopToDrive(updatedSop);
      updateState((st) => { st.sop = updatedSop; });
      showToast("SOP Kurikulum & Doa berhasil disimpan ke server.");
    } catch (err) {
      updateState((st) => { st.sop = updatedSop; });
      showToast(`SOP tersimpan lokal (sinkron server gagal: ${err.message}).`, "error");
    }
  });

  container.querySelectorAll("[data-del-tpl]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.delTpl;
      try {
        await deleteTemplateFromDrive(id);
      } catch (err) {
        console.warn("deleteTemplate gagal di server:", err?.message || err);
      }
      updateState((st) => {
        st.errorTemplates = st.errorTemplates.filter((t) => t.id !== id);
      });
      showToast("Template kesalahan dihapus.");
    });
  });

  container.querySelector("#btn-add-tpl")?.addEventListener("click", () => {
    openModal({
      title: `${icon("plus")} Tambah Template Kesalahan`,
      bodyHtml: `
        <div class="form-group">
          <label class="form-label">Kategori</label>
          <select class="select" id="tpl-new-cat">
            <option value="jali">🔴 Lahn Jali (Kesalahan Berat)</option>
            <option value="khafi">🟠 Lahn Khafi (Kesalahan Tajwid)</option>
            <option value="lazim">🔵 Kesalahan Lazim / Tahfidz</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Nama / Label Kesalahan</label>
          <input type="text" class="input" id="tpl-new-label" placeholder="Contoh: Mad Aridh Lissukun Tidak Konsisten" />
        </div>
        <div class="form-group">
          <label class="form-label">Panduan Perbaikan Singkat</label>
          <textarea class="textarea" id="tpl-new-tip" placeholder="Tips singkat agar siswa mudah memperbaiki bacaannya..."></textarea>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="tpl-cancel">Batal</button>
        <button type="button" class="btn btn-primary" id="tpl-save">Simpan</button>
      `,
      onMount: (root, close) => {
        root.querySelector("#tpl-cancel")?.addEventListener("click", close);
        root.querySelector("#tpl-save")?.addEventListener("click", async () => {
          const category = root.querySelector("#tpl-new-cat").value;
          const label = root.querySelector("#tpl-new-label").value.trim();
          const tip = root.querySelector("#tpl-new-tip").value.trim();
          if (!label) { showToast("Label template wajib diisi.", "error"); return; }
          const tpl = { id: uid("tpl"), category, label, tip: tip || label };
          await saveTemplateToDrive(tpl);
          updateState((st) => {
            st.errorTemplates.push(tpl);
          });
          close();
          showToast("Template baru ditambahkan.");
        });
      },
    });
  });
}
