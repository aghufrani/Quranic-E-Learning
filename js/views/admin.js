// Admin Dashboard: Institution Overview, Users & Relations, Drive Books, Curriculum SOP & Tajwid Templates
import { icon } from "../icons.js";
import {
  DAYS_ID,
  getState,
  getStudentPunctualityStats,
  getUserById,
  uid,
  updateState,
} from "../store.js";
import { deleteScheduleFromDrive, isGasConnected, saveScheduleToDrive, saveUserToDrive, syncBooksFromDrive } from "../api.js";
import { categoryMeta, esc, gradeBadge, openModal, showToast } from "../ui.js";

export function renderAdminView(container, route) {
  if (route === "schedules") {
    renderAdminSchedules(container);
    return;
  }
  if (route === "users") {
    renderAdminUsers(container);
    return;
  }
  if (route === "books") {
    renderAdminBooks(container);
    return;
  }
  if (route === "curriculum") {
    renderAdminCurriculum(container);
    return;
  }
  renderAdminOverview(container);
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
        root.querySelector("#sch-save")?.addEventListener("click", async (event) => {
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
            showToast(`Jadwal gagal disimpan: ${error.message}`);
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
      } catch (error) { showToast(`Jadwal gagal dihapus: ${error.message}`); }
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
          <div class="kpi-label">Buku Ajar Drive</div>
          <div class="kpi-value">${s.books.length} PDF</div>
          <div class="kpi-meta">${isGasConnected() ? "Tersambung GAS" : "Katalog Drive siap"}</div>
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
        <button type="button" class="btn btn-primary btn-sm" id="admin-goto-users">${icon("users")} Kelola Akun</button>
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
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector("#admin-goto-users")?.addEventListener("click", () => {
    updateState((st) => {
      st.activeRoute = "users";
    }, { broadcast: false });
  });
}

function renderAdminUsers(container) {
  const s = getState();
  const teachers = s.users.filter((u) => u.role === "guru");
  const parents = s.users.filter((u) => u.role === "wali");

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("users")} Manajemen Pengguna &amp; Relasi</h3>
          <p class="card-subtitle">Pemetaan peran Admin, Guru, Siswa, dan Wali (Orang Tua).</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-add-student">${icon("plus")} Tambah Siswa</button>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Peran</th>
              <th>Email</th>
              <th>Relasi / Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${s.users
              .map((u) => {
                let rel = u.title || "-";
                if (u.role === "siswa") {
                  const g = getUserById(u.teacherId);
                  const w = getUserById(u.parentId);
                  rel = `Guru: ${g?.name || "-"} • Wali: ${w?.name || "-"}`;
                } else if (u.role === "guru") {
                  const count = s.users.filter((x) => x.role === "siswa" && x.teacherId === u.id).length;
                  rel = `Mengampu ${count} siswa`;
                }
                const roleBadgeClass =
                  u.role === "admin"
                    ? "badge-neutral"
                    : u.role === "guru"
                      ? "badge-primary"
                      : u.role === "wali"
                        ? "badge-gold"
                        : "badge-lazim";
                return `
                  <tr>
                    <td style="font-weight:700;">${esc(u.name)}</td>
                    <td><span class="badge ${roleBadgeClass}">${u.role.toUpperCase()}</span></td>
                    <td style="color:var(--text-secondary);">${esc(u.email)}</td>
                    <td style="font-size:12.5px;">${esc(rel)}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector("#btn-add-student")?.addEventListener("click", () => {
    openModal({
      title: `${icon("plus")} Tambah Siswa Baru`,
      bodyHtml: `
        <div class="form-group">
          <label class="form-label">Nama Lengkap Siswa</label>
          <input type="text" class="input" id="new-st-name" placeholder="Contoh: Aisyah Nabila" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Email Akun</label>
            <input type="email" class="input" id="new-st-email" placeholder="aisyah.s@quranic.id" />
          </div>
          <div class="form-group">
            <label class="form-label">Halaqah / Kelas</label>
            <input type="text" class="input" id="new-st-class" value="Halaqah Abu Bakar" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Kata Sandi Awal (minimal 12 karakter)</label>
          <input type="password" class="input" id="new-st-password" minlength="12" autocomplete="new-password" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Guru Pengampu</label>
            <select class="select" id="new-st-teacher">
              ${teachers.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Wali / Orang Tua</label>
            <select class="select" id="new-st-parent">
              ${parents.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}
            </select>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="st-cancel">Batal</button>
        <button type="button" class="btn btn-primary" id="st-save">Simpan Siswa</button>
      `,
      onMount: (root, close) => {
        root.querySelector("#st-cancel")?.addEventListener("click", close);
        root.querySelector("#st-save")?.addEventListener("click", async () => {
          const name = root.querySelector("#new-st-name").value.trim();
          const email = root.querySelector("#new-st-email").value.trim();
          const password = root.querySelector("#new-st-password").value;
          const className = root.querySelector("#new-st-class").value.trim() || "Halaqah Baru";
          const teacherId = root.querySelector("#new-st-teacher").value;
          const parentId = root.querySelector("#new-st-parent").value;
          if (!name || !email || password.length < 12 || !teacherId || !parentId) {
            showToast("Lengkapi nama, email, kata sandi minimal 12 karakter, guru, dan wali.");
            return;
          }
          const newId = uid("u_siswa");
          try {
            const result = await saveUserToDrive({ id:newId, role:"siswa", name, email, className, teacherId, parentId }, password);
            if (!result.ok) throw new Error(result.error || "Gagal menyimpan akun.");
          } catch (error) {
            showToast(`Akun gagal ditambahkan: ${error.message}`);
            return;
          }
          updateState((st) => {
            st.users.push({
              id: newId,
              role: "siswa",
              name,
              email,
              className,
              teacherId,
              parentId,
              avatarColor: "blue",
              progress: {
                tahsin: {
                  bookId: "book_ummi_1",
                  page: 1,
                  label: "UMMI Jilid 1 — Hal. 1",
                  percent: 10,
                  lastGrade: "Baru Mulai",
                  nextTarget: "Pengenalan Makhraj Dasar",
                },
                tahfidz: {
                  bookId: "book_quran",
                  page: 1,
                  surah: "Al-Fatihah",
                  juz: "Juz 1",
                  percent: 10,
                  lastGrade: "Baru Mulai",
                  nextTarget: "Hafalan Al-Fatihah & An-Nas",
                },
              },
            });
            const parent = st.users.find((u) => u.id === parentId);
            if (parent) {
              parent.childrenIds = Array.isArray(parent.childrenIds)
                ? [...parent.childrenIds, newId]
                : [newId];
            }
          });
          close();
          showToast(`Siswa "${name}" berhasil ditambahkan.`);
        });
      },
    });
  });
}

function renderAdminBooks(container) {
  const s = getState();
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("bookOpen")} Katalog Buku Ajar (Folder Google Drive)</h3>
          <p class="card-subtitle">
            Sumber: <strong>Quranic E-Learning / Buku ajar</strong> (ID: <code>${esc(s.driveConfig.booksFolderId)}</code>)
          </p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-sync-drive-books">${icon("cloud")} Sinkronisasi Drive</button>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Judul Buku</th>
              <th>Nama File PDF di Drive</th>
              <th>Mode</th>
              <th>Ukuran</th>
              <th>Drive File ID</th>
            </tr>
          </thead>
          <tbody>
            ${s.books
              .map(
                (b) => `
                <tr>
                  <td style="font-weight:700;">${esc(b.title)}</td>
                  <td style="font-size:12.5px; color:var(--text-secondary);">${esc(b.fileName)}</td>
                  <td>
                    <span class="badge ${b.category === "both" ? "badge-primary" : "badge-success"}">
                      ${b.category === "both" ? "Tahsin & Tahfidz" : "Tahsin"}
                    </span>
                  </td>
                  <td>${esc(b.size)}</td>
                  <td><code style="font-size:11.5px;">${esc(b.driveFileId)}</code></td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector("#btn-sync-drive-books")?.addEventListener("click", async () => {
    try {
      const res = await syncBooksFromDrive();
      showToast(
        res.local
          ? `${res.count} buku dari folder Buku ajar sudah termuat.`
          : "Sinkronisasi katalog Google Drive selesai."
      );
    } catch (err) {
      showToast(`Gagal sinkronisasi: ${err.message}`);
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
            <p class="card-subtitle">Perubahan di sini otomatis diterapkan ke layar Stepper seluruh Guru.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-save-sop">${icon("check")} Simpan SOP</button>
        </div>
        <div class="card-body">
          <div class="form-group">
            <label class="form-label">Checklist Pembukaan Sesi (pisahkan per baris)</label>
            <textarea class="textarea" id="sop-checklist" rows="3">${esc(
              s.sop.openingChecklist.join("\n")
            )}</textarea>
          </div>
          <div class="grid-3">
            <div>
              <h4 style="margin:0 0 10px; font-size:14px;">1. Doa Pembuka</h4>
              <div class="form-group">
                <label class="form-label">Teks Arab</label>
                <textarea class="textarea arabic" id="sop-open-ar" rows="3" style="font-size:19px;">${esc(
                  s.sop.openingPrayer.arabic
                )}</textarea>
              </div>
              <div class="form-group">
                <label class="form-label">Latin</label>
                <input type="text" class="input" id="sop-open-lat" value="${esc(s.sop.openingPrayer.latin)}" />
              </div>
              <div class="form-group">
                <label class="form-label">Arti</label>
                <textarea class="textarea" id="sop-open-mean" rows="2">${esc(s.sop.openingPrayer.meaning)}</textarea>
              </div>
            </div>
            <div>
              <h4 style="margin:0 0 10px; font-size:14px;">2. Doa Khotmil Qur'an</h4>
              <div class="form-group">
                <label class="form-label">Teks Arab</label>
                <textarea class="textarea arabic" id="sop-khotmil-ar" rows="3" style="font-size:19px;">${esc(
                  s.sop.khotmilPrayer.arabic
                )}</textarea>
              </div>
              <div class="form-group">
                <label class="form-label">Latin</label>
                <input type="text" class="input" id="sop-khotmil-lat" value="${esc(s.sop.khotmilPrayer.latin)}" />
              </div>
              <div class="form-group">
                <label class="form-label">Arti</label>
                <textarea class="textarea" id="sop-khotmil-mean" rows="2">${esc(s.sop.khotmilPrayer.meaning)}</textarea>
              </div>
            </div>
            <div>
              <h4 style="margin:0 0 10px; font-size:14px;">3. Doa Kafaratul Majelis</h4>
              <div class="form-group">
                <label class="form-label">Teks Arab</label>
                <textarea class="textarea arabic" id="sop-close-ar" rows="3" style="font-size:19px;">${esc(
                  s.sop.closingPrayer.arabic
                )}</textarea>
              </div>
              <div class="form-group">
                <label class="form-label">Latin</label>
                <input type="text" class="input" id="sop-close-lat" value="${esc(s.sop.closingPrayer.latin)}" />
              </div>
              <div class="form-group">
                <label class="form-label">Arti</label>
                <textarea class="textarea" id="sop-close-mean" rows="2">${esc(s.sop.closingPrayer.meaning)}</textarea>
              </div>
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
              <tr>
                <th>Kategori</th>
                <th>Label Template</th>
                <th>Panduan Perbaikan</th>
                <th style="width:60px;"></th>
              </tr>
            </thead>
            <tbody>
              ${s.errorTemplates
                .map((t) => {
                  const cm = categoryMeta(t.category);
                  return `
                    <tr>
                      <td><span class="badge ${cm.badgeClass}">${cm.label}</span></td>
                      <td style="font-weight:700;">${esc(t.label)}</td>
                      <td style="font-size:12.5px; color:var(--text-secondary);">${esc(t.tip)}</td>
                      <td>
                        <button type="button" class="btn btn-ghost btn-icon" data-del-tpl="${esc(t.id)}" title="Hapus" style="color:var(--text-muted);">
                          ${icon("trash")}
                        </button>
                      </td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#btn-save-sop")?.addEventListener("click", () => {
    const lines = container
      .querySelector("#sop-checklist")
      .value.split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    updateState((st) => {
      st.sop.openingChecklist = lines.length ? lines : st.sop.openingChecklist;
      st.sop.openingPrayer.arabic = container.querySelector("#sop-open-ar").value.trim();
      st.sop.openingPrayer.latin = container.querySelector("#sop-open-lat").value.trim();
      st.sop.openingPrayer.meaning = container.querySelector("#sop-open-mean").value.trim();
      st.sop.khotmilPrayer.arabic = container.querySelector("#sop-khotmil-ar").value.trim();
      st.sop.khotmilPrayer.latin = container.querySelector("#sop-khotmil-lat").value.trim();
      st.sop.khotmilPrayer.meaning = container.querySelector("#sop-khotmil-mean").value.trim();
      st.sop.closingPrayer.arabic = container.querySelector("#sop-close-ar").value.trim();
      st.sop.closingPrayer.latin = container.querySelector("#sop-close-lat").value.trim();
      st.sop.closingPrayer.meaning = container.querySelector("#sop-close-mean").value.trim();
    });
    showToast("SOP Kurikulum & Doa berhasil diperbarui untuk semua guru.");
  });

  container.querySelectorAll("[data-del-tpl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.delTpl;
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
        root.querySelector("#tpl-save")?.addEventListener("click", () => {
          const category = root.querySelector("#tpl-new-cat").value;
          const label = root.querySelector("#tpl-new-label").value.trim();
          const tip = root.querySelector("#tpl-new-tip").value.trim();
          if (!label) {
            showToast("Label template wajib diisi.");
            return;
          }
          updateState((st) => {
            st.errorTemplates.push({ id: uid("tpl"), category, label, tip: tip || label });
          });
          close();
          showToast("Template baru ditambahkan.");
        });
      },
    });
  });
}
