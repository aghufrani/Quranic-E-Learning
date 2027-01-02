// Student Portal: Pre-Session Check-in & Schedule Punctuality, Book-Only Live Follow-Teacher Screen,
// Contextual Appreciation, Cross-Device Session Audio, Full Pin/Note Directory & Annotated PDF Review.
import { icon } from "../icons.js";
import {
  calibratePunctuality,
  formatDateId,
  formatTimeId,
  getAnnotatedBooksForStudent,
  getBookById,
  getCurrentUser,
  getBooksAvailableToStudents,
  getPinErrors,
  getState,
  getStudentAllPins,
  getStudentPunctualityStats,
  getStudentSchedule,
  getStudentSessions,
  getUserById,
  isBookAvailableToStudents,
  selectedModulesFor,
  STEP_META,
  updateState,
} from "../store.js";
import { ensureAllStudentAnnotationsLoaded } from "../api.js";
import {
  flushPendingAudioUploads,
  getRecordingStatus,
  mountSessionAudioPlayer,
  playSessionAudioAt,
  resolveMediaDataUrl,
  startSessionRecording,
  stopSessionRecording,
} from "../sessionAudio.js";
import { mountPinDirectory } from "../pinDirectory.js";
import { mountInteractiveReader } from "../reader.js?v=20270102f";
import { categoryMeta, esc, gradeBadge, modeBadge, showToast } from "../ui.js";

let reviewContext = {
  studentId: null,
  bookId: null,
  page: null,
  mode: "tahsin",
  selectedPinId: null,
};

let activeDashboardPlayer = null;
let activeDirHandle = null;
let studentMicBlockedSessionId = null;
let studentMicStartingSessionId = null;

function syncStudentAutoRecording(student) {
  if (!student?.id) return;
  const s = getState();
  const active = s.activeSession && s.activeSession.studentId === student.id ? s.activeSession : null;
  const rec = getRecordingStatus();

  if (active) {
    if (rec.recording && rec.sessionId === active.id && rec.role === "siswa") return;
    if (studentMicBlockedSessionId === active.id || studentMicStartingSessionId === active.id) return;
    if (!navigator.mediaDevices?.getUserMedia) return;
    studentMicStartingSessionId = active.id;
    startSessionRecording({
      sessionId: active.id,
      studentId: student.id,
      role: "siswa",
      sessionStartedAt: active.startedAt || null,
    })
      .then(() => {
        studentMicBlockedSessionId = null;
      })
      .catch(() => {
        studentMicBlockedSessionId = active.id;
      })
      .finally(() => {
        if (studentMicStartingSessionId === active.id) studentMicStartingSessionId = null;
      });
  } else if (rec.recording && rec.role === "siswa") {
    const finishedSessionId = rec.sessionId;
    studentMicBlockedSessionId = null;
    stopSessionRecording()
      .then(() => flushPendingAudioUploads(finishedSessionId, 4000))
      .catch(() => {});
  }
}

import { renderModule, renderPerformance, renderOral } from "./tajwid.js";

const LIVE_MODULE_LABELS = { tahsin: "Tahsin", tahfidz: "Tahfidz", tajwid: "Materi Tajwid" };
function liveModuleSummary(active) {
  return selectedModulesFor(active).map((key) => LIVE_MODULE_LABELS[key]).filter(Boolean).join(" + ") || "Belum dipilih";
}

function requestStudentFullscreen() {
  const request = document.documentElement.requestFullscreen;
  if (!request) {
    showToast("Peramban ini tidak mendukung fullscreen. Layar kelas tetap dikunci ke sesi guru.");
    return;
  }
  try {
    Promise.resolve(request.call(document.documentElement, { navigationUI: "hide" })).catch(() => {
      showToast("Fullscreen diblokir peramban. Ketuk tombol fullscreen sekali lagi untuk mengizinkan.");
    });
  } catch {
    Promise.resolve(request.call(document.documentElement)).catch(() => {
      showToast("Fullscreen diblokir peramban. Ketuk tombol fullscreen sekali lagi untuk mengizinkan.");
    });
  }
}

export function renderStudentView(container, route) {
  activeDashboardPlayer?.destroy?.();
  activeDashboardPlayer = null;
  activeDirHandle?.destroy?.();
  activeDirHandle = null;

  const me = getCurrentUser();
  if (!me) return;
  if (reviewContext.studentId !== me.id) reviewContext = { studentId: me.id };
  syncStudentAutoRecording(me);

  if (route === "tajwid") return renderModule(container, me);
  if (route === "performance") return renderPerformance(container, [me]);
  if (route === "live") {
    renderStudentLiveFollow(container, me);
    return;
  }
  if (route === "review") {
    renderStudentReview(container, me);
    return;
  }
  renderStudentDashboard(container, me);
}

function openPdfAt(bookId, page, mode, selectedPinId = null) {
  if (!isBookAvailableToStudents(bookId)) {
    showToast("Buku ini belum tersedia untuk siswa. Silakan hubungi Admin.");
    return;
  }
  reviewContext = { studentId: getCurrentUser().id, bookId, page, mode, selectedPinId };
  updateState((st) => {
    st.activeRoute = "review";
  });
}

function availableProgressBook(progress, subject) {
  const saved = progress || {};
  if (saved.bookId && isBookAvailableToStudents(saved.bookId)) return saved;
  const books = getBooksAvailableToStudents();
  const fallback = books.find((book) => book.category === subject || book.category === "both");
  return fallback
    ? { ...saved, bookId: fallback.id, page: 1, bookPage: 1, label: `Mulai dari ${fallback.title}`, nextTarget: "Mulai dari halaman awal" }
    : { ...saved, bookId: null, page: 1, bookPage: 1, label: "Belum ada buku yang dibuka", nextTarget: "Admin belum membuka buku ajar" };
}

function renderStudentLiveFollow(container, student) {
  const s = getState();
  const active = s.activeSession && s.activeSession.studentId === student.id ? s.activeSession : null;
  const teacher = getUserById(student.teacherId);
  const checkInIso = s.studentCheckIns?.[student.id];

  if (!active) {
    const sch = getStudentSchedule(student.id);
    container.innerHTML = `
      <div class="card">
        <div class="card-body empty-state" style="padding:44px 24px;">
          <div style="width:54px; height:54px; border-radius:16px; background:var(--primary-soft); color:var(--primary); display:flex; align-items:center; justify-content:center; margin:0 auto 14px;">
            ${icon("radio")}
          </div>
          <h3 style="margin:0 0 6px; color:var(--text);">Menunggu Guru Memulai Sesi</h3>
          <p style="margin:0 auto 16px; max-width:500px; font-size:13.5px;">
            Saat <strong>${esc(teacher?.name || "Guru")}</strong> menekan <em>Mulai Sesi</em>, layar ini akan mengikuti tahap SOP dan tampilan materi yang dibuka guru.
          </p>
          ${
            sch
              ? `<div style="margin-bottom:16px; font-size:12.5px; color:var(--text-secondary);">
                   Jadwal Anda: <strong>${sch.type === "rutin" ? (sch.days || []).join(", ") : "Fleksibel"} • Jam ${esc(sch.startTime)}</strong> (Toleransi ${sch.toleranceMin} mnt)
                 </div>`
              : ""
          }
          <div class="row" style="justify-content:center;">
            ${
              checkInIso
                ? `<span class="badge badge-success" style="padding:7px 14px; font-size:13px;">${icon("checkCircle")} Hadir di Portal pukul ${formatTimeId(checkInIso)} — Siap Belajar</span>`
                : `<button type="button" class="btn btn-primary" id="btn-live-checkin">${icon("check")} Konfirmasi Hadir &amp; Siap Masuk Sesi</button>`
            }
            <button type="button" class="btn btn-secondary" id="btn-live-back-dash">Kembali ke Dashboard</button>
          </div>
        </div>
      </div>
    `;
    container.querySelector("#btn-live-checkin")?.addEventListener("click", () => {
      requestStudentFullscreen();
      const now = new Date().toISOString();
      const cal = calibratePunctuality(student.id, now);
      updateState((st) => {
        if (!st.studentCheckIns) st.studentCheckIns = {};
        st.studentCheckIns[student.id] = now;
      });
      showToast(`Kehadiran tercatat (${cal.label}). Menunggu guru memulai sesi!`);
    });
    container.querySelector("#btn-live-back-dash")?.addEventListener("click", () => {
      updateState((st) => {
        st.activeRoute = "dashboard";
      });
    });
    return;
  }

  // Active session! Show ONLY what the Teacher is displaying right now!
  const rawStep = Number(active.currentStep) || 1;
  const isLegacySession = !Array.isArray(active.selectedModules);
  const stepNum = isLegacySession
    ? rawStep === 6 ? 8
      : rawStep === 5 ? (active.oralStage ? 6 : 7)
        : rawStep === 4 ? (active.modeType === "tahfidz" || active.activeModule === "tahfidz" ? 5 : 4)
          : rawStep
    : rawStep;
  const sop = s.sop;
  const activeMod = stepNum === 5 ? "tahfidz" : "tahsin";
  const modCfg = active.modules[activeMod];
  const liveBookId = active.liveViewBookId || modCfg.bookId;
  const livePage = active.liveViewPage || modCfg.page || 1;
  const liveMode = active.liveViewMode || activeMod;
  const isBookOnly = stepNum === 4 || stepNum === 5;

  container.innerHTML = isBookOnly
    ? `
      <button type="button" class="btn btn-primary btn-sm student-fullscreen-fab" id="btn-enter-student-fullscreen" data-student-fullscreen-button ${document.fullscreenElement ? "hidden" : ""}>Fullscreen</button>
      <div id="student-follow-stage" class="student-follow-book-only"></div>
    `
    : `
      <div class="card" style="margin-bottom:14px; border:1.5px solid #99d5c0; background:linear-gradient(95deg, #ebf9f4 0%, #ffffff 70%);">
        <div class="card-body row-between" style="padding:12px 18px;">
          <div class="row" style="gap:10px;">
            <span class="badge badge-live"><span class="live-dot"></span> SESI BERLANGSUNG</span>
            <div>
              <div style="font-weight:800; font-size:14.5px;">Mengikuti Layar ${esc(teacher?.name || "Guru")}</div>
              <div style="font-size:12px; color:var(--text-secondary);">
                Tahap ${stepNum}/8: <strong>${esc(STEP_META[stepNum - 1]?.label || "")}</strong> • Media: <strong>${esc(active.meetingChannel || "Zoom")}</strong>
              </div>
            </div>
          </div>
          <div class="row" style="gap:8px;">
            <span class="badge badge-primary">Mode Pantau Siswa (Read-Only)</span>
            <button type="button" class="btn btn-primary btn-sm" id="btn-enter-student-fullscreen" data-student-fullscreen-button ${document.fullscreenElement ? "hidden" : ""}>Masuk Fullscreen</button>
          </div>
        </div>
      </div>

      <div id="student-follow-stage"></div>
    `;

  const stage = container.querySelector("#student-follow-stage");

  if (stepNum === 1) {
    stage.innerHTML = `
      <div class="card">
        <div class="card-body" style="text-align:center; padding:34px 24px;">
          <span class="badge badge-primary" style="margin-bottom:10px;">Tahap 1: Salam &amp; Overview Pertemuan Sebelumnya</span>
          <h3 style="margin:0 0 8px;">Assalamu'alaikum, ${esc(student.name)}!</h3>
          <p style="margin:0 auto 14px; max-width:520px; color:var(--text-secondary);">
            Guru menyampaikan salam dan mengulas progres serta catatan pertemuan sebelumnya bersama kamu melalui <strong>${esc(active.meetingChannel || "Zoom")}</strong>.
          </p>
          ${
            active.punctuality
              ? `<span class="badge ${active.punctuality.status === "terlambat" ? "badge-khafi" : "badge-success"}">${esc(active.punctuality.label)}</span>`
              : ""
          }
        </div>
      </div>
    `;
  } else if (stepNum === 2) {
    stage.innerHTML = `
      <div class="card">
        <div class="card-body">
          <div class="doa-card">
            <span class="badge badge-gold">Mari Membaca Doa Pembuka Bersama Guru</span>
            <div class="doa-arabic">${esc(sop.openingPrayer.arabic)}</div>
            <p class="doa-latin">${esc(sop.openingPrayer.latin)}</p>
            <p class="doa-meaning">"${esc(sop.openingPrayer.meaning)}"</p>
          </div>
        </div>
      </div>
    `;
  } else if (stepNum === 3) {
    stage.innerHTML = `
      <div class="card">
        <div class="card-body" style="text-align:center; padding:34px 24px;">
          <span class="badge badge-primary" style="margin-bottom:10px;">Tahap 3: Apersepsi &amp; Mode Belajar</span>
          <h3 style="margin:0 0 8px;">Pengantar dan fokus pembelajaran</h3>
          <div style="margin:0; color:var(--text-secondary);">
            Materi sesi hari ini: <strong>${esc(liveModuleSummary(active))}</strong>.
            ${active.previousApersepsi ? `<div style="margin:12px auto; max-width:620px; text-align:left;"><strong>Apersepsi pertemuan sebelumnya:</strong><br>${esc(active.previousApersepsi)}</div>` : ""}
            ${active.currentApersepsi ? `<div style="margin:12px auto; max-width:620px; text-align:left;"><strong>Pengantar dan fokus pertemuan saat ini:</strong><br>${esc(active.currentApersepsi)}</div>` : ""}
          </div>
        </div>
      </div>
    `;
  } else if (isBookOnly) {
    stage.innerHTML = `<div id="student-follow-reader"></div>`;
    const mount = stage.querySelector("#student-follow-reader");
    mount.reader = mountInteractiveReader(mount, {
      studentId: student.id,
      bookId: liveBookId,
      page: livePage,
      mode: liveMode,
      editable: false,
      followTeacherMode: true,
      allowBookSwitch: false,
    });
  } else if (stepNum === 6) {
    renderOral(stage, active);
  } else if (stepNum === 7) {
    stage.innerHTML = `
      <div class="card">
        <div class="card-body" style="text-align:center; padding:34px 24px;">
          <span class="badge badge-gold" style="margin-bottom:10px;">Tahap 7: Evaluasi &amp; Apresiasi</span>
          <h3 style="margin:0 0 8px;">Alhamdulillah Sesi Menyimak Selesai!</h3>
          <p style="margin:0 auto; max-width:500px; color:var(--text-secondary);">
            Guru sedang mencatat hasil evaluasi &amp; apresiasi untukmu. Sebentar lagi kita akan membaca Doa Khotmil Qur'an bersama.
          </p>
        </div>
      </div>
    `;
  } else {
    stage.innerHTML = `
      <div class="stack">
        <div class="doa-card">
          <span class="badge badge-primary">${esc(sop.khotmilPrayer.title)}</span>
          <div class="doa-arabic">${esc(sop.khotmilPrayer.arabic)}</div>
          <p class="doa-latin">${esc(sop.khotmilPrayer.latin)}</p>
          <p class="doa-meaning">"${esc(sop.khotmilPrayer.meaning)}"</p>
        </div>
        <div class="doa-card" style="padding:20px 24px;">
          <span class="badge badge-gold">${esc(sop.closingPrayer.title)}</span>
          <div class="doa-arabic" style="font-size:26px;">${esc(sop.closingPrayer.arabic)}</div>
          <p class="doa-latin">${esc(sop.closingPrayer.latin)}</p>
          <p class="doa-meaning">"${esc(sop.closingPrayer.meaning)}"</p>
        </div>
      </div>
    `;
  }

  container.querySelector("#btn-enter-student-fullscreen")?.addEventListener("click", requestStudentFullscreen);
}

function renderStudentDashboard(container, student) {
  const s = getState();
  const teacher = getUserById(student.teacherId);
  const sessions = getStudentSessions(student.id);
  const latestSession = sessions[0] || null;
  const pins = getStudentAllPins(student.id).filter((pin) => isBookAvailableToStudents(pin.bookId));
  const annotatedBooks = getAnnotatedBooksForStudent(student.id).filter((book) => isBookAvailableToStudents(book.bookId));
  const availableBooks = getBooksAvailableToStudents();
  const sch = getStudentSchedule(student.id);
  const pStats = getStudentPunctualityStats(student.id);
  const checkInIso = s.studentCheckIns?.[student.id];
  const hasLive = Boolean(s.activeSession && s.activeSession.studentId === student.id);

  const tahsin = availableProgressBook(student.progress?.tahsin, "tahsin");
  const tahfidz = availableProgressBook(student.progress?.tahfidz, "both");

  container.innerHTML = `
    ${
      hasLive
        ? `<div class="card" style="margin-bottom:18px; border:1.5px solid #fca5a5; background:linear-gradient(95deg, #fff5f5 0%, #ffffff 70%);">
             <div class="card-body row-between" style="padding:15px 20px;">
               <div class="row" style="gap:12px;">
                 <span class="badge badge-live"><span class="live-dot"></span> SESI DIMULAI</span>
                 <div>
                   <div style="font-weight:800; font-size:15px;">${esc(teacher?.name || "Guru")} telah memulai sesi pembelajaranmu!</div>
                   <div style="font-size:12.5px; color:var(--text-secondary);">Klik tombol di kanan untuk mengikuti langsung tampilan doa &amp; buku PDF dari layar guru.</div>
                 </div>
               </div>
               <button type="button" class="btn btn-primary" id="btn-enter-live-follow">
                 ${icon("radio")} Masuk &amp; Ikuti Layar Guru
               </button>
             </div>
           </div>`
        : `<div class="card" style="margin-bottom:18px; background:var(--surface-subtle);">
             <div class="card-body row-between" style="padding:13px 18px;">
               <div>
                 <div class="row" style="gap:8px; margin-bottom:4px;">
                   <span class="badge badge-primary">${icon("clock")} Jadwal Belajar Saya</span>
                   <span class="badge ${pStats.rate >= 80 ? "badge-success" : "badge-khafi"}">Ketepatan Waktu: ${pStats.rate}%</span>
                 </div>
                 <div style="font-size:13px; color:var(--text-secondary);">
                   ${
                     sch
                       ? `<strong>${sch.type === "rutin" ? `Rutin: ${(sch.days || []).join(", ")}` : `Fleksibel (${sch.sessionsPerWeek || 3}x/pekan)`} • Jam ${esc(sch.startTime)}</strong> (Toleransi ${sch.toleranceMin} mnt)`
                       : "Jadwal belum diatur oleh Admin."
                   }
                 </div>
               </div>
               <div class="row">
                 ${
                   checkInIso
                     ? `<span class="badge badge-success">${icon("checkCircle")} Siap di Portal (${formatTimeId(checkInIso)})</span>`
                     : `<button type="button" class="btn btn-primary btn-sm" id="btn-student-checkin">${icon("check")} Konfirmasi Hadir di Portal</button>`
                 }
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-open-live-wait">${icon("radio")} Ruang Tunggu Sesi</button>
               </div>
             </div>
           </div>`
    }

    ${
      latestSession && (latestSession.appreciation || latestSession.fullAudioFileId || latestSession.fullRecitationAudioUrl || (latestSession.audioSegments?.length) || latestSession.summaryAudioUrl || latestSession.summaryAudioFileId)
        ? `<div class="appreciation-card" style="margin-bottom:20px; padding:18px 20px;">
             <div class="row-between" style="margin-bottom:8px;">
               <span class="badge badge-success">${icon("sparkles")} Apresiasi Pertemuan Terakhir (${formatDateId(latestSession.startedAt)})</span>
               <span style="font-size:12px; color:var(--text-secondary);">Dari ${esc(teacher?.name || "Guru Pengampu")}</span>
             </div>
             ${latestSession.appreciation ? `<p style="margin:0 0 10px; font-size:14.5px; font-weight:600; color:#12382f; line-height:1.6;">"${esc(latestSession.appreciation)}"</p>` : ""}
             <div id="student-latest-full-audio" style="margin-bottom:8px;"></div>
             <div id="student-latest-sum-audio">
               ${
                 latestSession.summaryAudioUrl
                   ? `<div class="audio-pill">
                        <span style="font-size:12px; font-weight:700; color:var(--primary);">Pesan Suara Guru:</span>
                        <audio controls preload="none" src="${latestSession.summaryAudioUrl}"></audio>
                      </div>`
                   : ""
               }
             </div>
           </div>`
        : ""
    }

    <div class="grid-2" style="margin-bottom:20px;">
      <div class="card" style="border-top:4px solid var(--primary);">
        <div class="card-body">
          <div class="row-between" style="margin-bottom:10px;">
            <span class="badge badge-success">📖 Progres Tahsin</span>
            ${gradeBadge(tahsin.lastGrade)}
          </div>
          <h3 style="margin:0 0 6px; font-size:18px;">${esc(tahsin.label || "Belum mulai")}</h3>
          <div class="row-between" style="font-size:12.5px; color:var(--text-muted); margin-bottom:6px;">
            <span>Capaian Materi</span>
            <strong style="color:var(--primary);">${tahsin.percent || 0}%</strong>
          </div>
          <div class="progress-track" style="margin-bottom:12px;">
            <div class="progress-fill" style="width:${tahsin.percent || 0}%"></div>
          </div>
          <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:14px;">
            <strong>Target berikutnya:</strong> ${esc(tahsin.nextTarget || "-")}
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-review-tahsin" ${tahsin.bookId ? "" : "disabled"}>
            ${icon("bookOpen")} Buka PDF Tahsin &amp; Klik Anotasi
          </button>
        </div>
      </div>

      <div class="card" style="border-top:4px solid var(--gold);">
        <div class="card-body">
          <div class="row-between" style="margin-bottom:10px;">
            <span class="badge badge-gold">🧠 Progres Tahfidz</span>
            ${gradeBadge(tahfidz.lastGrade)}
          </div>
          <h3 style="margin:0 0 6px; font-size:18px;">${esc(tahfidz.surah || "Belum mulai")}</h3>
          <div class="row-between" style="font-size:12.5px; color:var(--text-muted); margin-bottom:6px;">
            <span>${esc(tahfidz.juz || "Juz 30")}</span>
            <strong style="color:var(--gold);">${tahfidz.percent || 0}%</strong>
          </div>
          <div class="progress-track" style="margin-bottom:12px;">
            <div class="progress-fill gold" style="width:${tahfidz.percent || 0}%"></div>
          </div>
          <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:14px;">
            <strong>Target berikutnya:</strong> ${esc(tahfidz.nextTarget || "-")}
          </div>
          <button type="button" class="btn btn-gold btn-sm" id="btn-review-tahfidz" ${tahfidz.bookId ? "" : "disabled"}>
            ${icon("eyeOff")} Buka PDF Mushaf &amp; Uji Hafalan
          </button>
        </div>
      </div>
    </div>

    <div class="card student-book-library" style="margin-bottom:20px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("bookOpen")} Buku yang Tersedia</h3>
          <p class="card-subtitle">Daftar ini mengikuti pengaturan akses dari Admin.</p>
        </div>
        <span class="badge badge-primary">${availableBooks.length} buku</span>
      </div>
      <div class="card-body">
        ${availableBooks.length
          ? `<div class="student-book-grid">${availableBooks.map((book) => `
              <article class="student-book-card">
                <span class="badge ${book.category === "tajwid" ? "badge-gold" : book.category === "both" ? "badge-primary" : "badge-success"}">${book.category === "tajwid" ? "Materi Tajwid" : book.category === "both" ? "Tahsin & Tahfidz" : "Tahsin"}</span>
                <h4>${esc(book.title)}</h4>
                <p>${esc(book.fileName || book.name || "Buku ajar PDF")}</p>
                <button type="button" class="btn btn-secondary btn-sm" data-open-available-book="${esc(book.id)}">${icon("bookOpen")} Buka buku</button>
              </article>`).join("")}</div>`
          : `<div class="empty-state" style="padding:18px;">Admin belum membuka buku ajar untuk siswa.</div>`}
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("fileText")} File PDF Buku Ajar Ber-Anotasi Saya</h3>
          <p class="card-subtitle">Klik file PDF di bawah untuk langsung membuka halaman asli beserta pin koreksi dari guru.</p>
        </div>
      </div>
      <div class="card-body">
        ${
          annotatedBooks.length === 0
            ? `<div class="empty-state" style="padding:18px;">Belum ada anotasi PDF tersimpan.</div>`
            : `<div class="grid-3">
                 ${annotatedBooks
                   .map((ab) => {
                     const bk = getBookById(ab.bookId);
                     const firstPage = ab.pages[0] || 1;
                     return `
                       <div style="border:1px solid var(--border); border-radius:12px; padding:14px; background:var(--surface-subtle); display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
                         <div>
                           <div style="font-weight:700; font-size:14px; margin-bottom:3px;">${esc(bk.title)}</div>
                           <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:8px;">${esc(bk.fileName)}</div>
                           <div class="quick-tags">
                             ${ab.pages
                               .map(
                                 (pg) => `
                                 <button type="button" class="tag-chip" data-open-pdf="${esc(bk.id)}" data-open-page="${pg}">
                                   PDF ${pg}
                                 </button>`
                               )
                               .join("")}
                           </div>
                         </div>
                         <button type="button" class="btn btn-primary btn-sm" data-open-pdf="${esc(bk.id)}" data-open-page="${firstPage}">
                           ${icon("bookOpen")} Buka PDF (${ab.totalPins} pin)
                         </button>
                       </div>`;
                   })
                   .join("")}
               </div>`
        }
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("pin")} Daftar Pin Koreksi Terbaru</h3>
            <p class="card-subtitle">Klik kartu untuk langsung loncat ke halaman PDF tersebut.</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="btn-open-all-pins">Lihat Semua (${pins.length})</button>
        </div>
        <div class="card-body stack" style="gap:10px;">
          ${
            pins.length === 0
              ? `<div class="empty-state" style="padding:20px;">Belum ada catatan koreksi. Pertahankan bacaanmu!</div>`
              : pins
                  .slice(0, 6)
                  .map((p) => {
                    const errs = getPinErrors(p);
                    const bk = getBookById(p.bookId);
                    return `
                      <div class="ann-item" data-open-pdf="${esc(p.bookId)}" data-open-page="${p.page}" data-pin-id="${esc(p.id)}">
                        <div class="row-between" style="margin-bottom:6px; gap:6px; flex-wrap:wrap;">
                          <div class="quick-tags">
                            ${errs
                              .map((e) => {
                                const cm = categoryMeta(e.category);
                                return `<span class="badge ${cm.badgeClass}">${esc(e.templateLabel)}</span>`;
                              })
                              .join("")}
                          </div>
                          <span style="font-size:11.5px; color:var(--text-muted);">${esc(bk.title)} • PDF ${p.page}</span>
                        </div>
                        ${
                          p.snapshotDataUrl
                            ? `<img src="${p.snapshotDataUrl}" alt="Cuplikan ayat/huruf yang dipin" style="max-width:240px; width:100%; border-radius:8px; border:1px solid var(--border); margin:6px 0; display:block;" />`
                            : ""
                        }
                        <div style="font-size:12.5px; color:var(--text-secondary);">${esc(p.note || errs.map((e) => e.tip).filter(Boolean).join(" "))}</div>
                        ${
                          typeof p.audioOffsetMs === "number"
                            ? `<div style="margin-top:6px;">
                                 <button type="button" class="btn btn-primary btn-sm" data-dash-play-pin="${esc(p.id)}" data-dash-sess="${esc(p.sessionId || "")}" data-dash-offset="${p.audioOffsetMs}">
                                   ▶ Dengarkan (${String(Math.floor(p.audioOffsetMs / 60000)).padStart(2, "0")}:${String(Math.floor((p.audioOffsetMs % 60000) / 1000)).padStart(2, "0")})
                                 </button>
                               </div>`
                            : ""
                        }
                        ${
                          p.audioDataUrl
                            ? `<div class="audio-pill" style="margin-top:8px;"><audio controls preload="none" src="${p.audioDataUrl}"></audio></div>`
                            : ""
                        }
                      </div>`;
                  })
                  .join("")
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("clock")} Riwayat Pertemuan Terakhir</h3>
            <p class="card-subtitle">Dibimbing oleh ${esc(teacher?.name || "-")}</p>
          </div>
        </div>
        <div class="card-body stack" style="gap:12px;">
          ${
            sessions.length === 0
              ? `<div class="empty-state" style="padding:20px;">Belum ada riwayat pertemuan.</div>`
              : sessions
                  .slice(0, 5)
                  .map(
                    (sess) => `
                    <div style="padding:12px 14px; border:1px solid var(--border); border-radius:12px; background:var(--surface-subtle);">
                      <div class="row-between" style="margin-bottom:6px;">
                        <strong>${formatDateId(sess.startedAt)}</strong>
                        <div class="row" style="gap:5px;">
                          ${
                            sess.punctuality
                              ? `<span class="badge ${sess.punctuality.status === "terlambat" ? "badge-khafi" : "badge-success"}">${sess.punctuality.status === "terlambat" ? `Telat ${sess.punctuality.lateMinutes}m` : "Tepat Waktu"}</span>`
                              : ""
                          }
                          ${modeBadge(sess.modeType)}
                        </div>
                      </div>
                      ${
                        sess.modules?.tahsin
                          ? `<div style="font-size:12.5px;">📖 Tahsin: ${esc(sess.modules.tahsin.rangeLabel)} ${gradeBadge(sess.modules.tahsin.grade)}</div>`
                          : ""
                      }
                      ${
                        sess.modules?.tahfidz
                          ? `<div style="font-size:12.5px; margin-top:3px;">🧠 Tahfidz: ${esc(sess.modules.tahfidz.rangeLabel)} ${gradeBadge(sess.modules.tahfidz.grade)}</div>`
                          : ""
                      }
                      ${
                        sess.appreciation
                          ? `<p style="margin:8px 0 0; font-size:12.5px; color:#115344; font-weight:600;">✨ "${esc(sess.appreciation)}"</p>`
                          : ""
                      }
                    </div>`
                  )
                  .join("")
          }
        </div>
      </div>
    </div>
  `;

  // Load full audio & summary audio for latest session
  if (latestSession) {
    const fullSlot = container.querySelector("#student-latest-full-audio");
    if (fullSlot && (latestSession.fullRecitationAudioUrl || latestSession.fullAudioFileId || latestSession.audioSegments?.length)) {
      const latestPins = getStudentAllPins(student.id).filter((p) => p.sessionId === latestSession.id);
      mountSessionAudioPlayer(fullSlot, {
        sessionId: latestSession.id,
        studentId: student.id,
        sessionObj: latestSession,
        pins: latestPins,
        fallbackUrl: latestSession.fullRecitationAudioUrl || null,
      }).then((player) => { if (player) activeDashboardPlayer = player; });
    }
    const sumSlot = container.querySelector("#student-latest-sum-audio");
    if (sumSlot && !latestSession.summaryAudioUrl && latestSession.summaryAudioFileId) {
      resolveMediaDataUrl(student.id, latestSession.summaryAudioFileId, null).then((url) => {
        if (url && sumSlot.isConnected) {
          sumSlot.innerHTML = `<div class="audio-pill"><span style="font-size:12px; font-weight:700; color:var(--primary);">Pesan Suara Guru:</span><audio controls preload="none" src="${url}"></audio></div>`;
        }
      });
    }
  }

  // Trigger background fetch of all annotations once so dashboard pin cards populate immediately
  ensureAllStudentAnnotationsLoaded(student.id).then((updated) => {
    if (updated && container.isConnected && getState().activeRoute === "dashboard") {
      const newCount = getStudentAllPins(student.id).filter((pin) => isBookAvailableToStudents(pin.bookId)).length;
      if (newCount !== pins.length) renderStudentDashboard(container, getCurrentUser() || student);
    }
  });

  container.querySelector("#btn-enter-live-follow")?.addEventListener("click", () => {
    requestStudentFullscreen();
    updateState((st) => {
      st.activeRoute = "live";
    });
  });

  container.querySelector("#btn-open-live-wait")?.addEventListener("click", () => {
    updateState((st) => {
      st.activeRoute = "live";
    });
  });

  container.querySelector("#btn-student-checkin")?.addEventListener("click", () => {
    const now = new Date().toISOString();
    const cal = calibratePunctuality(student.id, now);
    updateState((st) => {
      if (!st.studentCheckIns) st.studentCheckIns = {};
      st.studentCheckIns[student.id] = now;
    });
    showToast(`Kehadiran tercatat (${cal.label}).`);
  });

  container.querySelector("#btn-review-tahsin")?.addEventListener("click", () => {
    if (tahsin.bookId) openPdfAt(tahsin.bookId, tahsin.page || 9, "tahsin");
  });

  container.querySelector("#btn-review-tahfidz")?.addEventListener("click", () => {
    if (tahfidz.bookId) openPdfAt(tahfidz.bookId, tahfidz.page || 545, "tahfidz");
  });

  container.querySelector("#btn-open-all-pins")?.addEventListener("click", () => {
    const first = pins[0];
    if (first) openPdfAt(first.bookId, first.page, first.bookId === "book_quran" ? "tahfidz" : "tahsin", first.id);
    else if (tahsin.bookId) openPdfAt(tahsin.bookId, tahsin.page || 1, "tahsin");
  });

  container.querySelectorAll("[data-dash-play-pin]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const sessId = btn.dataset.dashSess;
      const offsetMs = Number(btn.dataset.dashOffset);
      const sessObj = sessions.find((x) => x.id === sessId) || null;
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = "⏳ Memuat…";
      const ok = await playSessionAudioAt(sessId, offsetMs, {
        studentId: student.id,
        sessionObj: sessObj,
        fallbackUrl: sessObj?.fullRecitationAudioUrl || null,
      });
      btn.disabled = false;
      btn.textContent = orig;
      if (!ok) showToast("Rekaman sesi belum tersedia di server/perangkat ini.", "error");
    });
  });

  container.querySelectorAll("[data-open-pdf]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("button, audio")) return;
      const bId = el.dataset.openPdf;
      const pg = Number(el.dataset.openPage || 1);
      openPdfAt(bId, pg, bId === "book_quran" ? "tahfidz" : "tahsin", el.dataset.pinId || null);
    });
  });
  container.querySelectorAll("[data-open-available-book]").forEach((button) => {
    button.addEventListener("click", () => {
      const book = getState().books.find((entry) => entry.id === button.dataset.openAvailableBook);
      if (book) openPdfAt(book.id, 1, book.category === "tajwid" ? "tajwid" : book.category === "both" ? "tahfidz" : "tahsin");
    });
  });
}

function renderStudentReview(container, student) {
  const tahsin = availableProgressBook(student.progress?.tahsin || { page: 1 }, "tahsin");
  const tahfidz = availableProgressBook(student.progress?.tahfidz || { bookId: "book_quran", page: 545 }, "both");

  const requestedBook = reviewContext.bookId || tahsin.bookId;
  const activeBook = isBookAvailableToStudents(requestedBook) ? requestedBook : tahsin.bookId;
  const activePage = reviewContext.page || tahsin.page || 1;
  const activeMode = reviewContext.mode || "tahsin";
  const initialSelectedPinId = reviewContext.selectedPinId || null;

  container.innerHTML = `
    <div class="card review-controls" style="margin-bottom:14px;">
      <div class="card-body row-between" style="padding:12px 16px;">
        <div class="row">
          <div class="tabs">
            <button type="button" class="tab-btn ${activeMode === "tahsin" ? "active" : ""}" id="rev-tab-tahsin">
              Tahsin
            </button>
            <button type="button" class="tab-btn ${activeMode === "tahfidz" ? "active" : ""}" id="rev-tab-tahfidz">
              Mushaf Tahfidz
            </button>
          </div>
          <span style="font-size:12.5px; color:var(--text-secondary);">
            Ketuk pin untuk membaca catatan dan memutar contoh suara guru.
          </span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="rev-back-dash">${icon("chevronLeft")} Dashboard</button>
      </div>
    </div>

    <div id="student-pin-directory"></div>

    ${activeBook ? `<div id="student-reader-mount"></div>` : `<div class="card"><div class="card-body empty-state">Admin belum membuka akses buku untuk siswa.</div></div>`}
  `;

  container.querySelector("#rev-tab-tahsin")?.addEventListener("click", () => {
    openPdfAt(tahsin.bookId, tahsin.page || 9, "tahsin");
  });
  container.querySelector("#rev-tab-tahfidz")?.addEventListener("click", () => {
    openPdfAt(tahfidz.bookId, tahfidz.page || 545, "tahfidz");
  });
  container.querySelector("#rev-back-dash")?.addEventListener("click", () => {
    updateState((st) => {
      st.activeRoute = "dashboard";
    });
  });

  let readerApi = null;
  if (activeBook) {
    readerApi = mountInteractiveReader(container.querySelector("#student-reader-mount"), {
      studentId: student.id,
      bookId: activeBook,
      page: activePage,
      mode: activeMode,
      editable: false,
      allowBookSwitch: true,
      initialSelectedPinId,
      onContextChange: ({ bookId, page }) => {
        reviewContext.bookId = bookId;
        reviewContext.page = page;
      },
    });
  }

  const dirSlot = container.querySelector("#student-pin-directory");
  activeDirHandle = mountPinDirectory(dirSlot, {
    studentId: student.id,
    onlyAvailableBooks: true,
    defaultOpen: true,
    onJumpToPin: ({ pinId, bookId, page }) => {
      if (!isBookAvailableToStudents(bookId)) {
        showToast("Buku ini belum dibuka untuk siswa oleh Admin.");
        return;
      }
      reviewContext = {
        studentId: student.id,
        bookId,
        page,
        mode: bookId === "book_quran" ? "tahfidz" : "tahsin",
        selectedPinId: pinId,
      };
      if (readerApi?.setContext) {
        readerApi.setContext(bookId, page, reviewContext.mode);
        readerApi.selectPin?.(pinId);
        container.querySelector("#student-reader-mount")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        renderStudentReview(container, student);
      }
    },
  });

  ensureAllStudentAnnotationsLoaded(student.id).then((updated) => {
    if (updated && container.isConnected) activeDirHandle?.refresh?.();
  });
}
