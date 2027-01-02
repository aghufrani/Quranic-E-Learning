import { TAJWID_CHAPTERS as visualChapters } from "../tajwidCurriculum.js";
// Teacher Dashboard (All Assigned Students) & Guided 8-Step Session Workspace
// Includes: External meeting channel note, real PDF.js reader, multi-error summary,
// smart progression recommendation, contextual student appreciation, and Doa Khotmil Qur'an.
import { icon } from "../icons.js";
import {
  calibratePunctuality,
  computeSessionRecommendation,
  formatDateId,
  formatDuration,
  formatTimeId,
  generateContextualAppreciation,
  getAnnotationKey,
  getBookById,
  getCurrentUser,
  getPinErrors,
  getPreviousModuleProgress,
  getState,
  getStudentAllPins,
  getStudentPunctualityStats,
  getStudentSchedule,
  getStudentSessions,
  getStudentTajwidProgress,
  getStudentsForTeacher,
  getUserById,
  getBooksAvailableToStudents,
  GRADE_OPTIONS,
  isGradePassing,
  isBookAvailableToStudents,
  STEP_META,
  selectedModulesFor,
  encodeSessionMode,
  summarizePinErrors,
  uid,
  updateState,
  updateStateQuiet,
  updateStateRemote,
} from "../store.js";
import { stageArchive, flushArchives } from "../archives.js";
import {
  ensureAllStudentAnnotationsLoaded,
  fetchActiveSessionRecord,
  isGasConnected,
  saveAnnotationToDrive,
  uploadAudioToDrive,
} from "../api.js";
import {
  attachSystemAudioToRecording,
  detachSystemAudioFromRecording,
  flushPendingAudioUploads,
  formatAudioTime,
  getRecordingStatus,
  getSessionPlayableDataUrl,
  hasPendingAudioUploads,
  mountSessionAudioPlayer,
  onPendingAudioUploadsSettled,
  resolveMediaDataUrl,
  startSessionRecording,
  stopSessionRecording,
  subscribeRecordingStatus,
} from "../sessionAudio.js";
import {
  buildAyahOptionsHtml,
  buildPageOptionsHtml,
  buildSurahLabel,
  buildSurahOptionsHtml,
  getCalibratedQuranPdfPage,
  pageRange,
  getNextQuranPosition,
  getSurahByNum,
} from "../quranData.js";
import {
  buildCalibratedBookPageOptionsHtml,
  buildIqroJilidOptionsHtml,
  formatCalibratedBookRange,
  getBookLocationFromPdfPage,
  getCalibratedBookPdfPage,
  getIqroJilidInfo,
  getNextBookPosition,
  isIqroBook,
  isUmmiBook,
} from "../bookCalibration.js";
import { mountInteractiveReader } from "../reader.js?v=20270102f";
import {
  categoryMeta,
  esc,
  gradeBadge,
  initials,
  modeBadge,
  mountProofUploader,
  mountVoiceRecorder,
  openImageLightbox,
  openModal,
  showToast,
} from "../ui.js";

let sessionTimerInterval = null;
let stepCleanupFn = null;

export function stopLocalTimer() {
  if (sessionTimerInterval) {
    clearInterval(sessionTimerInterval);
    sessionTimerInterval = null;
  }
  if (stepCleanupFn) {
    stepCleanupFn();
    stepCleanupFn = null;
  }
}

import { renderOral, renderPerformance, syncTajwid } from "./tajwid.js";

const MODULE_LABELS = { tahsin:"Tahsin", tahfidz:"Tahfidz", tajwid:"Materi Tajwid" };
function selectedModules(session) {
  return selectedModulesFor(session).filter((key) => MODULE_LABELS[key]);
}
function describeModules(session) {
  return selectedModules(session).map((key) => MODULE_LABELS[key]).join(" + ") || "Belum dipilih";
}
function resolveSessionStep(step, session) {
  const chosen = selectedModules(session);
  if (step === 4 && !chosen.includes("tahsin")) return chosen.includes("tahfidz") ? 5 : chosen.includes("tajwid") ? 6 : 7;
  if (step === 5 && !chosen.includes("tahfidz")) return chosen.includes("tajwid") ? 6 : 7;
  if (step === 6 && !chosen.includes("tajwid")) return 7;
  return Math.min(8, Math.max(1, step));
}
function firstSelectedTeachingStep(session) {
  const chosen = selectedModules(session);
  return chosen.includes("tahsin") ? 4 : chosen.includes("tahfidz") ? 5 : chosen.includes("tajwid") ? 6 : 3;
}
function nextModuleStep(session, current) {
  const chosen = selectedModules(session);
  if (current === 4 && chosen.includes("tahfidz")) return 5;
  if (chosen.includes("tajwid")) return 6;
  return 7;
}
function previousTeachingStep(session) {
  const chosen = selectedModules(session);
  return chosen.includes("tajwid") ? 6 : chosen.includes("tahfidz") ? 5 : chosen.includes("tahsin") ? 4 : 3;
}
function migrateLegacyActiveSession(active) {
  if (!active || Array.isArray(active.selectedModules)) return false;
  const chosen = selectedModulesFor(active);
  const oldStep = Number(active.currentStep) || 1;
  const mappedStep = oldStep === 6 ? 8
    : oldStep === 5 ? (active.oralStage ? 6 : 7)
      : oldStep === 4 ? (active.modeType === "tahfidz" || active.activeModule === "tahfidz" ? 5 : 4)
        : oldStep;
  updateStateRemote((st) => {
    if (st.activeSession?.id !== active.id) return;
    st.activeSession.selectedModules = chosen;
    st.activeSession.modeType = encodeSessionMode(chosen);
    st.activeSession.currentStep = resolveSessionStep(mappedStep, st.activeSession);
    st.activeSession.oralStage = false;
    st.activeSession.showAnnotationsOnStudent ??= true;
  });
  return true;
}

export function renderTeacherView(container, route) {
  stopLocalTimer();
  const me = getCurrentUser();
  if (!me) return;
  if (migrateLegacyActiveSession(getState().activeSession?.teacherId === me.id ? getState().activeSession : null)) return;

  if (route === "performance") return renderPerformance(container, getStudentsForTeacher(me.id));
  if (route === "session") {
    renderGuidedSessionWorkspace(container, me);
    return;
  }
  if (route === "history") {
    renderTeacherHistory(container, me);
    return;
  }
  renderTeacherDashboard(container, me);
}

async function uploadSegmentAndTrack(sessionId, studentId, seg) {
  if (!seg?.dataUrl) return null;
  const res = await uploadAudioToDrive(studentId, `${sessionId}_seg${seg.index}.${seg.ext}`, seg.dataUrl);
  if (res?.ok && res.fileId) {
    updateStateQuiet((st) => {
      if (st.activeSession?.id !== sessionId) return;
      if (!Array.isArray(st.activeSession.audioSegments)) st.activeSession.audioSegments = [];
      const entry = {
        index: seg.index,
        fileId: res.fileId,
        startOffsetMs: seg.startOffsetMs || 0,
        durationMs: seg.durationMs || 0,
        mimeType: seg.mimeType || "audio/webm",
        ext: seg.ext || "webm",
        sizeKb: seg.sizeKb || 0,
      };
      const i = st.activeSession.audioSegments.findIndex((x) => x.index === seg.index);
      if (i >= 0) st.activeSession.audioSegments[i] = entry;
      else st.activeSession.audioSegments.push(entry);
    });
  }
  return res;
}

let startingSessionLock = false;

async function startSessionForStudent(teacher, student) {
  if (startingSessionLock) return;
  startingSessionLock = true;
  try {
    const st = getState();
    const localOwnActive = st.activeSession?.teacherId === teacher.id ? st.activeSession : null;
    if (localOwnActive) {
      if (localOwnActive.studentId === student.id) {
        updateState((s) => { s.activeRoute = "session"; });
        showToast(`Melanjutkan sesi aktif bersama ${student.name}.`);
        return;
      }
      showToast("Selesaikan atau hentikan sesi aktif terlebih dahulu sebelum memulai sesi baru.");
      updateState((s) => { s.activeRoute = "session"; });
      return;
    }

    if (isGasConnected() && st.authToken) {
      try {
        const record = await Promise.race([
          fetchActiveSessionRecord(st.authToken),
          new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
        ]);
        const remote = record?.session;
        if (remote && remote.id) {
          if (String(remote.teacherId) === String(teacher.id)) {
            updateState((s) => {
              s.activeSession = remote;
              s.activeRoute = "session";
            });
            showToast(
              remote.studentId === student.id
                ? "Melanjutkan sesi aktif di server."
                : "Anda masih memiliki sesi aktif di server bersama siswa lain. Selesaikan atau hentikan terlebih dahulu."
            );
            return;
          }
          if (String(remote.studentId) === String(student.id)) {
            showToast("Siswa ini sedang dalam sesi live bersama guru lain.", "error");
            return;
          }
        }
      } catch {
        // Proceed locally if server check times out / network unavailable
      }
    }

    if (getState().activeSession && getState().activeSession.studentId !== student.id) {
      showToast("Selesaikan atau hentikan sesi aktif terlebih dahulu sebelum memulai sesi baru.");
      updateState((s) => { s.activeRoute = "session"; });
      return;
    }

  const studentBooks = getBooksAvailableToStudents();
  const tahsinBooks = studentBooks.filter((book) => book.category === "tahsin" || book.category === "both");
  const quranAvailable = studentBooks.some((book) => book.id === "book_quran");
  const tajwidModuleAvailable = visualChapters.length > 0;
  if (!tahsinBooks.length && !quranAvailable && !tajwidModuleAvailable) {
    showToast("Admin belum membuka buku ajar untuk siswa ini.");
    return;
  }

  const previousTahsin = getPreviousModuleProgress(student.id, "tahsin");
  const previousTahfidz = getPreviousModuleProgress(student.id, "tahfidz");
  const prevTahsin = previousTahsin && isBookAvailableToStudents(previousTahsin.bookId) ? previousTahsin : null;
  const prevTahfidz = previousTahfidz && isBookAvailableToStudents(previousTahfidz.bookId) ? previousTahfidz : null;
  const savedTahsin = student.progress?.tahsin;
  const savedTahsinBookAvailable = savedTahsin?.bookId && isBookAvailableToStudents(savedTahsin.bookId);
  const tahsinBook = prevTahsin?.bookId || (savedTahsinBookAvailable ? savedTahsin.bookId : tahsinBooks[0]?.id || "book_quran");
  const tahsinJilid = prevTahsin?.jilid || (savedTahsinBookAvailable ? savedTahsin?.jilid : 1) || 1;
  const defaultTahsinBookPage = isIqroBook(tahsinBook) ? getIqroJilidInfo(tahsinJilid).firstBookPage : 1;
  const tahsinBookPage = prevTahsin?.suggestedBookPage || (savedTahsinBookAvailable ? savedTahsin?.bookPage : 0) || defaultTahsinBookPage;
  const tahsinPage = prevTahsin
    ? prevTahsin.suggestedPage
    : isIqroBook(tahsinBook) || isUmmiBook(tahsinBook)
      ? getCalibratedBookPdfPage(tahsinBook, tahsinBookPage, tahsinJilid)
      : savedTahsinBookAvailable && savedTahsin?.bookId === tahsinBook ? savedTahsin?.page || 1 : 1;
  const tahsinSurah = prevTahsin?.suggestedSurahNum || prevTahsin?.module?.surahNum || 1;
  const tahsinAyahStart = prevTahsin?.suggestedAyahStart || prevTahsin?.module?.ayahStart || 1;
  const tahsinAyahEnd = prevTahsin?.suggestedAyahEnd || prevTahsin?.module?.ayahEnd || getSurahByNum(tahsinSurah).ayahCount;
  const tahsinLabel =
    tahsinBook === "book_quran"
      ? buildSurahLabel(tahsinSurah, tahsinAyahStart, tahsinAyahEnd)
      : formatCalibratedBookRange({
          bookId: tahsinBook,
          bookTitle: getBookById(tahsinBook).title,
          jilid: tahsinJilid,
          startBookPage: tahsinBookPage,
          endBookPage: tahsinBookPage,
        });

  const tahfidzBook = prevTahfidz?.bookId || (quranAvailable ? "book_quran" : "");
  const tahfidzSurah = prevTahfidz?.suggestedSurahNum || prevTahfidz?.module?.surahNum || 78;
  const tahfidzSurahInfo = getSurahByNum(tahfidzSurah);
  const tahfidzAyahStart = prevTahfidz?.suggestedAyahStart || 1;
  const tahfidzAyahEnd = prevTahfidz?.suggestedAyahEnd || Math.min(tahfidzSurahInfo.ayahCount, tahfidzAyahStart + 9);
  const tahfidzPage = prevTahfidz
    ? prevTahfidz.suggestedPage
    : getCalibratedQuranPdfPage(tahfidzSurah, tahfidzAyahStart);
  const tahfidzLabel = buildSurahLabel(tahfidzSurah, tahfidzAyahStart, tahfidzAyahEnd);
  const selectedModules = [
    ...(tahsinBooks.length || quranAvailable ? ["tahsin"] : []),
    ...(quranAvailable ? ["tahfidz"] : []),
  ];
  if (!selectedModules.length && tajwidModuleAvailable) selectedModules.push("tajwid");

  const nowIso = new Date().toISOString();
  const previousSession = getStudentSessions(student.id)[0] || null;
  const checkInIso = st.studentCheckIns?.[student.id] || nowIso;
  const punctuality = calibratePunctuality(student.id, checkInIso);

  const newSessionId = uid("sess");
  updateState((s) => {
    s.activeSession = {
      id: newSessionId,
      studentId: student.id,
      teacherId: teacher.id,
      startedAt: nowIso,
      currentStep: 1,
      attendance: punctuality.attendance || "Hadir",
      punctuality,
      agreedTime: getStudentSchedule(student.id)?.startTime || "08:00",
      meetingChannel: "Zoom",
      checkedOpening: [],
      reflectionDone: false,
      reflectionNote: "",
      openingPrayerDone: false,
      modeType: "both",
      selectedModules,
      previousApersepsi: previousSession?.nextTarget || "",
      currentApersepsi: "",
      showAnnotationsOnStudent: true,
      activeModule: selectedModules.includes("tahsin") ? "tahsin" : selectedModules[0],
      liveViewBookId: tahsinBook,
      liveViewPage: tahsinPage,
      liveViewMode: "tahsin",
      hidePins: false,
      modules: {
        tahsin: {
          bookId: tahsinBook,
          jilid: tahsinJilid,
          bookPage: tahsinBookPage,
          endBookPage: tahsinBookPage,
          page: tahsinPage,
          endPage: tahsinPage,
          surahNum: tahsinSurah,
          endSurahNum: tahsinSurah,
          ayahStart: tahsinAyahStart,
          ayahEnd: tahsinAyahEnd,
          rangeLabel: tahsinLabel,
          grade: "Jayyid Jiddan",
          passed: true,
          autoAction: prevTahsin ? (prevTahsin.passed ? "advance" : "repeat") : "start",
        },
        tahfidz: {
          bookId: tahfidzBook,
          page: tahfidzPage,
          endPage: getCalibratedQuranPdfPage(tahfidzSurah, tahfidzAyahEnd),
          surahNum: tahfidzSurah,
          endSurahNum: tahfidzSurah,
          ayahStart: tahfidzAyahStart,
          ayahEnd: tahfidzAyahEnd,
          rangeLabel: tahfidzLabel,
          grade: "Jayyid",
          passed: true,
          autoAction: prevTahfidz ? (prevTahfidz.passed ? "advance" : "repeat") : "start",
        },
      },
      appreciation: "",
      appreciationEdited: false,
      teacherNote: "",
      nextTarget: "",
      fullRecitationAudioUrl: null,
      audioSegments: [],
      summaryAudioUrl: null,
      proofImageUrl: null,
    };
    s.activeRoute = "session";
  });

  startSessionRecording({
    sessionId: newSessionId,
    studentId: student.id,
    onSegmentSaved: (seg) => uploadSegmentAndTrack(newSessionId, student.id, seg),
  })
    .then(() => {
      showToast(`Sesi bersama ${student.name} dimulai & rekaman otomatis berjalan.`);
    })
    .catch(() => {
      showToast(`Sesi bersama ${student.name} dimulai (izinkan mikrofon untuk rekaman otomatis).`);
    });
  } finally {
    startingSessionLock = false;
  }
}

function renderTeacherDashboard(container, teacher) {
  const s = getState();
  const students = getStudentsForTeacher(teacher.id);
  const mySessions = s.sessions.filter((x) => x.teacherId === teacher.id);
  const active = s.activeSession && s.activeSession.teacherId === teacher.id ? s.activeSession : null;
  const activeStudent = active ? getUserById(active.studentId) : null;

  container.innerHTML = `
    ${
      active && activeStudent
        ? `<div class="card" style="margin-bottom:18px; border-color:#b7dfd1; background:linear-gradient(90deg, #edf7f4, #ffffff);">
             <div class="card-body row-between" style="padding:14px 20px;">
               <div class="row">
                 <span class="badge badge-success">● SESI BERJALAN</span>
                 <div>
                   <div style="font-weight:800; font-size:14.5px;">Sedang membimbing ${esc(activeStudent.name)} (${esc(active.meetingChannel || "Zoom")})</div>
                   <div style="font-size:12.5px; color:var(--text-secondary);">
                     Tahap ${active.currentStep}/8: ${esc(STEP_META[active.currentStep - 1]?.label || "")} • Hasil akan diterbitkan ke Siswa &amp; Wali saat Stop Sesi
                   </div>
                 </div>
               </div>
               <div class="row" style="gap:8px;">
                 <button type="button" class="btn btn-ghost btn-sm" id="btn-dash-cancel-active" style="color:var(--jali);">
                   ${icon("stop")} Hentikan Sesi
                 </button>
                 <button type="button" class="btn btn-primary btn-sm" id="btn-resume-active">
                   ${icon("play")} Lanjutkan Sesi
                 </button>
               </div>
             </div>
           </div>`
        : ""
    }

    <div class="grid-kpi">
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Siswa Ampuan</div>
          <div class="kpi-value">${students.length}</div>
          <div class="kpi-meta">Seluruh halaqah aktif</div>
        </div>
        <div class="kpi-icon">${icon("users")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Sesi Selesai</div>
          <div class="kpi-value">${mySessions.length}</div>
          <div class="kpi-meta">SOP + Doa Khotmil lengkap</div>
        </div>
        <div class="kpi-icon gold">${icon("checkCircle")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Status Ruang Guru</div>
          <div class="kpi-value" style="font-size:19px;">${active ? "Sedang Sesi" : "Siap Mulai"}</div>
          <div class="kpi-meta">${active ? esc(activeStudent?.name || "") : "Pilih siswa di bawah"}</div>
        </div>
        <div class="kpi-icon blue">${icon("clock")}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Buku PDF Sumber</div>
          <div class="kpi-value">${s.books.length} PDF</div>
          <div class="kpi-meta">Buku mengikuti akses Admin</div>
        </div>
        <div class="kpi-icon">${icon("bookOpen")}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("users")} Perkembangan siswa</h3>
          <p class="card-subtitle">Pilih siswa untuk memulai sesi atau meninjau catatan terakhir.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Siswa</th>
              <th>Progres Tahsin</th>
              <th>Progres Tahfidz</th>
              <th>Total Kesalahan Tersimpan</th>
              <th style="text-align:right;">Aksi Pembelajaran</th>
            </tr>
          </thead>
          <tbody>
            ${
              students.length === 0
                ? `<tr><td colspan="5" class="empty-state">Belum ada siswa yang diampu.</td></tr>`
                : students
                    .map((st) => {
                      const errSum = summarizePinErrors(getStudentAllPins(st.id));
                      const isActiveStudent = active && active.studentId === st.id;
                      return `
                        <tr>
                          <td>
                            <div class="row" style="gap:10px; flex-wrap:nowrap;">
                              <div class="avatar blue" style="width:34px; height:34px; font-size:12px;">${initials(st.name)}</div>
                              <div>
                                <div style="font-weight:700;">
                                  ${esc(st.name)}
                                  ${isActiveStudent ? `<span class="badge badge-success" style="margin-left:6px;">● Sesi Aktif</span>` : ""}
                                </div>
                                <div style="font-size:12px; color:var(--text-muted);">${esc(st.className || "-")}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div style="font-size:12.5px; font-weight:600;">${esc(st.progress?.tahsin?.label || "-")}</div>
                            <div class="row" style="gap:7px; margin-top:4px;">
                              <div class="progress-track" style="width:92px;"><div class="progress-fill" style="width:${st.progress?.tahsin?.percent || 0}%"></div></div>
                              ${gradeBadge(st.progress?.tahsin?.lastGrade)}
                            </div>
                          </td>
                          <td>
                            <div style="font-size:12.5px; font-weight:600;">${esc(st.progress?.tahfidz?.surah || "-")}</div>
                            <div class="row" style="gap:7px; margin-top:4px;">
                              <div class="progress-track" style="width:92px;"><div class="progress-fill gold" style="width:${st.progress?.tahfidz?.percent || 0}%"></div></div>
                              ${gradeBadge(st.progress?.tahfidz?.lastGrade)}
                            </div>
                          </td>
                          <td>
                            <div class="row" style="gap:5px;">
                              <span class="badge badge-jali">${errSum.jali} Jali</span>
                              <span class="badge badge-khafi">${errSum.khafi} Khafi</span>
                              <span class="badge badge-lazim">${errSum.lazim} Lazim</span>
                            </div>
                          </td>
                          <td style="text-align:right;">
                            <div class="row" style="justify-content:flex-end; gap:6px;">
                              ${
                                (() => {
                                  const latestStuSess = getStudentSessions(st.id)[0];
                                  return latestStuSess
                                    ? `<button type="button" class="btn btn-secondary btn-sm" data-dash-post-edit="${esc(latestStuSess.id)}" title="Lengkapi detail komentar / rekaman sesi terakhir">
                                         ${icon("pen")} Detail Terakhir
                                       </button>`
                                    : "";
                                })()
                              }
                              <button type="button" class="btn ${isActiveStudent ? "btn-gold" : "btn-primary"} btn-sm" data-start-session="${esc(st.id)}">
                                ${icon("play")} ${isActiveStudent ? "Lanjutkan Sesi" : "Mulai Sesi"}
                              </button>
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

  container.querySelector("#btn-resume-active")?.addEventListener("click", () => {
    updateState((st) => {
      st.activeRoute = "session";
    });
  });

  container.querySelectorAll("[data-start-session]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const st = getUserById(btn.dataset.startSession);
      if (st) startSessionForStudent(teacher, st);
    });
  });

  container.querySelectorAll("[data-dash-post-edit]").forEach((btn) => {
    btn.addEventListener("click", () => openPostSessionDetailModal(btn.dataset.dashPostEdit));
  });
}

function renderGuidedSessionWorkspace(container, teacher) {
  const s = getState();
  const active = s.activeSession;

  if (!active) {
    const students = getStudentsForTeacher(teacher.id);
    container.innerHTML = `
      <div class="card">
        <div class="card-body empty-state">
          <div style="width:52px; height:52px; border-radius:14px; background:var(--primary-soft); color:var(--primary); display:flex; align-items:center; justify-content:center; margin:0 auto 14px;">
            ${icon("play")}
          </div>
          <h3 style="margin:0 0 6px; color:var(--text);">Belum Ada Sesi Pembelajaran yang Aktif</h3>
          <p style="margin:0 auto 18px; max-width:480px; font-size:13.5px;">
            Pilih siswa ampuan di bawah untuk memulai alur sesi terstandar (Pembukaan → Doa Pembuka → Pilih Mode → Materi PDF → Tajwid → Evaluasi &amp; Saran → Doa Khotmil &amp; Stop).
          </p>
          <div class="row" style="justify-content:center;">
            ${students
              .map(
                (st) =>
                  `<button type="button" class="btn btn-primary btn-sm" data-quick-start="${esc(st.id)}">
                     ${icon("play")} Mulai Sesi: ${esc(st.name)}
                   </button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    `;
    container.querySelectorAll("[data-quick-start]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const st = getUserById(btn.dataset.quickStart);
        if (st) startSessionForStudent(teacher, st);
      });
    });
    return;
  }

  const student = getUserById(active.studentId);
  const elapsedSec = Math.floor((Date.now() - new Date(active.startedAt).getTime()) / 1000);

  const setStep = (stepNum, oral = true) => {
    updateState((st) => {
      if (!st.activeSession) return;
      st.activeSession.currentStep = resolveSessionStep(stepNum, st.activeSession);
      st.activeSession.oralStage = false;
    });
  };

  container.innerHTML = `
    <!-- Active Session Control Strip -->
    <div class="card session-banner" style="margin-bottom:14px; border-color:#c6e2d8; background:linear-gradient(90deg, #f1faf7, #ffffff);">
      <div class="card-body row-between" style="padding:13px 18px;">
        <div class="row" style="gap:12px;">
          <span class="badge badge-success" style="font-weight:700;">● SESI BERJALAN</span>
          <div>
            <div style="font-weight:800; font-size:15px;">Sesi: ${esc(student?.name || "-")}</div>
            <div style="font-size:12px; color:var(--text-secondary);">
              ${esc(student?.className || "")} • Media: <strong>${esc(active.meetingChannel || "Zoom")}</strong> • Mode: <strong>${
    describeModules(active)
  }</strong>
            </div>
          </div>
        </div>

        <div class="row">
          <span class="badge badge-neutral" style="font-size:13px; padding:6px 12px;">
            ${icon("clock")} <span id="session-clock-text">${formatDuration(elapsedSec)}</span>
          </span>
          ${
            active.currentStep < 8
              ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-jump-stop">${icon("stop")} Ke Penutupan</button>`
              : ""
          }
          <button type="button" class="btn btn-ghost btn-sm" id="btn-cancel-session" style="color:var(--jali);">Batalkan</button>
        </div>
      </div>
    </div>

    <!-- SOP 8 tahap -->
    <div class="stepper">
      ${STEP_META.map((step) => {
        const isDone = active.currentStep > step.num;
        const isActive = active.currentStep === step.num;
        const isOptionalModule = [4, 5, 6].includes(step.num);
        const isModuleSelected = step.num === 4 ? selectedModules(active).includes("tahsin")
          : step.num === 5 ? selectedModules(active).includes("tahfidz")
            : step.num === 6 ? selectedModules(active).includes("tajwid") : true;
        return `
          <button type="button" class="step-pill ${isActive ? "active" : ""} ${isDone ? "done" : ""}" aria-label="Tahap ${step.num} · ${esc(step.label)}" data-step="${step.num}" ${isOptionalModule && !isModuleSelected ? "disabled title=\"Mode ini tidak dipilih\"" : ""}>
            <span class="step-num">${isDone ? "✓" : step.num}</span>
            <span class="step-label">${esc(step.label)}</span>
          </button>`;
      }).join("")}
    </div>

    <div id="session-step-body"></div>
  `;

  sessionTimerInterval = setInterval(() => {
    const el = container.querySelector("#session-clock-text");
    if (!el || !getState().activeSession) return;
    const sec = Math.floor((Date.now() - new Date(getState().activeSession.startedAt).getTime()) / 1000);
    el.textContent = formatDuration(sec);
  }, 1000);

  container.querySelectorAll("[data-step]").forEach((btn) => {
    btn.addEventListener("click", () => setStep(Number(btn.dataset.step)));
  });

  container.querySelector("#btn-jump-stop")?.addEventListener("click", () => setStep(8));

  container.querySelector("#btn-cancel-session")?.addEventListener("click", () => {
    if (!confirm("Batalkan sesi ini? Draf evaluasi dan penilaian lisan tidak akan diterbitkan.")) return;
    window.__endLiveSessionSync?.(active.studentId, active.id);
    stopSessionRecording().catch(() => {});
    updateState((st) => {
      st.activeSession = null;
      st.activeRoute = "dashboard";
    });
    showToast("Sesi dibatalkan.");
  });

  const body = container.querySelector("#session-step-body");
  if (active.currentStep === 1) renderStep1Opening(body, active, setStep);
  else if (active.currentStep === 2) renderStep2OpeningPrayer(body, active, setStep);
  else if (active.currentStep === 3) renderStep3ModeSetup(body, active, setStep);
  else if (active.currentStep === 4 || active.currentStep === 5) renderStep4Learning(body, active, setStep);
  else if (active.currentStep === 6) renderOral(body, active, (step) => {
    const chosen = selectedModules(active);
    if (step === 4) setStep(chosen.includes("tahfidz") ? 5 : chosen.includes("tahsin") ? 4 : 3);
    else setStep(step === 5 ? 7 : step);
  });
  else if (active.currentStep === 7) renderStep5Evaluation(body, active, setStep);
  else renderStep6Closing(body, active, setStep);
}

function renderStep1Opening(container, active, setStep) {
  const s = getState();
  const checklist = s.sop.openingChecklist;
  const checked = new Set(active.checkedOpening || []);
  const channels = ["WhatsApp Video", "Zoom", "Google Meet", "Tatap Muka"];

  const prevSessions = getStudentSessions(active.studentId);
  const latestPrev = prevSessions[0] || null;
  const prevTahsin = getPreviousModuleProgress(active.studentId, "tahsin");
  const prevTahfidz = getPreviousModuleProgress(active.studentId, "tahfidz");
  const prevPins = latestPrev
    ? getStudentAllPins(active.studentId).filter((p) => p.sessionId === latestPrev.id)
    : [];
  const prevErrSum = summarizePinErrors(prevPins);
  const sch = getStudentSchedule(active.studentId);
  const checkInIso = s.studentCheckIns?.[active.studentId];
  const pStats = getStudentPunctualityStats(active.studentId);
  const punct = active.punctuality || calibratePunctuality(active.studentId, checkInIso || active.startedAt);

  container.innerHTML = `
    <div class="stack">
      <!-- Previous Session Reflection Panel -->
      <div class="card" style="border:1.5px solid #c6e2d8; background:linear-gradient(180deg, #f4fbf8 0%, #ffffff 100%);">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("sparkles")} Refleksi Progres Sesi Sebelumnya (Wajib Tinjau Sebelum Lanjut)</h3>
            <p class="card-subtitle">
              ${
                latestPrev
                  ? `Pertemuan terakhir: <strong>${formatDateId(latestPrev.startedAt)}</strong> (${esc(latestPrev.meetingChannel || "Zoom")}) — Batas minimal lanjut: <strong>Maqbul</strong>.`
                  : "Ini adalah sesi pertama siswa ini — belum ada riwayat sesi sebelumnya."
              }
            </p>
          </div>
          ${latestPrev ? modeBadge(latestPrev.modeType) : `<span class="badge badge-neutral">Sesi Perdana</span>`}
        </div>
        <div class="card-body">
          ${
            !latestPrev
              ? `<p style="margin:0; font-size:13px; color:var(--text-secondary);">Belum ada data sesi sebelumnya. Silakan mulai dari halaman awal yang disepakati.</p>`
              : `
                <div class="grid-2" style="margin-bottom:14px;">
                  ${
                    prevTahsin
                      ? `<div style="padding:12px 14px; border-radius:12px; border:1px solid ${prevTahsin.passed ? "var(--success-border)" : "var(--jali-border)"}; background:${prevTahsin.passed ? "#f0fdf7" : "#fff7f7"};">
                           <div class="row-between" style="margin-bottom:6px;">
                             <strong style="font-size:13px; color:var(--primary);">📖 Tahsin Sesi Sebelumnya</strong>
                             ${gradeBadge(prevTahsin.grade)}
                           </div>
                           <div style="font-size:13px; font-weight:700; margin-bottom:5px;">${esc(prevTahsin.module.rangeLabel || `${prevTahsin.bookTitle} Hal. ${prevTahsin.prevPage}`)}</div>
                           <div style="font-size:12px; font-weight:700; color:${prevTahsin.passed ? "var(--success)" : "var(--jali)"};">
                             ${prevTahsin.passed ? "✅ " : "🔁 "}${esc(prevTahsin.decisionText)}
                           </div>
                         </div>`
                      : ""
                  }
                  ${
                    prevTahfidz
                      ? `<div style="padding:12px 14px; border-radius:12px; border:1px solid ${prevTahfidz.passed ? "var(--success-border)" : "var(--jali-border)"}; background:${prevTahfidz.passed ? "#f0fdf7" : "#fff7f7"};">
                           <div class="row-between" style="margin-bottom:6px;">
                             <strong style="font-size:13px; color:var(--gold);">🧠 Tahfidz Sesi Sebelumnya</strong>
                             ${gradeBadge(prevTahfidz.grade)}
                           </div>
                           <div style="font-size:13px; font-weight:700; margin-bottom:5px;">${esc(prevTahfidz.module.rangeLabel || `${prevTahfidz.bookTitle} Hal. ${prevTahfidz.prevPage}`)}</div>
                           <div style="font-size:12px; font-weight:700; color:${prevTahfidz.passed ? "var(--success)" : "var(--jali)"};">
                             ${prevTahfidz.passed ? "✅ " : "🔁 "}${esc(prevTahfidz.decisionText)}
                           </div>
                         </div>`
                      : ""
                  }
                </div>

                <div style="padding:11px 14px; border-radius:10px; border:1px solid var(--border); background:#fff; margin-bottom:14px;">
                  <div class="row-between" style="margin-bottom:6px;">
                    <strong style="font-size:12.5px;">Poin Koreksi &amp; Catatan Sesi Sebelumnya untuk Direfleksikan:</strong>
                    <div class="row" style="gap:5px;">
                      <span class="badge badge-jali">${prevErrSum.jali} Jali</span>
                      <span class="badge badge-khafi">${prevErrSum.khafi} Khafi</span>
                      <span class="badge badge-lazim">${prevErrSum.lazim} Lazim</span>
                    </div>
                  </div>
                  ${
                    prevErrSum.byTemplate.size > 0
                      ? `<div class="quick-tags" style="margin-bottom:8px;">
                           ${[...prevErrSum.byTemplate.values()]
                             .map((item) => {
                               const cm = categoryMeta(item.category);
                               return `<span class="badge ${cm.badgeClass}">${esc(item.label)} (${item.count}x)</span>`;
                             })
                             .join("")}
                         </div>`
                      : `<div style="font-size:12px; color:var(--success); margin-bottom:6px;">Tidak ada catatan kesalahan pada sesi sebelumnya.</div>`
                  }
                  <div style="font-size:12.5px; color:var(--text-secondary);">
                    <strong>Catatan Guru Lalu:</strong> ${esc(latestPrev.teacherNote || "-")}<br/>
                    <strong>Target Lalu:</strong> ${esc(latestPrev.nextTarget || "-")}
                  </div>
                </div>

                <label style="display:flex; align-items:center; gap:10px; padding:10px 13px; border:1px solid #b7dfd1; border-radius:10px; background:var(--surface-mint); cursor:pointer; margin-bottom:10px;">
                  <input type="checkbox" id="step1-reflection-done" ${active.reflectionDone ? "checked" : ""} style="width:17px; height:17px; accent-color:var(--primary);" />
                  <span style="font-weight:700; font-size:13px; color:#115344;">Saya sudah merefleksikan progres &amp; koreksi sesi sebelumnya bersama siswa</span>
                </label>

                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" for="step1-reflection-note">Catatan Refleksi Singkat (Opsional)</label>
                  <input type="text" class="input" id="step1-reflection-note" value="${esc(active.reflectionNote || "")}" placeholder="Contoh: Siswa sudah muraja'ah di rumah, siap diuji ulang makhraj 'ع'..." />
                </div>
              `
          }
        </div>
      </div>

      <!-- Opening SOP, Portal Check-in & Punctuality Calibration -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Tahap 1: Salam &amp; Overview Pertemuan Sebelumnya</h3>
            <p class="card-subtitle">Sapa siswa, cek kehadiran dan jadwal, lalu ulas progres pertemuan sebelumnya.</p>
          </div>
          <span class="badge ${punct.status === "terlambat" ? "badge-khafi" : "badge-success"}">${esc(punct.label)}</span>
        </div>
        <div class="card-body">
          <div style="padding:11px 14px; border-radius:10px; border:1px solid var(--border); background:var(--surface-subtle); margin-bottom:14px;">
            <div class="row-between">
              <div style="font-size:12.5px;">
                <strong>Jadwal Admin:</strong>
                ${
                  sch
                    ? `${sch.type === "rutin" ? `Rutin (${(sch.days || []).join(", ")})` : `Fleksibel (${sch.sessionsPerWeek || 3}x/pekan)`} • Jam <strong>${esc(sch.startTime)}</strong> (Toleransi ${sch.toleranceMin} mnt)`
                    : "Belum diatur"
                }
                • <strong>Skor Tepat Waktu Siswa: ${pStats.rate}%</strong>
              </div>
              <span class="badge ${checkInIso ? "badge-success" : "badge-neutral"}">
                ${checkInIso ? `✓ Siswa Sudah Masuk Portal (${formatTimeId(checkInIso)})` : "⏳ Siswa Belum Konfirmasi Portal"}
              </span>
            </div>
          </div>

          <div class="form-row" style="grid-template-columns: repeat(3, 1fr);">
            <div class="form-group">
              <label class="form-label">Status Kehadiran (Terkalibrasi)</label>
              <select class="select" id="step1-attendance">
                <option value="Hadir" ${active.attendance === "Hadir" ? "selected" : ""}>Hadir Tepat Waktu</option>
                <option value="Terlambat" ${active.attendance === "Terlambat" ? "selected" : ""}>Hadir Terlambat</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Jam Kesepakatan (Kalibrasi)</label>
              <input type="time" class="input" id="step1-agreed-time" value="${esc(active.agreedTime || sch?.startTime || "08:00")}" />
            </div>
            <div class="form-group">
              <label class="form-label">Media Pertemuan Eksternal</label>
              <select class="select" id="step1-channel">
                ${channels
                  .map((ch) => `<option value="${ch}" ${active.meetingChannel === ch ? "selected" : ""}>${ch}</option>`)
                  .join("")}
              </select>
            </div>
          </div>

          <div class="form-label" style="margin-bottom:8px;">Checklist Pembukaan:</div>
          <div class="stack" style="gap:8px; margin-bottom:20px;">
            ${checklist
              .map(
                (item, idx) => `
                <label style="display:flex; align-items:center; gap:10px; padding:11px 14px; border:1px solid var(--border); border-radius:10px; background:var(--surface-subtle); cursor:pointer;">
                  <input type="checkbox" data-check-idx="${idx}" ${checked.has(idx) ? "checked" : ""} style="width:17px; height:17px; accent-color:var(--primary);" />
                  <span style="font-weight:500;">${esc(item)}</span>
                </label>`
              )
              .join("")}
          </div>

          <div class="row-between">
            <span style="font-size:12.5px; color:var(--text-muted);">Pertemuan tatap muka daring berlangsung di ${esc(active.meetingChannel || "Zoom")}; arah materi Tahap 3 sudah disiapkan otomatis dari hasil refleksi.</span>
            <button type="button" class="btn btn-primary" id="btn-step1-next">
              Lanjut ke Doa Pembuka ${icon("chevronRight")}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#step1-reflection-done")?.addEventListener("change", (e) => {
    updateStateQuiet((st) => {
      if (st.activeSession) st.activeSession.reflectionDone = e.target.checked;
    });
  });

  container.querySelector("#step1-reflection-note")?.addEventListener("input", (e) => {
    updateStateQuiet((st) => {
      if (st.activeSession) st.activeSession.reflectionNote = e.target.value;
    });
  });

  container.querySelector("#step1-attendance")?.addEventListener("change", (e) => {
    updateStateQuiet((st) => {
      if (st.activeSession) st.activeSession.attendance = e.target.value;
    });
  });

  container.querySelector("#step1-agreed-time")?.addEventListener("change", (e) => {
    const newTime = e.target.value;
    const recal = calibratePunctuality(active.studentId, checkInIso || active.startedAt, newTime);
    updateState((st) => {
      if (!st.activeSession) return;
      st.activeSession.agreedTime = newTime;
      st.activeSession.punctuality = recal;
      st.activeSession.attendance = recal.attendance;
    });
    showToast(`Ketepatan waktu dikalibrasi ulang: ${recal.label}`);
  });

  container.querySelector("#step1-channel")?.addEventListener("change", (e) => {
    updateState((st) => {
      if (st.activeSession) st.activeSession.meetingChannel = e.target.value;
    });
  });

  container.querySelectorAll("[data-check-idx]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const idx = Number(cb.dataset.checkIdx);
      updateStateQuiet((st) => {
        if (!st.activeSession) return;
        const set = new Set(st.activeSession.checkedOpening || []);
        if (cb.checked) set.add(idx);
        else set.delete(idx);
        st.activeSession.checkedOpening = [...set];
      });
    });
  });

  container.querySelector("#btn-step1-next")?.addEventListener("click", () => {
    updateStateQuiet((st) => {
      if (st.activeSession) st.activeSession.reflectionDone = true;
    });
    setStep(2);
  });
}

function renderStep2OpeningPrayer(container, active, setStep) {
  const prayer = getState().sop.openingPrayer;
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Tahap 2: ${esc(prayer.title)}</h3>
          <p class="card-subtitle">Guru membimbing siswa membaca doa bersama sebelum membuka PDF buku ajar.</p>
        </div>
      </div>
      <div class="card-body">
        <div class="doa-card" style="margin-bottom:20px;">
          <span class="badge badge-gold">Doa Pembuka Standar Kurikulum</span>
          <div class="doa-arabic">${esc(prayer.arabic)}</div>
          <p class="doa-latin">${esc(prayer.latin)}</p>
          <p class="doa-meaning">"${esc(prayer.meaning)}"</p>
        </div>

        <div class="row-between">
          <button type="button" class="btn btn-secondary" id="btn-step2-prev">${icon("chevronLeft")} Kembali</button>
          <button type="button" class="btn btn-primary" id="btn-step2-next">
            ${icon("check")} Selesai Doa — Pilih Mode Sesi ${icon("chevronRight")}
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#btn-step2-prev")?.addEventListener("click", () => setStep(1));
  container.querySelector("#btn-step2-next")?.addEventListener("click", () => {
    updateState((st) => {
      if (st.activeSession) st.activeSession.openingPrayerDone = true;
    });
    setStep(3);
  });
}

function renderStep3ModeSetup(container, active, setStep) {
  const s = getState();
  const chosen = selectedModules(active);
  const availableBooks = getBooksAvailableToStudents();
  const availableTahsinBooks = availableBooks.filter((book) => book.category === "tahsin" || book.category === "both");
  const quranAvailable = availableBooks.some((book) => book.id === "book_quran");
  const tajwidAvailable = visualChapters.length > 0;
  if (!isBookAvailableToStudents(active.modules.tahsin.bookId) && availableTahsinBooks.length) {
    const replacement = availableTahsinBooks[0];
    active.modules.tahsin.bookId = replacement.id;
    active.modules.tahsin.page = 1;
    active.modules.tahsin.bookPage = 1;
    active.modules.tahsin.endPage = 1;
    active.modules.tahsin.rangeLabel = replacement.title;
    updateStateQuiet(() => {});
  }
  const prevTahsin = getPreviousModuleProgress(active.studentId, "tahsin");
  const prevTahfidz = getPreviousModuleProgress(active.studentId, "tahfidz");
  const modes = [
    {
      key: "tahsin",
      title: "Tahsin",
      desc: "Fokus perbaikan bacaan, makhraj, dan tajwid pada buku ajar yang dibuka Admin.",
      available: availableTahsinBooks.length > 0,
    },
    {
      key: "tahfidz",
      title: "Tahfidz",
      desc: "Fokus setoran hafalan baru (ziyadah) dan muraja'ah pada PDF Mushaf Al-Qur'an.",
      available: quranAvailable,
    },
    {
      key: "tajwid",
      title: "Materi Tajwid",
      desc: "Bahas kaidah tajwid, contoh bacaan, dan praktik lisan dengan modul visual.",
      available: tajwidAvailable,
    },
  ];

  const tahsinBookObj = getBookById(active.modules.tahsin.bookId);
  const tahsinIsQuran = active.modules.tahsin.bookId === "book_quran";
  const tahsinIsIqro = isIqroBook(active.modules.tahsin.bookId);
  const tahsinIsUmmi = isUmmiBook(active.modules.tahsin.bookId);
  const tahsinJilid = active.modules.tahsin.jilid || 1;
  const tahsinBookPage = active.modules.tahsin.bookPage || (tahsinIsIqro ? getIqroJilidInfo(tahsinJilid).firstBookPage : 1);
  const tahsinSurah = active.modules.tahsin.surahNum || 1;
  const tahsinAyahStart = active.modules.tahsin.ayahStart || 1;
  const tahsinAyahEnd = active.modules.tahsin.ayahEnd || getSurahByNum(tahsinSurah).ayahCount;

  const tahfidzSurah = active.modules.tahfidz.surahNum || 78;
  const tahfidzAyahStart = active.modules.tahfidz.ayahStart || 1;
  const tahfidzAyahEnd = active.modules.tahfidz.ayahEnd || Math.min(10, getSurahByNum(tahfidzSurah).ayahCount);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Tahap 3: Apersepsi &amp; Pilihan Materi</h3>
          <p class="card-subtitle">Buku yang tersedia untuk sesi mengikuti izin akses dari Admin.</p>
        </div>
      </div>
      <div class="card-body">
        <div class="grid-2" style="margin-bottom:18px;">
          <div class="form-group" style="margin:0;">
            <label class="form-label" for="step3-previous-apersepsi">Apersepsi pertemuan sebelumnya</label>
            <textarea class="textarea" id="step3-previous-apersepsi" rows="3" placeholder="Ringkasan materi dan capaian pertemuan lalu">${esc(active.previousApersepsi || "")}</textarea>
          </div>
          <div class="form-group" style="margin:0;">
            <label class="form-label" for="step3-current-apersepsi">Apersepsi pertemuan saat ini</label>
            <textarea class="textarea" id="step3-current-apersepsi" rows="3" placeholder="Tujuan, pengantar, dan fokus belajar hari ini">${esc(active.currentApersepsi || "")}</textarea>
          </div>
        </div>
        <p class="card-subtitle" style="margin-bottom:10px;">Pilih satu, dua, atau ketiga mode. Jika dipilih bersama, urutan pembelajaran tetap Tahsin, Tahfidz, lalu Tajwid.</p>
        <div class="mode-choice-grid" style="margin-bottom:20px;">
          ${modes
            .map(
              (m) => `
              <button type="button" class="mode-card ${chosen.includes(m.key) ? "active" : ""}" data-choose-mode="${m.key}" aria-pressed="${chosen.includes(m.key)}" ${m.available ? "" : "disabled title=\"Buku rujukan untuk mode ini belum dibuka Admin\""}>
                <div class="row-between" style="margin-bottom:6px;">
                  <strong style="font-size:14.5px;">${esc(m.title)}</strong>
                  ${chosen.includes(m.key) ? `<span class="badge badge-primary">Dipilih</span>` : ""}
                </div>
                <div style="font-size:12.5px; color:var(--text-secondary); line-height:1.45;">${esc(m.desc)}${m.available ? "" : " · Belum tersedia"}</div>
              </button>`
            )
            .join("")}
        </div>

        <div class="grid-2" style="margin-bottom:20px;">
          ${
            chosen.includes("tahsin")
              ? `<div style="padding:16px; border:1px solid var(--border); border-radius:12px; background:var(--surface-subtle);">
                   <div class="row-between" style="margin-bottom:10px;">
                     <span class="badge badge-success">Tahsin</span>
                     ${
                       prevTahsin
                         ? `<span class="badge ${prevTahsin.passed ? "badge-success" : "badge-jali"}">
                              ${prevTahsin.passed ? "✅ Otomatis Lanjut" : "🔁 Otomatis Mengulang"}
                            </span>`
                         : ""
                     }
                   </div>
                   ${
                     prevTahsin
                       ? `<div style="font-size:12px; color:var(--text-secondary); margin-bottom:10px;">${esc(prevTahsin.decisionText)}</div>`
                       : ""
                   }
                   <div class="form-row" style="grid-template-columns: ${tahsinIsIqro ? "1.3fr 1fr 1fr" : "1.4fr 1fr"};">
                     <div class="form-group" style="margin-bottom:${tahsinIsQuran ? "10px" : "0"};">
                       <label class="form-label">Buku Ajar / Mushaf</label>
                       <select class="select" id="cfg-tahsin-book">
                       ${availableTahsinBooks
                           .map(
                             (b) =>
                               `<option value="${esc(b.id)}" ${
                                 active.modules.tahsin.bookId === b.id ? "selected" : ""
                               }>${esc(b.title)}</option>`
                           )
                           .join("")}
                       </select>
                     </div>
                     ${
                       tahsinIsIqro
                         ? `<div class="form-group" style="margin-bottom:0;">
                              <label class="form-label">Jilid Iqro'</label>
                              <select class="select" id="cfg-tahsin-jilid">
                                ${buildIqroJilidOptionsHtml(tahsinJilid)}
                              </select>
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                              <label class="form-label">Halaman Cetak</label>
                              <select class="select" id="cfg-tahsin-bookpage">
                                ${buildCalibratedBookPageOptionsHtml(active.modules.tahsin.bookId, tahsinBookPage, { jilid: tahsinJilid })}
                              </select>
                            </div>`
                         : tahsinIsUmmi
                           ? `<div class="form-group" style="margin-bottom:0;">
                                <label class="form-label">Halaman Buku (1–40)</label>
                                <select class="select" id="cfg-tahsin-bookpage">
                                  ${buildCalibratedBookPageOptionsHtml(active.modules.tahsin.bookId, tahsinBookPage)}
                                </select>
                              </div>`
                           : `<div class="form-group" style="margin-bottom:${tahsinIsQuran ? "10px" : "0"};">
                                <label class="form-label">Halaman PDF</label>
                                <select class="select" id="cfg-tahsin-page">
                                  ${buildPageOptionsHtml(tahsinBookObj.pageCount || 30, active.modules.tahsin.page || 1)}
                                </select>
                              </div>`
                     }
                   </div>
                   ${
                     tahsinIsQuran
                       ? `<div class="form-row" style="grid-template-columns: 1.35fr 0.85fr 0.85fr;">
                            <div class="form-group" style="margin-bottom:0;">
                              <label class="form-label">Nama Surat</label>
                              <select class="select" id="cfg-tahsin-surah">${buildSurahOptionsHtml(tahsinSurah)}</select>
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                              <label class="form-label">Ayat Mulai</label>
                              <select class="select" id="cfg-tahsin-ayah-start">${buildAyahOptionsHtml(tahsinSurah, tahsinAyahStart)}</select>
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                              <label class="form-label">Ayat Selesai</label>
                              <select class="select" id="cfg-tahsin-ayah-end">${buildAyahOptionsHtml(tahsinSurah, tahsinAyahEnd, tahsinAyahStart)}</select>
                            </div>
                          </div>`
                       : ""
                   }
                 </div>`
              : ""
          }
          ${
            chosen.includes("tahfidz")
              ? `<div style="padding:16px; border:1px solid var(--border); border-radius:12px; background:var(--surface-gold);">
                   <div class="row-between" style="margin-bottom:10px;">
                     <span class="badge badge-gold">Tahfidz (Mushaf Al-Qur'an)</span>
                     ${
                       prevTahfidz
                         ? `<span class="badge ${prevTahfidz.passed ? "badge-success" : "badge-jali"}">
                              ${prevTahfidz.passed ? "✅ Otomatis Lanjut Ziyadah" : "🔁 Otomatis Mengulang"}
                            </span>`
                         : ""
                     }
                   </div>
                   ${
                     prevTahfidz
                       ? `<div style="font-size:12px; color:var(--text-secondary); margin-bottom:10px;">${esc(prevTahfidz.decisionText)}</div>`
                       : ""
                   }
                   <div class="form-row" style="grid-template-columns: 1.4fr 0.85fr 0.85fr; margin-bottom:10px;">
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label">Nama Surat</label>
                       <select class="select" id="cfg-tahfidz-surah">${buildSurahOptionsHtml(tahfidzSurah)}</select>
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label">Ayat Mulai</label>
                       <select class="select" id="cfg-tahfidz-ayah-start">${buildAyahOptionsHtml(tahfidzSurah, tahfidzAyahStart)}</select>
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label">Ayat Selesai</label>
                       <select class="select" id="cfg-tahfidz-ayah-end">${buildAyahOptionsHtml(tahfidzSurah, tahfidzAyahEnd, tahfidzAyahStart)}</select>
                     </div>
                   </div>
                   <div class="form-group" style="margin-bottom:0; max-width:210px;">
                     <label class="form-label">Halaman PDF Mushaf</label>
                     <select class="select" id="cfg-tahfidz-page">
                       ${buildPageOptionsHtml(569, active.modules.tahfidz.page || 1)}
                     </select>
                   </div>
                 </div>`
              : ""
          }
        </div>

        <div class="row-between">
          <button type="button" class="btn btn-secondary" id="btn-step3-prev">${icon("chevronLeft")} Kembali</button>
          <button type="button" class="btn btn-primary" id="btn-step3-next">
            Lanjut ke Tahap Pembelajaran ${icon("chevronRight")}
          </button>
        </div>
      </div>
    </div>
  `;

  ["previous", "current"].forEach((kind) => {
    container.querySelector(`#step3-${kind}-apersepsi`)?.addEventListener("input", (event) => {
      updateStateQuiet((st) => {
        if (st.activeSession) st.activeSession[kind === "previous" ? "previousApersepsi" : "currentApersepsi"] = event.target.value;
      });
    });
  });

  container.querySelectorAll("[data-choose-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.chooseMode;
      const current = selectedModules(getState().activeSession);
      const enabled = !current.includes(m);
      const next = ["tahsin", "tahfidz", "tajwid"].filter((key) => key === m ? enabled : current.includes(key));
      if (!next.length) {
        showToast("Pilih minimal satu mode pembelajaran.");
        return;
      }
      updateState((st) => {
        if (!st.activeSession) return;
        st.activeSession.selectedModules = next;
        st.activeSession.modeType = encodeSessionMode(next);
        st.activeSession.activeModule = next.includes("tahsin") ? "tahsin" : next.includes("tahfidz") ? "tahfidz" : "tajwid";
      });
    });
  });

  // Reactive Book -> Calibrated Jilid/BookPage & Surah -> Ayah synchronization in Step 3
  container.querySelector("#cfg-tahsin-book")?.addEventListener("change", (e) => {
    const newBookId = e.target.value;
    const bk = getBookById(newBookId);
    updateState((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules.tahsin;
      m.bookId = newBookId;
      if (newBookId === "book_quran") {
        m.surahNum = 1;
        m.endSurahNum = 1;
        m.ayahStart = 1;
        m.ayahEnd = 7;
        m.page = 1;
        m.endPage = 1;
        m.rangeLabel = buildSurahLabel(1, 1, 7);
      } else if (isIqroBook(newBookId)) {
        m.jilid = 1;
        m.bookPage = 5;
        m.endBookPage = 5;
        m.page = getCalibratedBookPdfPage(newBookId, 5, 1);
        m.endPage = m.page;
        m.rangeLabel = formatCalibratedBookRange({ bookId: newBookId, bookTitle: bk.title, jilid: 1, startBookPage: 5, endBookPage: 5 });
      } else if (isUmmiBook(newBookId)) {
        m.bookPage = 1;
        m.endBookPage = 1;
        m.page = getCalibratedBookPdfPage(newBookId, 1);
        m.endPage = m.page;
        m.rangeLabel = formatCalibratedBookRange({ bookId: newBookId, bookTitle: bk.title, startBookPage: 1, endBookPage: 1 });
      } else {
        m.bookPage = 1;
        m.endBookPage = 1;
        m.page = 1;
        m.endPage = 1;
        m.rangeLabel = `${bk.title} — Hal. 1`;
      }
    });
  });

  container.querySelector("#cfg-tahsin-jilid")?.addEventListener("change", (e) => {
    const j = Number(e.target.value || 1);
    const info = getIqroJilidInfo(j);
    const bpSel = container.querySelector("#cfg-tahsin-bookpage");
    if (bpSel) {
      bpSel.innerHTML = buildCalibratedBookPageOptionsHtml("book_iqro", info.firstBookPage, { jilid: j });
    }
    const pdfPg = getCalibratedBookPdfPage("book_iqro", info.firstBookPage, j);
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules.tahsin;
      m.jilid = j;
      m.bookPage = info.firstBookPage;
      m.endBookPage = info.firstBookPage;
      m.page = pdfPg;
      m.endPage = pdfPg;
      m.rangeLabel = formatCalibratedBookRange({
        bookId: "book_iqro",
        bookTitle: getBookById("book_iqro").title,
        jilid: j,
        startBookPage: info.firstBookPage,
        endBookPage: info.firstBookPage,
      });
    });
  });

  container.querySelector("#cfg-tahsin-bookpage")?.addEventListener("change", (e) => {
    const bp = Number(e.target.value || 1);
    const j = Number(container.querySelector("#cfg-tahsin-jilid")?.value || active.modules.tahsin.jilid || 1);
    const bkId = active.modules.tahsin.bookId;
    const pdfPg = getCalibratedBookPdfPage(bkId, bp, j);
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules.tahsin;
      m.jilid = j;
      m.bookPage = bp;
      m.endBookPage = bp;
      m.page = pdfPg;
      m.endPage = pdfPg;
      m.rangeLabel = formatCalibratedBookRange({
        bookId: bkId,
        bookTitle: getBookById(bkId).title,
        jilid: j,
        startBookPage: bp,
        endBookPage: bp,
      });
    });
  });

  container.querySelector("#cfg-tahsin-page")?.addEventListener("change", (e) => {
    const pg = Number(e.target.value || 1);
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      st.activeSession.modules.tahsin.page = pg;
      st.activeSession.modules.tahsin.endPage = pg;
      if (st.activeSession.modules.tahsin.bookId !== "book_quran") {
        const bk = getBookById(st.activeSession.modules.tahsin.bookId);
        st.activeSession.modules.tahsin.rangeLabel = `${bk.title} — Hal. ${pg}`;
      }
    });
  });

  const bindSurahAyahSync = (modKey, surahSelId, startSelId, endSelId, pageSelId) => {
    const sEl = container.querySelector(surahSelId);
    const aStartEl = container.querySelector(startSelId);
    const aEndEl = container.querySelector(endSelId);
    const pEl = container.querySelector(pageSelId);
    if (!sEl || !aStartEl || !aEndEl) return;

    sEl.addEventListener("change", () => {
      const sNum = Number(sEl.value);
      const info = getSurahByNum(sNum);
      const calPage = getCalibratedQuranPdfPage(sNum, 1);
      const endDef = Math.min(info.ayahCount, 10);
      aStartEl.innerHTML = buildAyahOptionsHtml(sNum, 1, 1);
      aEndEl.innerHTML = buildAyahOptionsHtml(sNum, endDef, 1);
      if (pEl) pEl.value = String(calPage);
      updateStateQuiet((st) => {
        if (!st.activeSession) return;
        const m = st.activeSession.modules[modKey];
        m.surahNum = sNum;
        m.endSurahNum = sNum;
        m.ayahStart = 1;
        m.ayahEnd = endDef;
        m.page = calPage;
        m.endPage = getCalibratedQuranPdfPage(sNum, endDef);
        m.rangeLabel = buildSurahLabel(sNum, 1, endDef);
      });
    });

    aStartEl.addEventListener("change", () => {
      const sNum = Number(sEl.value);
      const start = Number(aStartEl.value);
      const curEnd = Math.max(start, Number(aEndEl.value));
      const calStartPage = getCalibratedQuranPdfPage(sNum, start);
      aEndEl.innerHTML = buildAyahOptionsHtml(sNum, curEnd, start);
      if (pEl) pEl.value = String(calStartPage);
      updateStateQuiet((st) => {
        if (!st.activeSession) return;
        const m = st.activeSession.modules[modKey];
        m.ayahStart = start;
        m.ayahEnd = curEnd;
        m.page = calStartPage;
        m.endPage = getCalibratedQuranPdfPage(sNum, curEnd);
        m.rangeLabel = buildSurahLabel(sNum, start, curEnd);
      });
    });

    aEndEl.addEventListener("change", () => {
      const sNum = Number(sEl.value);
      const start = Number(aStartEl.value);
      const end = Number(aEndEl.value);
      updateStateQuiet((st) => {
        if (!st.activeSession) return;
        const m = st.activeSession.modules[modKey];
        m.endSurahNum = sNum;
        m.ayahEnd = end;
        m.endPage = getCalibratedQuranPdfPage(sNum, end);
        m.rangeLabel = buildSurahLabel(sNum, start, end);
      });
    });

    pEl?.addEventListener("change", () => {
      const pg = Number(pEl.value || 1);
      const {firstSurah, firstAyah, lastSurah, lastAyah} = pageRange(pg);
      const end = firstSurah === lastSurah ? lastAyah : getSurahByNum(firstSurah).ayahCount;
      sEl.value = firstSurah;
      aStartEl.innerHTML = buildAyahOptionsHtml(firstSurah, firstAyah);
      aEndEl.innerHTML = buildAyahOptionsHtml(firstSurah, end, firstAyah);
      updateStateQuiet((st) => {
        if (st.activeSession) Object.assign(st.activeSession.modules[modKey], {
          page:pg, endPage:pg, surahNum:firstSurah, endSurahNum:firstSurah,
          ayahStart:firstAyah, ayahEnd:end, rangeLabel:buildSurahLabel(firstSurah,firstAyah,end)
        });
      });
    });
  };

  bindSurahAyahSync("tahsin", "#cfg-tahsin-surah", "#cfg-tahsin-ayah-start", "#cfg-tahsin-ayah-end", "#cfg-tahsin-page");
  bindSurahAyahSync("tahfidz", "#cfg-tahfidz-surah", "#cfg-tahfidz-ayah-start", "#cfg-tahfidz-ayah-end", "#cfg-tahfidz-page");

  container.querySelector("#btn-step3-prev")?.addEventListener("click", () => setStep(2));
  container.querySelector("#btn-step3-next")?.addEventListener("click", () => {
    updateState((st) => {
      if (!st.activeSession) return;
      const chosenNow = selectedModules(st.activeSession);
      const firstMod = chosenNow.includes("tahsin") ? "tahsin" : chosenNow.includes("tahfidz") ? "tahfidz" : null;
      if (firstMod) {
        st.activeSession.activeModule = firstMod;
        st.activeSession.liveViewMode = firstMod;
        st.activeSession.liveViewBookId = st.activeSession.modules[firstMod].bookId;
        st.activeSession.liveViewPage = st.activeSession.modules[firstMod].page;
      }
    });
    setStep(firstSelectedTeachingStep(getState().activeSession));
  });
}

function renderStep4Learning(container, active, setStep) {
  const s = getState();
  const activeMod = active.currentStep === 5 ? "tahfidz" : "tahsin";
  const nextStep = nextModuleStep(active, active.currentStep);
  const previousStep = activeMod === "tahfidz" && selectedModules(active).includes("tahsin") ? 4 : 3;
  const nextLabel = nextStep === 5 ? "Lanjut ke Tahfidz" : nextStep === 6 ? "Lanjut ke Tajwid" : "Lanjut ke Evaluasi";
  const modCfg = active.modules[activeMod];
  const moduleBooks = getBooksAvailableToStudents().filter((book) => activeMod === "tahfidz"
    ? book.id === "book_quran"
    : book.category === "tahsin" || book.category === "both");
  if (!moduleBooks.some((book) => book.id === modCfg.bookId)) {
    const replacement = moduleBooks[0];
    if (!replacement) {
      container.innerHTML = `<div class="card"><div class="card-body empty-state">
        <h3>Buku untuk ${activeMod === "tahfidz" ? "Tahfidz" : "Tahsin"} belum tersedia</h3>
        <p>Minta Admin membuka buku yang sesuai, atau lanjutkan ke materi berikutnya.</p>
        <button type="button" class="btn btn-primary" id="btn-skip-unavailable-book">${nextLabel}</button>
      </div></div>`;
      container.querySelector("#btn-skip-unavailable-book")?.addEventListener("click", () => setStep(nextStep));
      return;
    }
    modCfg.bookId = replacement.id;
    modCfg.page = 1;
    modCfg.bookPage = 1;
    modCfg.endPage = 1;
    modCfg.rangeLabel = replacement.title;
    active.liveViewBookId = replacement.id;
    active.liveViewPage = 1;
    active.liveViewMode = activeMod;
    updateStateQuiet(() => {});
  }
  const isQuran = modCfg.bookId === "book_quran";
  const isIqro = isIqroBook(modCfg.bookId);
  const isUmmi = isUmmiBook(modCfg.bookId);
  const isCalibratedBook = isIqro || isUmmi;
  const curBook = getBookById(modCfg.bookId);

  const curJilid = modCfg.jilid || 1;
  const startBookPg = modCfg.bookPage || (isIqro ? getIqroJilidInfo(curJilid).firstBookPage : 1);
  const endBookPg = Math.max(startBookPg, modCfg.endBookPage || startBookPg);

  const sNum = modCfg.surahNum || 1;
  const endSurahNum = modCfg.endSurahNum || sNum;
  const aStart = modCfg.ayahStart || 1;
  const aEnd = modCfg.ayahEnd || Math.min(10, getSurahByNum(endSurahNum).ayahCount);

  const startPdfPg = isCalibratedBook
    ? getCalibratedBookPdfPage(modCfg.bookId, startBookPg, curJilid)
    : Number(modCfg.page) || 1;
  let viewerCurrentPage = active.liveViewBookId === modCfg.bookId && active.liveViewMode === activeMod
    ? active.liveViewPage || startPdfPg : startPdfPg;

  container.innerHTML = `
    <div class="card lesson-controls">
      <div class="card-body row-between" style="padding:12px 16px;">
        <div class="row" style="gap:8px;">
                    ${
            `<span class="badge ${activeMod === "tahfidz" ? "badge-gold" : "badge-success"}" style="font-size:12.5px; padding:5px 12px;">
              Tahap ${active.currentStep}: ${activeMod === "tahfidz" ? "Tahfidz" : "Tahsin"}
            </span>`
          }

          <details class="lesson-start" ${matchMedia("(min-width: 861px)").matches ? "open" : ""}>
          <summary>${icon("sliders")} Awal simakan</summary>
          ${
            isQuran
              ? `<div class="row" style="gap:6px;">
                   <span style="font-size:12px; font-weight:600; color:var(--text-muted);">Mulai:</span>
                   <select class="select" id="step4-surah" style="width:auto; min-width:210px; padding:6px 10px; font-size:12.5px; font-weight:600;">
                     ${buildSurahOptionsHtml(sNum)}
                   </select>
                   <select class="select" id="step4-ayah-start" style="width:auto; padding:6px 9px; font-size:12.5px;">
                     ${buildAyahOptionsHtml(sNum, aStart, 1)}
                   </select>
                 </div>`
              : `<div class="row" style="gap:6px;">
                   <span style="font-size:12px; font-weight:600; color:var(--text-muted);">Mulai:</span>
                   <select class="select" id="step4-book" style="width:auto; min-width:190px; padding:6px 10px; font-size:12.5px; font-weight:600;">
                     ${moduleBooks
                       .map(
                         (b) =>
                           `<option value="${esc(b.id)}" ${b.id === modCfg.bookId ? "selected" : ""}>${esc(b.title)}</option>`
                       )
                       .join("")}
                   </select>
                   ${
                     isIqro
                       ? `<select class="select" id="step4-iqro-jilid" style="width:auto; padding:6px 8px; font-size:12.5px; font-weight:600;">
                            ${buildIqroJilidOptionsHtml(curJilid)}
                          </select>`
                       : ""
                   }
                   <select class="select" id="step4-bookpage" style="width:auto; padding:6px 9px; font-size:12.5px; font-weight:600;">
                     ${
                       isCalibratedBook
                         ? buildCalibratedBookPageOptionsHtml(modCfg.bookId, startBookPg, { jilid: curJilid })
                         : buildPageOptionsHtml(curBook.pageCount || 30, startPdfPg)
                     }
                   </select>
                 </div>`
          }
          </details>
          <details class="lesson-audio"><summary>${icon("mic")} Rekaman</summary>
            <div id="step4-full-rec-slot"></div>
          </details>
        </div>

        <div class="row">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-step4-prev">${icon("chevronLeft")} ${previousStep === 3 ? "Kembali ke Apersepsi" : "Kembali ke Tahsin"}</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-step4-next">
            ${nextLabel} ${icon("chevronRight")}
          </button>
        </div>
      </div>
    </div>

    <div id="teacher-reader-mount"></div>

    <!-- End-of-Session Listening Boundary Marker ("Sampai Halaman / Ayat Berapa Disimak") -->
    <div class="card" style="margin-top:16px; border:1.5px solid #b7dfd1; background:linear-gradient(95deg, #edf8f4 0%, #ffffff 70%);">
      <div class="card-body" style="padding:15px 18px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <div style="font-weight:800; font-size:14px; color:var(--primary); display:flex; align-items:center; gap:6px;">
              ${icon("pin")} Tandai Batas Akhir Simakan (${activeMod === "tahfidz" ? "Blok Tahfidz" : "Blok Tahsin"})
            </div>
            <div style="font-size:12px; color:var(--text-secondary);">
              Tentukan sampai halaman cetak atau surat/ayat berapa siswa selesai disimak pada akhir sesi materi ini.
            </div>
          </div>
          <span class="badge badge-primary" id="step4-range-preview">${esc(modCfg.rangeLabel || "")}</span>
        </div>

        <div class="row-between" style="gap:10px;">
          ${
            isQuran
              ? `<div class="row" style="gap:8px;">
                   <span style="font-size:12.5px; font-weight:700; color:var(--text);">Sampai:</span>
                   <select class="select" id="step4-end-surah" style="width:auto; min-width:215px; padding:6px 10px; font-size:12.5px; font-weight:600;">
                     ${buildSurahOptionsHtml(endSurahNum)}
                   </select>
                   <select class="select" id="step4-ayah-end" style="width:auto; padding:6px 10px; font-size:12.5px; font-weight:600;">
                     ${buildAyahOptionsHtml(endSurahNum, aEnd, endSurahNum === sNum ? aStart : 1)}
                   </select>
                   <button type="button" class="btn btn-soft btn-sm" id="btn-sync-end-from-pdf">
                     ${icon("pin")} Pakai Surat di Hal. PDF Ini (<span id="cur-pdf-pg-lbl">${viewerCurrentPage}</span>)
                   </button>
                 </div>`
              : `<div class="row" style="gap:8px;">
                   <span style="font-size:12.5px; font-weight:700; color:var(--text);">Sampai Halaman Cetak:</span>
                   <select class="select" id="step4-end-bookpage" style="width:auto; min-width:155px; padding:6px 10px; font-size:12.5px; font-weight:600;">
                     ${
                       isCalibratedBook
                         ? buildCalibratedBookPageOptionsHtml(modCfg.bookId, endBookPg, { jilid: curJilid, minBookPage: startBookPg })
                         : buildPageOptionsHtml(curBook.pageCount || 30, endBookPg, startBookPg)
                     }
                   </select>
                   <button type="button" class="btn btn-soft btn-sm" id="btn-sync-end-from-pdf">
                     ${icon("pin")} Tandai Halaman PDF Saat Ini (<span id="cur-pdf-pg-lbl">${getBookLocationFromPdfPage(modCfg.bookId, viewerCurrentPage).display}</span>)
                   </button>
                 </div>`
          }

          <button type="button" class="btn btn-primary" id="btn-step4-lock-next">
            ${icon("check")} Kunci Batas Akhir &amp; ${nextLabel} ${icon("chevronRight")}
          </button>
        </div>
      </div>
    </div>
  `;

  // Sync active view to Student Follow-Teacher screen & mount Full Recitation Recorder (WAV 8kHz lightweight)
  updateStateQuiet((st) => {
    if (!st.activeSession) return;
    st.activeSession.liveViewBookId = modCfg.bookId;
    st.activeSession.liveViewPage = viewerCurrentPage;
    st.activeSession.liveViewMode = activeMod;
  });

  const recSlot = container.querySelector("#step4-full-rec-slot");
  let unsubRec = null;
  let recTick = null;
  if (recSlot) {
    let renderedRecState = null;
    const updateRecText = () => {
      const st = getRecordingStatus();
      const elTime = recSlot.querySelector("#rec-elapsed-text");
      const elSeg = recSlot.querySelector("#rec-seg-count");
      if (elTime) elTime.textContent = formatAudioTime(st.elapsedMs);
      if (elSeg) elSeg.textContent = String(st.segmentCount);
    };
    const renderRecBar = () => {
      const st = getRecordingStatus();
      const isThisRec = st.recording && st.sessionId === active.id;
      const hasSys = Boolean(st.hasSystemAudio);
      const stateKey = `${isThisRec}:${hasSys}`;
      if (renderedRecState === stateKey) {
        updateRecText();
        return;
      }
      renderedRecState = stateKey;
      const canCaptureTab = Boolean(navigator.mediaDevices?.getDisplayMedia);
      recSlot.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:10px 12px; border:1px solid var(--border); border-radius:10px; background:var(--surface-subtle);">
          <div style="font-size:12.5px;">
            <strong>🎙️ Rekaman Sesi Utuh (Opus 24kbps • Anti-Hilang)</strong>
            <div style="color:var(--text-muted); font-size:11.5px;">
              ${isThisRec
                ? `<span style="color:#dc2626; font-weight:700;">● Merekam <span id="rec-elapsed-text">${formatAudioTime(st.elapsedMs)}</span></span> • <span id="rec-seg-count">${st.segmentCount}</span> segmen${hasSys ? ` • <span style="color:var(--accent); font-weight:600;">🔊 Suara Siswa (Meet/Zoom) Aktif</span>` : " • Mikrofon Guru (speaker/ruangan ikut terekam)"}`
                : `Rekam dari awal hingga 45+ menit (tersimpan otomatis tiap 5 menit &amp; sinkron dengan pin)`}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            ${isThisRec && canCaptureTab ? `
              <button type="button" class="btn ${hasSys ? "btn-soft" : "btn-outline"} btn-sm" id="btn-toggle-sys-audio" title="Gabungkan audio dari tab Google Meet / Zoom / WhatsApp Web agar suara siswa terekam jernih meski memakai headset">
                ${hasSys ? "🔊 Putus Audio Meet/Zoom" : "🔊 + Suara Siswa (Meet/Zoom)"}
              </button>
            ` : ""}
            <button type="button" class="btn ${isThisRec ? "btn-danger" : "btn-primary"} btn-sm" id="btn-toggle-session-rec">
              ${isThisRec ? "■ Hentikan Rekaman" : "● Mulai Rekam Sesi"}
            </button>
          </div>
        </div>
      `;
      recSlot.querySelector("#btn-toggle-sys-audio")?.addEventListener("click", async () => {
        try {
          if (hasSys) {
            detachSystemAudioFromRecording();
            showToast("Audio tab/sistem diputus. Rekaman mikrofon tetap berjalan.");
          } else {
            await attachSystemAudioToRecording();
            showToast("Suara siswa (Meet/Zoom/tab) berhasil digabungkan ke rekaman sesi!");
          }
          renderRecBar();
        } catch (err) {
          if (err?.name !== "NotAllowedError") {
            showToast(err?.message || "Gagal menangkap audio tab/sistem.", "error");
          }
        }
      });
      recSlot.querySelector("#btn-toggle-session-rec")?.addEventListener("click", async () => {
        try {
          if (isThisRec) {
            await stopSessionRecording();
            showToast("Rekaman sesi dihentikan & diamankan di perangkat.");
          } else {
            await startSessionRecording({
              sessionId: active.id,
              studentId: active.studentId,
              onSegmentSaved: (seg) => uploadSegmentAndTrack(active.id, active.studentId, seg),
            });
            showToast("Rekaman sesi dimulai — setiap pin otomatis tersinkron ke audio.");
          }
          renderRecBar();
        } catch (err) {
          showToast(`Gagal mengakses mikrofon: ${err?.message || err}`, "error");
        }
      });
    };
    renderRecBar();
    unsubRec = subscribeRecordingStatus(renderRecBar);
    recTick = setInterval(() => {
      const st = getRecordingStatus();
      if (st.recording && st.sessionId === active.id) updateRecText();
    }, 1000);
  }
  stepCleanupFn = () => {
    if (unsubRec) unsubRec();
    if (recTick) clearInterval(recTick);
  };

  const updatePreviewBadge = (text) => {
    const b = container.querySelector("#step4-range-preview");
    if (b) b.textContent = text;
  };

  const readerApi = mountInteractiveReader(container.querySelector("#teacher-reader-mount"), {
    studentId: active.studentId,
    bookId: modCfg.bookId,
    page: viewerCurrentPage,
    mode: activeMod,
    editable: true,
    sessionId: active.id,
    allowBookSwitch: true,
    onContextChange: ({ bookId, page }) => {
      viewerCurrentPage = page;
      const lbl = container.querySelector("#cur-pdf-pg-lbl");
      if (lbl) {
        lbl.textContent =
          bookId === "book_quran"
            ? String(page)
            : getBookLocationFromPdfPage(bookId, page).display;
      }

      const changedBook = bookId !== modCfg.bookId;
      const bk = getBookById(bookId);
      if (changedBook) {
        updateState((st) => {
          if (!st.activeSession) return;
          const m = st.activeSession.modules[activeMod];
          m.bookId = bookId;
          m.page = page;
          m.endPage = page;
          if (bookId === "book_quran") {
            const {firstSurah, firstAyah} = pageRange(page);
            const sur = getSurahByNum(firstSurah);
            m.surahNum = sur.num;
            m.endSurahNum = sur.num;
            m.ayahStart = firstAyah;
            m.ayahEnd = Math.min(firstAyah+9, sur.ayahCount);
            m.endPage = getCalibratedQuranPdfPage(sur.num,m.ayahEnd);
            m.rangeLabel = buildSurahLabel(sur.num, firstAyah, m.ayahEnd);
          } else {
            const loc = getBookLocationFromPdfPage(bookId, page);
            m.jilid = loc.jilid || 1;
            m.bookPage = loc.bookPage || 1;
            m.endBookPage = m.bookPage;
            m.rangeLabel = formatCalibratedBookRange({
              bookId,
              bookTitle: bk.title,
              jilid: m.jilid,
              startBookPage: m.bookPage,
              endBookPage: m.bookPage,
            });
          }
        });
      }
    },
  });

  // Bind Step 4 Book/Jilid/Calibrated BookPage dropdowns
  container.querySelector("#step4-book")?.addEventListener("change", (e) => {
    const newBookId = e.target.value;
    const bk = getBookById(newBookId);
    updateState((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules[activeMod];
      m.bookId = newBookId;
      if (newBookId === "book_quran") {
        m.surahNum = 1;
        m.endSurahNum = 1;
        m.ayahStart = 1;
        m.ayahEnd = 7;
        m.page = 1;
        m.endPage = 1;
        m.rangeLabel = buildSurahLabel(1, 1, 7);
      } else if (isIqroBook(newBookId)) {
        m.jilid = 1;
        m.bookPage = 5;
        m.endBookPage = 5;
        m.page = getCalibratedBookPdfPage(newBookId, 5, 1);
        m.endPage = m.page;
        m.rangeLabel = formatCalibratedBookRange({ bookId: newBookId, bookTitle: bk.title, jilid: 1, startBookPage: 5, endBookPage: 5 });
      } else if (isUmmiBook(newBookId)) {
        m.bookPage = 1;
        m.endBookPage = 1;
        m.page = getCalibratedBookPdfPage(newBookId, 1);
        m.endPage = m.page;
        m.rangeLabel = formatCalibratedBookRange({ bookId: newBookId, bookTitle: bk.title, startBookPage: 1, endBookPage: 1 });
      } else {
        m.bookPage = 1;
        m.endBookPage = 1;
        m.page = 1;
        m.endPage = 1;
        m.rangeLabel = `${bk.title} — Hal. 1`;
      }
    });
  });

  const s4Jilid = container.querySelector("#step4-iqro-jilid");
  const s4StartBp = container.querySelector("#step4-bookpage");
  const s4EndBp = container.querySelector("#step4-end-bookpage");

  s4Jilid?.addEventListener("change", () => {
    const j = Number(s4Jilid.value || 1);
    const info = getIqroJilidInfo(j);
    const pdfPg = getCalibratedBookPdfPage("book_iqro", info.firstBookPage, j);
    if (s4StartBp) s4StartBp.innerHTML = buildCalibratedBookPageOptionsHtml("book_iqro", info.firstBookPage, { jilid: j });
    if (s4EndBp) s4EndBp.innerHTML = buildCalibratedBookPageOptionsHtml("book_iqro", info.firstBookPage, { jilid: j, minBookPage: info.firstBookPage });
    const label = formatCalibratedBookRange({
      bookId: "book_iqro",
      bookTitle: curBook.title,
      jilid: j,
      startBookPage: info.firstBookPage,
      endBookPage: info.firstBookPage,
    });
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules[activeMod];
      m.jilid = j;
      m.bookPage = info.firstBookPage;
      m.endBookPage = info.firstBookPage;
      m.page = pdfPg;
      m.endPage = pdfPg;
      m.rangeLabel = label;
    });
    updatePreviewBadge(label);
    readerApi.setContext("book_iqro", pdfPg, activeMod);
  });

  s4StartBp?.addEventListener("change", () => {
    const j = Number(s4Jilid?.value || curJilid);
    const bp1 = Number(s4StartBp.value || 1);
    const bp2 = Math.max(bp1, Number(s4EndBp?.value || bp1));
    if (s4EndBp) {
      s4EndBp.innerHTML = isCalibratedBook
        ? buildCalibratedBookPageOptionsHtml(modCfg.bookId, bp2, { jilid: j, minBookPage: bp1 })
        : buildPageOptionsHtml(curBook.pageCount || 30, bp2, bp1);
    }
    const pdf1 = isCalibratedBook ? getCalibratedBookPdfPage(modCfg.bookId, bp1, j) : bp1;
    const pdf2 = isCalibratedBook ? getCalibratedBookPdfPage(modCfg.bookId, bp2, j) : bp2;
    const label = formatCalibratedBookRange({
      bookId: modCfg.bookId,
      bookTitle: curBook.title,
      jilid: j,
      startBookPage: bp1,
      endBookPage: bp2,
    });
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules[activeMod];
      m.jilid = j;
      m.bookPage = bp1;
      m.endBookPage = bp2;
      m.page = pdf1;
      m.endPage = pdf2;
      m.rangeLabel = label;
    });
    updatePreviewBadge(label);
    readerApi.setContext(modCfg.bookId, pdf1, activeMod);
  });

  s4EndBp?.addEventListener("change", () => {
    const j = Number(s4Jilid?.value || curJilid);
    const bp1 = Number(s4StartBp?.value || startBookPg);
    const bp2 = Math.max(bp1, Number(s4EndBp.value || bp1));
    const pdf2 = isCalibratedBook ? getCalibratedBookPdfPage(modCfg.bookId, bp2, j) : bp2;
    const label = formatCalibratedBookRange({
      bookId: modCfg.bookId,
      bookTitle: curBook.title,
      jilid: j,
      startBookPage: bp1,
      endBookPage: bp2,
    });
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules[activeMod];
      m.endBookPage = bp2;
      m.endPage = pdf2;
      m.rangeLabel = label;
    });
    updatePreviewBadge(label);
    readerApi.setContext(modCfg.bookId, pdf2, activeMod);
  });

  // Bind Step 4 Calibrated Surah/Ayat Start & End dropdowns -> exact PDF page sync!
  const s4Surah = container.querySelector("#step4-surah");
  const s4Start = container.querySelector("#step4-ayah-start");
  const s4EndSurah = container.querySelector("#step4-end-surah");
  const s4End = container.querySelector("#step4-ayah-end");

  const syncQuranRange = (jumpToPage = null) => {
    const stS = Number(s4Surah.value);
    const stA = Number(s4Start.value);
    const enS = Math.max(stS,Number(s4EndSurah.value));
    const enA = Math.max(enS === stS ? stA : 1,Number(s4End.value));
    const label = buildSurahLabel(stS, stA, enA, enS);
    const pgStart = getCalibratedQuranPdfPage(stS, stA);
    const pgEnd = getCalibratedQuranPdfPage(enS, enA);
    updateStateQuiet((st) => {
      if (!st.activeSession) return;
      const m = st.activeSession.modules[activeMod];
      m.surahNum = stS;
      m.endSurahNum = enS;
      m.ayahStart = stA;
      m.ayahEnd = enA;
      m.page = pgStart;
      m.endPage = pgEnd;
      m.rangeLabel = label;
    });
    updatePreviewBadge(label);
    if (jumpToPage !== null) {
      readerApi.setContext("book_quran", jumpToPage, activeMod);
    }
  };

  s4Surah?.addEventListener("change", () => {
    const newS = Number(s4Surah.value);
    const info = getSurahByNum(newS);
    const defEnd = Math.min(info.ayahCount, 10);
    s4Start.innerHTML = buildAyahOptionsHtml(newS, 1, 1);
    s4EndSurah.value = String(newS);
    s4End.innerHTML = buildAyahOptionsHtml(newS, defEnd, 1);
    const calPg = getCalibratedQuranPdfPage(newS, 1);
    syncQuranRange(calPg);
  });

  s4Start?.addEventListener("change", () => {
    const curS = Number(s4Surah.value);
    const stA = Number(s4Start.value);
    const enS = Number(s4EndSurah.value);
    if (enS === curS) {
      const enA = Math.max(stA, Number(s4End.value));
      s4End.innerHTML = buildAyahOptionsHtml(curS, enA, stA);
    }
    syncQuranRange(getCalibratedQuranPdfPage(curS, stA));
  });

  s4EndSurah?.addEventListener("change", () => {
    const curS = Number(s4Surah.value);
    const stA = Number(s4Start.value);
    if (Number(s4EndSurah.value) < curS) {
      s4EndSurah.value = String(curS);
      showToast("Surah akhir tidak boleh mendahului awal simakan.");
    }
    const enS = Number(s4EndSurah.value);
    const enInfo = getSurahByNum(enS);
    const minEnd = enS === curS ? stA : 1;
    s4End.innerHTML = buildAyahOptionsHtml(enS, Math.min(enInfo.ayahCount, minEnd + 9), minEnd);
    syncQuranRange(getCalibratedQuranPdfPage(enS, Number(s4End.value)));
  });

  s4End?.addEventListener("change", () => {
    const enS = Number(s4EndSurah.value);
    syncQuranRange(getCalibratedQuranPdfPage(enS, Number(s4End.value)));
  });

  // 1-Click sync end marker from currently viewed PDF page!
  container.querySelector("#btn-sync-end-from-pdf")?.addEventListener("click", () => {
    if (isQuran) {
      const {lastSurah, lastAyah} = pageRange(viewerCurrentPage);
      const first = Number(s4Surah.value);
      const minA = lastSurah === first ? Number(s4Start.value) : 1;
      if (lastSurah < first || lastAyah < minA) {
        showToast("Halaman ini mendahului awal simakan. Sesuaikan titik awal lebih dahulu.");
        return;
      }
      s4EndSurah.value = String(lastSurah);
      s4End.innerHTML = buildAyahOptionsHtml(lastSurah, lastAyah, minA);
      syncQuranRange(null);
      showToast(`Batas akhir halaman ${viewerCurrentPage}: ${getSurahByNum(lastSurah).name} ayat ${lastAyah}.`);
    } else {
      const loc = getBookLocationFromPdfPage(modCfg.bookId, viewerCurrentPage);
      const bp1 = Number(s4StartBp?.value || startBookPg);
      // For 2-up UMMI spreads, pick the higher printed page on the spread (e.g. Hal. 7 on spread 6-7)
      const detectedEndBp =
        Array.isArray(loc.spreadPages) && loc.spreadPages.length
          ? loc.spreadPages[loc.spreadPages.length - 1]
          : loc.bookPage || viewerCurrentPage;
      const bp2 = Math.max(bp1, detectedEndBp);
      const j = loc.jilid || Number(s4Jilid?.value || curJilid);
      if (s4EndBp) s4EndBp.value = String(bp2);
      const label = formatCalibratedBookRange({
        bookId: modCfg.bookId,
        bookTitle: curBook.title,
        jilid: j,
        startBookPage: bp1,
        endBookPage: bp2,
      });
      updateStateQuiet((st) => {
        if (!st.activeSession) return;
        const m = st.activeSession.modules[activeMod];
        m.endBookPage = bp2;
        m.endPage = viewerCurrentPage;
        m.rangeLabel = label;
      });
      updatePreviewBadge(label);
      showToast(`Batas akhir simakan ditandai: ${label}.`);
    }
  });

  container.querySelector("#btn-step4-prev")?.addEventListener("click", () => setStep(previousStep));
  container.querySelector("#btn-step4-next")?.addEventListener("click", () => setStep(nextStep));
  container.querySelector("#btn-step4-lock-next")?.addEventListener("click", () => {
    showToast(`Batas akhir simakan dikunci: ${getState().activeSession?.modules?.[activeMod]?.rangeLabel || ""}`);
    setStep(nextStep);
  });
}

function lessonTarget(mod, passed) {
  if (!passed) return {page:mod.page, text:`Mengulang ${mod.rangeLabel}`};
  if (mod.bookId === "book_quran") {
    const nx = getNextQuranPosition(mod.endSurahNum || mod.surahNum, mod.ayahEnd);
    return {page:nx.pdfPage, text:`Lanjut QS. ${getSurahByNum(nx.surahNum).name} ayat ${nx.ayahStart} (hal. ${nx.pdfPage})`};
  }
  if (isIqroBook(mod.bookId) || isUmmiBook(mod.bookId)) {
    const nx = getNextBookPosition(mod.bookId, mod.endBookPage || mod.bookPage || 1, mod.jilid || 1);
    return {page:nx.pdfPage, text:`Lanjut ${nx.label} (PDF hal. ${nx.pdfPage})`};
  }
  const page = Math.min((Number(mod.endPage || mod.page) || 1)+1,getBookById(mod.bookId)?.pageCount || Infinity);
  return {page,text:`Lanjut ke hal. ${page}`};
}

function getSessionPinsFor(studentId, sess) {
  if (!studentId || !sess) return [];
  const allPins = getStudentAllPins(studentId);
  const startMs = sess.startedAt ? new Date(sess.startedAt).getTime() : NaN;
  const endMs = sess.endedAt ? new Date(sess.endedAt).getTime() : NaN;
  return allPins
    .filter((p) => {
      if (p.sessionId && String(p.sessionId) === String(sess.id)) return true;
      if (p.updatedSessionId && String(p.updatedSessionId) === String(sess.id)) return true;
      if (!p.sessionId && p.createdAt && !Number.isNaN(startMs)) {
        const cMs = new Date(p.createdAt).getTime();
        if (!Number.isNaN(cMs) && cMs >= startMs && (Number.isNaN(endMs) || cMs <= endMs)) return true;
      }
      return false;
    })
    .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
}

function formatSessionPageLabel(bookId, page) {
  const bk = getBookById(bookId);
  if (bookId === "book_quran") {
    try {
      const r = pageRange(page);
      const s = getSurahByNum(r.firstSurah);
      return `Mushaf Al-Qur'an • Hal. ${page} (QS. ${s.name} ${r.firstAyah}–${r.lastAyah})`;
    } catch { /* fallback */ }
  }
  return `${bk?.title || bookId} • Hal. ${page}`;
}

function getSessionAnnotatedPagesFor(studentId, sess) {
  const map = new Map();
  if (!studentId || !sess) return [];
  const addOrUpdate = (bookId, page, modeHint) => {
    if (!bookId || !page) return null;
    const pg = Number(page) || 1;
    const k = `${bookId}::${pg}`;
    if (!map.has(k)) {
      map.set(k, {
        bookId,
        page: pg,
        mode: modeHint || (bookId === "book_quran" ? "tahfidz" : "tahsin"),
        pinCount: 0,
        strokeCount: 0,
        maskCount: 0,
        isModulePage: false,
      });
    }
    return map.get(k);
  };

  // Seed with the session's Tahsin & Tahfidz pages (always accessible for adding/editing pins)
  const modList = selectedModules(sess);
  const ranges = [];
  if (modList.includes("tahsin") && sess.modules?.tahsin?.bookId) {
    const m = sess.modules.tahsin;
    const p1 = Number(m.page) || 1;
    const p2 = Number(m.endPage || p1) || p1;
    ranges.push({ bookId: m.bookId, start: Math.min(p1, p2), end: Math.max(p1, p2), mode: "tahsin" });
    const e = addOrUpdate(m.bookId, p1, "tahsin");
    if (e) e.isModulePage = true;
    if (p2 !== p1) {
      const e2 = addOrUpdate(m.bookId, p2, "tahsin");
      if (e2) e2.isModulePage = true;
    }
  }
  if (modList.includes("tahfidz") && sess.modules?.tahfidz?.bookId) {
    const m = sess.modules.tahfidz;
    const p1 = Number(m.page) || 1;
    const p2 = Number(m.endPage || p1) || p1;
    ranges.push({ bookId: m.bookId, start: Math.min(p1, p2), end: Math.max(p1, p2), mode: "tahfidz" });
    const e = addOrUpdate(m.bookId, p1, "tahfidz");
    if (e) e.isModulePage = true;
    if (p2 !== p1) {
      const e2 = addOrUpdate(m.bookId, p2, "tahfidz");
      if (e2) e2.isModulePage = true;
    }
  }

  const inRanges = (bookId, pg) => ranges.some((r) => r.bookId === bookId && pg >= r.start && pg <= r.end);
  const prefix = `${studentId}::`;
  const ann = getState().annotations || {};
  for (const [key, data] of Object.entries(ann)) {
    if (!key.startsWith(prefix) || !data) continue;
    const [, bookId, pageStr] = key.split("::");
    const pg = Number(pageStr);
    const pins = Array.isArray(data.pins) ? data.pins : [];
    const strokes = Array.isArray(data.strokes) ? data.strokes : [];
    const maskCount = (Array.isArray(data.wordMask) ? data.wordMask.length : 0) + (Array.isArray(data.blurRegions) ? data.blurRegions.length : 0);
    const sessPinsHere = pins.filter((p) => p.sessionId === sess.id || p.updatedSessionId === sess.id);
    const sessStrokesHere = strokes.filter((st) => st.sessionId === sess.id);
    const fallsInSessionRange = inRanges(bookId, pg);
    if (sessPinsHere.length || sessStrokesHere.length || (fallsInSessionRange && (pins.length || strokes.length || maskCount))) {
      const entry = addOrUpdate(bookId, pg, bookId === "book_quran" ? "tahfidz" : "tahsin");
      if (entry) {
        entry.pinCount = pins.length;
        entry.strokeCount = strokes.length;
        entry.maskCount = maskCount;
      }
    }
  }

  // Also backfill counts on seeded module pages
  for (const entry of map.values()) {
    const data = ann[getAnnotationKey(studentId, entry.bookId, entry.page)];
    if (data) {
      entry.pinCount = (data.pins || []).length;
      entry.strokeCount = (data.strokes || []).length;
      entry.maskCount = (data.wordMask || []).length + (data.blurRegions || []).length;
    }
  }

  return [...map.values()].sort((a, b) => {
    if (a.mode !== b.mode) return a.mode === "tahsin" ? -1 : 1;
    return a.page - b.page;
  });
}

function openSessionPageAnnotatorModal({ studentId, bookId, page, mode, sessionId, onDone }) {
  let doneCalled = false;
  const finish = () => {
    if (doneCalled) return;
    doneCalled = true;
    onDone?.();
  };
  openModal({
    title: `${icon("bookOpen")} Review &amp; Edit Pin — ${esc(formatSessionPageLabel(bookId, page))}`,
    wide: true,
    onClose: finish,
    bodyHtml: `<div id="modal-session-annotator"></div>`,
    footerHtml: `<button type="button" class="btn btn-primary" id="modal-annotator-done">${icon("check")} Selesai &amp; Perbarui Daftar Pin</button>`,
    onMount: (root, close) => {
      const host = root.querySelector("#modal-session-annotator");
      mountInteractiveReader(host, {
        studentId,
        bookId,
        page,
        mode: mode || (bookId === "book_quran" ? "tahfidz" : "tahsin"),
        editable: true,
        sessionId,
        allowBookSwitch: false,
      });
      root.querySelector("#modal-annotator-done")?.addEventListener("click", () => {
        host.disposeReader?.();
        close();
        finish();
      });
    },
  });
}

function openQuickEditPinTemplatesModal(studentId, pin, onSaved) {
  if (!pin) return;
  const catOrder = { jali: 0, khafi: 1, lazim: 2 };
  const ordered = () => [...getState().errorTemplates].sort((a, b) => (catOrder[a.category] ?? 9) - (catOrder[b.category] ?? 9));
  const selectedIds = new Set(
    getPinErrors(pin)
      .map((e) => e.templateId)
      .filter((id) => getState().errorTemplates.some((t) => t.id === id))
  );
  const renderChips = () =>
    ordered()
      .map(
        (t) => `<button type="button" class="tag-chip ${esc(t.category)} ${selectedIds.has(t.id) ? "selected" : ""}" data-qedit-tpl="${esc(t.id)}">${selectedIds.has(t.id) ? "✓ " : "+ "}${esc(t.label)}</button>`
      )
      .join("");

  openModal({
    title: `${icon("pen")} Edit Template &amp; Catatan Pin`,
    wide: true,
    bodyHtml: `
      <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:10px;">
        ${esc(formatSessionPageLabel(pin.bookId, pin.page))}
      </div>
      <div class="form-group">
        <label class="form-label">Template Kesalahan (<span id="qedit-pin-cnt">${selectedIds.size}</span>)</label>
        <div class="quick-tags" id="qedit-pin-chips">${renderChips()}</div>
      </div>
      <div class="form-group">
        <label class="form-label" for="qedit-pin-note">Catatan Perbaikan</label>
        <textarea id="qedit-pin-note" class="textarea" rows="3" placeholder="Tuliskan catatan perbaikan bacaan...">${esc(pin.note || "")}</textarea>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qedit-pin-cancel">Batal</button>
      <button type="button" class="btn btn-primary" id="qedit-pin-save">${icon("check")} Simpan Perubahan Pin</button>
    `,
    onMount: (root, close) => {
      const bind = () => {
        root.querySelectorAll("[data-qedit-tpl]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.dataset.qeditTpl;
            if (selectedIds.has(id)) selectedIds.delete(id);
            else selectedIds.add(id);
            root.querySelector("#qedit-pin-cnt").textContent = String(selectedIds.size);
            root.querySelector("#qedit-pin-chips").innerHTML = renderChips();
            bind();
          });
        });
      };
      bind();
      root.querySelector("#qedit-pin-cancel")?.addEventListener("click", close);
      root.querySelector("#qedit-pin-save")?.addEventListener("click", () => {
        const noteVal = root.querySelector("#qedit-pin-note")?.value.trim() || "";
        const allTpls = getState().errorTemplates;
        const errs = [...selectedIds]
          .map((id) => allTpls.find((t) => t.id === id))
          .filter(Boolean)
          .map((t) => ({ category: t.category, templateId: t.id, templateLabel: t.label, tip: t.tip }));
        const key = getAnnotationKey(studentId, pin.bookId, pin.page);
        let snap = null;
        updateStateQuiet((st) => {
          const target = st.annotations[key]?.pins?.find((x) => x.id === pin.id);
          if (target) {
            if (errs.length) target.errors = errs;
            target.note = noteVal;
            snap = st.annotations[key];
          }
        });
        if (snap) saveAnnotationToDrive(studentId, pin.bookId, pin.page, snap);
        close();
        showToast("Template & catatan pin diperbarui.");
        onSaved?.();
      });
    },
  });
}

function renderStep5Evaluation(container, active, setStep) {
  const grades = GRADE_OPTIONS;
  const student = getUserById(active.studentId);
  const allStudentPins = getStudentAllPins(active.studentId);
  const sessionPins = allStudentPins.filter((p) => p.sessionId === active.id);
  const errSummary = summarizePinErrors(sessionPins);

  // Previous session comparison for contextual appreciation!
  const prevSessions = getStudentSessions(active.studentId);
  const prevSession = prevSessions[0] || null;
  const prevPins = prevSession ? allStudentPins.filter((p) => p.sessionId === prevSession.id) : [];
  const prevSummary = summarizePinErrors(prevPins);

  const rec = computeSessionRecommendation({
    currentPins: sessionPins,
    modeType: active.modeType,
    tahsinGrade: active.modules.tahsin?.grade,
    tahfidzGrade: active.modules.tahfidz?.grade,
  });

  const autoAppreciation = generateContextualAppreciation({
    student,
    currentPins: sessionPins,
    previousSession: prevSession,
    previousPins: prevPins,
  });

  const appreciationText = active.appreciationEdited && active.appreciation ? active.appreciation : autoAppreciation;
  if (!active.appreciationEdited) {
    updateStateQuiet((st) => {
      if (st.activeSession) st.activeSession.appreciation = autoAppreciation;
    });
  }

  container.innerHTML = `
    <div class="stack">
      <!-- Smart System Recommendation Card -->
      <div class="recommendation-box ${rec.action}">
        <div class="row-between" style="margin-bottom:8px;">
          <div class="row" style="gap:8px;">
            <span class="badge ${rec.badgeClass}">${icon("sparkles")} ${esc(rec.title)}</span>
            <span class="badge badge-neutral">
              Sesi ini: ${errSummary.jali} Jali • ${errSummary.khafi} Khafi • ${errSummary.lazim} Lazim
              ${prevSession ? ` (Pertemuan lalu: ${prevSummary.total} catatan)` : ""}
            </span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-apply-rec">
            ${icon("check")} Terapkan Saran Sistem
          </button>
        </div>
        <p style="margin:0; font-size:13px; color:var(--text);">${esc(rec.reason)}</p>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Tahap 7: Evaluasi, Keputusan Lanjut &amp; Apresiasi Siswa</h3>
            <p class="card-subtitle">Tentukan predikat, sesuaikan apresiasi otomatis yang relevan dengan pertemuan sebelumnya, dan tambahkan pesan suara opsional.</p>
          </div>
        </div>
        <div class="card-body">
          <div class="grid-2" style="margin-bottom:16px;">
            ${
              selectedModules(active).includes("tahsin")
                ? (() => {
                    const tm = active.modules.tahsin;
                    const tNextText = lessonTarget(tm,true).text;
                    const tRepeatText = `Mengulang ${tm.rangeLabel}`;
                    return `<div style="padding:15px; border:1px solid var(--border); border-radius:12px; background:var(--surface-subtle);">
                     <span class="badge badge-success" style="margin-bottom:10px;">Penilaian Tahsin</span>
                     <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:10px;">Batas Simakan: <strong>${esc(tm.rangeLabel)}</strong></div>
                     <div class="form-row">
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label">Predikat Tahsin (Min. Maqbul untuk Lanjut)</label>
                         <select class="select" id="eval-tahsin-grade">
                           ${grades
                             .map((g) => `<option value="${g}" ${tm.grade === g ? "selected" : ""}>${g}</option>`)
                             .join("")}
                         </select>
                       </div>
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label">Keputusan Sesi Berikutnya</label>
                         <select class="select" id="eval-tahsin-pass">
                           <option value="1" ${tm.passed ? "selected" : ""}>${esc(tNextText)}</option>
                           <option value="0" ${!tm.passed ? "selected" : ""}>${esc(tRepeatText)}</option>
                         </select>
                       </div>
                     </div>
                   </div>`;
                  })()
                : ""
            }
            ${
              selectedModules(active).includes("tahfidz")
                ? (() => {
                    const hm = active.modules.tahfidz;
                    const hNextText = lessonTarget(hm,true).text;
                    return `<div style="padding:15px; border:1px solid var(--border); border-radius:12px; background:var(--surface-gold);">
                     <span class="badge badge-gold" style="margin-bottom:10px;">Penilaian Tahfidz</span>
                     <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:10px;">Batas Simakan: <strong>${esc(hm.rangeLabel)}</strong></div>
                     <div class="form-row">
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label">Predikat Tahfidz (Min. Maqbul untuk Lanjut)</label>
                         <select class="select" id="eval-tahfidz-grade">
                           ${grades
                             .map((g) => `<option value="${g}" ${hm.grade === g ? "selected" : ""}>${g}</option>`)
                             .join("")}
                         </select>
                       </div>
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label">Keputusan Sesi Berikutnya</label>
                         <select class="select" id="eval-tahfidz-pass">
                           <option value="1" ${hm.passed ? "selected" : ""}>${esc(hNextText)}</option>
                           <option value="0" ${!hm.passed ? "selected" : ""}>Mengulang ${esc(hm.rangeLabel)}</option>
                         </select>
                       </div>
                     </div>
                   </div>`;
                  })()
                : ""
            }
          </div>

          <!-- Contextual Auto-Generated Appreciation for Student -->
          <div class="appreciation-card" style="margin-bottom:16px;">
            <div class="row-between" style="margin-bottom:8px;">
              <label class="form-label" for="eval-appreciation" style="margin:0; color:#115344; display:flex; align-items:center; gap:6px;">
                ${icon("sparkles")} Apresiasi Otomatis untuk ${esc(student?.name || "Siswa")} (Relevan dengan Pertemuan Sebelumnya)
              </label>
              <button type="button" class="btn btn-soft btn-sm" id="btn-regen-appreciation">Buat Ulang Otomatis</button>
            </div>
            <textarea class="textarea" id="eval-appreciation" rows="3" style="background:#fff;">${esc(appreciationText)}</textarea>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Catatan Tambahan untuk Orang Tua / Wali</label>
              <textarea class="textarea" id="eval-note" rows="3" placeholder="Arahan pendampingan di rumah untuk orang tua...">${esc(active.teacherNote || "")}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Target Pertemuan Berikutnya</label>
              <textarea class="textarea" id="eval-target" rows="3" placeholder="Contoh: UMMI 3 Hal. 6 &amp; Ziyadah An-Naba' ayat 13–20">${esc(active.nextTarget || "")}</textarea>
            </div>
          </div>

          <div id="eval-session-player-slot" style="margin-bottom:16px;"></div>
          <div id="eval-pins-section" style="margin-bottom:18px;">
            <div class="row-between" style="margin-bottom:8px;">
              <label class="form-label" style="margin:0;">
                Pin Koreksi Sesi Ini (${sessionPins.length}) — Lihat Cuplikan, Dengarkan &amp; Tambah Catatan
              </label>
              <span style="font-size:11.5px; color:var(--text-muted);">Detail komentar boleh menyusul setelah Stop Sesi agar siswa tidak menunggu</span>
            </div>
            ${
              sessionPins.length === 0
                ? `<div style="padding:11px 14px; border:1px dashed var(--border-strong); border-radius:10px; font-size:12.5px; color:var(--text-muted);">
                     Tidak ada pin koreksi pada sesi ini.
                   </div>`
                : `<div class="stack" style="gap:10px;">
                     ${sessionPins
                       .map((p, idx) => {
                         const errs = getPinErrors(p);
                         const bk = getBookById(p.bookId);
                         return `
                           <div style="border:1px solid var(--border); border-radius:12px; padding:12px 14px; background:var(--surface-subtle);">
                             <div class="row-between" style="margin-bottom:8px; gap:8px; flex-wrap:wrap;">
                               <div class="row" style="gap:6px; flex-wrap:wrap;">
                                 <span class="badge badge-neutral" style="font-weight:800;">Pin #${idx + 1}</span>
                                 <span style="font-size:12px; color:var(--text-secondary);">${esc(bk.title)} • Hal. ${p.page}</span>
                                 ${errs
                                   .map((e) => {
                                     const cm = categoryMeta(e.category);
                                     return `<span class="badge ${cm.badgeClass}">${esc(e.templateLabel)}</span>`;
                                   })
                                   .join("")}
                               </div>
                               <div class="row" style="gap:6px;">
                                 ${typeof p.audioOffsetMs === "number"
                                   ? `<button type="button" class="btn btn-primary btn-sm" data-eval-seek-ms="${p.audioOffsetMs}">▶ Dengarkan (${formatAudioTime(p.audioOffsetMs)})</button>`
                                   : ""}
                                 <span style="font-size:11.5px; color:var(--text-muted);">${p.audioDataUrl ? "🎙️ Ada rekaman" : (typeof p.audioOffsetMs === "number" ? "Sinkron audio sesi" : "Belum ada suara")}</span>
                               </div>
                             </div>
                             ${p.snapshotDataUrl
                               ? `<img src="${p.snapshotDataUrl}" alt="Cuplikan ayat/huruf pin #${idx + 1}" style="max-width:260px; width:100%; border-radius:8px; border:1px solid var(--border); margin-bottom:8px; display:block;" />`
                               : ""}
                             <div class="form-group" style="margin-bottom:8px;">
                               <input
                                 type="text"
                                 class="input"
                                 data-eval-pin-note="${esc(p.id)}"
                                 data-pin-book="${esc(p.bookId)}"
                                 data-pin-page="${p.page}"
                                 value="${esc(p.note || "")}"
                                 placeholder="Tambah/edit catatan perbaikan sambil mendengarkan rekaman..."
                               />
                             </div>
                             <div data-eval-pin-voice="${esc(p.id)}" data-pin-book="${esc(p.bookId)}" data-pin-page="${p.page}"></div>
                           </div>`;
                       })
                       .join("")}
                   </div>`
            }
          </div>

          <div id="eval-voice-slot" style="margin-bottom:20px;"></div>

          <div class="row-between">
            <button type="button" class="btn btn-secondary" id="btn-step5-prev">${icon("chevronLeft")} Kembali ke Materi</button>
            <button type="button" class="btn btn-primary" id="btn-step5-next">
              Lanjut ke Penutupan ${icon("chevronRight")}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  // Bind inline pin detail note (debounced Drive sync) & voice recorder inside Evaluation step!
  let dirtyEvalForm = false;
  container.addEventListener("input", () => { dirtyEvalForm = true; }, { once: true });

  const pinSaveTimers = new Map();
  const pendingPinSnaps = new Map();
  const flushPendingPinSaves = () => {
    for (const [pinId, timerId] of pinSaveTimers.entries()) {
      clearTimeout(timerId);
      pinSaveTimers.delete(pinId);
    }
    for (const [pinId, meta] of pendingPinSnaps.entries()) {
      pendingPinSnaps.delete(pinId);
      saveAnnotationToDrive(active.studentId, meta.bookId, meta.page, meta.snap);
    }
  };

  container.querySelectorAll("[data-eval-open-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      flushPendingPinSaves();
      const [bId, pgStr, mode] = btn.dataset.evalOpenPage.split("::");
      openSessionPageAnnotatorModal({
        studentId: active.studentId,
        bookId: bId,
        page: Number(pgStr) || 1,
        mode: mode || (bId === "book_quran" ? "tahfidz" : "tahsin"),
        sessionId: active.id,
        onDone: () => {
          if (container.isConnected) renderStep5Evaluation(container, getState().activeSession || active, setStep);
        },
      });
    });
  });

  container.querySelectorAll("[data-eval-edit-pin-tpl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      flushPendingPinSaves();
      const pin = sessionPins.find((x) => x.id === btn.dataset.evalEditPinTpl);
      if (!pin) return;
      openQuickEditPinTemplatesModal(active.studentId, pin, () => {
        if (container.isConnected) renderStep5Evaluation(container, getState().activeSession || active, setStep);
      });
    });
  });

  container.querySelectorAll("[data-eval-del-pin]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!confirm("Hapus pin koreksi ini?")) return;
      const pinId = btn.dataset.evalDelPin;
      const bId = btn.dataset.pinBook;
      const pg = Number(btn.dataset.pinPage);
      const key = getAnnotationKey(active.studentId, bId, pg);
      let snap = null;
      updateStateQuiet((st) => {
        const entry = st.annotations[key];
        if (!entry) return;
        entry.pins = (entry.pins || []).filter((x) => x.id !== pinId);
        snap = entry;
      });
      if (snap) saveAnnotationToDrive(active.studentId, bId, pg, snap);
      showToast("Pin koreksi dihapus.");
      if (container.isConnected) renderStep5Evaluation(container, getState().activeSession || active, setStep);
    });
  });

  const beforePinCount = sessionPins.length;
  ensureAllStudentAnnotationsLoaded(active.studentId).then((ok) => {
    if (!ok || dirtyEvalForm || !container.isConnected || getState().activeSession?.currentStep !== 7) return;
    const afterPins = getSessionPinsFor(active.studentId, getState().activeSession || active);
    if (afterPins.length !== beforePinCount) {
      renderStep5Evaluation(container, getState().activeSession || active, setStep);
    }
  });

  container.querySelectorAll("[data-eval-pin-note]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const pinId = inp.dataset.evalPinNote;
      const bId = inp.dataset.pinBook;
      const pg = Number(inp.dataset.pinPage);
      const key = getAnnotationKey(active.studentId, bId, pg);
      let snap = null;
      updateStateQuiet((st) => {
        const target = st.annotations[key]?.pins?.find((x) => x.id === pinId);
        if (target) {
          target.note = inp.value;
          snap = st.annotations[key];
        }
      });
      if (snap) {
        pendingPinSnaps.set(pinId, { bookId: bId, page: pg, snap });
        const prev = pinSaveTimers.get(pinId);
        if (prev) clearTimeout(prev);
        pinSaveTimers.set(
          pinId,
          setTimeout(() => {
            pinSaveTimers.delete(pinId);
            const curMeta = pendingPinSnaps.get(pinId);
            if (!curMeta) return;
            pendingPinSnaps.delete(pinId);
            saveAnnotationToDrive(active.studentId, curMeta.bookId, curMeta.page, curMeta.snap);
          }, 600)
        );
      }
    });
  });

  container.querySelectorAll("[data-eval-pin-voice]").forEach(async (slot) => {
    const pinId = slot.dataset.evalPinVoice;
    const bId = slot.dataset.pinBook;
    const pg = Number(slot.dataset.pinPage);
    const pinObj = sessionPins.find((x) => x.id === pinId);
    const initialPinUrl = pinObj?.audioDataUrl
      || (pinObj?.audioFileId ? await resolveMediaDataUrl(active.studentId, pinObj.audioFileId, null) : null);
    if (!slot.isConnected) return;
    mountVoiceRecorder(slot, {
      initialUrl: initialPinUrl,
      label: "Rekam Contoh Bacaan untuk Pin Ini (Opsional)",
      onChange: (url) => {
        const key = getAnnotationKey(active.studentId, bId, pg);
        let snap = null;
        updateStateQuiet((st) => {
          const target = st.annotations[key]?.pins?.find((x) => x.id === pinId);
          if (target) {
            target.audioDataUrl = url;
            if (!url) target.audioFileId = "";
            snap = st.annotations[key];
          }
        });
        if (snap) saveAnnotationToDrive(active.studentId, bId, pg, snap);
        if (url && url.startsWith("data:")) {
          uploadAudioToDrive(active.studentId, `${pinId}.wav`, url).then((res) => {
            if (res?.ok && res.fileId) {
              let updatedSnap = null;
              updateStateQuiet((st) => {
                const target = st.annotations[key]?.pins?.find((x) => x.id === pinId);
                if (target) {
                  target.audioFileId = res.fileId;
                  updatedSnap = st.annotations[key];
                }
              });
              if (updatedSnap) saveAnnotationToDrive(active.studentId, bId, pg, updatedSnap);
            }
          }).catch((err) => console.warn("Gagal mengunggah suara pin:", err?.message || err));
        }
      },
    });
  });

  const evalPlayerSlot = container.querySelector("#eval-session-player-slot");
  let evalSessionPlayer = null;
  if (evalPlayerSlot) {
    (async () => {
      const recSt = getRecordingStatus();
      if (recSt.recording && recSt.sessionId === active.id) {
        await stopSessionRecording();
      }
      const manifest = await flushPendingAudioUploads(active.id);
      const playableUrl = manifest.length ? null : await getSessionPlayableDataUrl(active.id);
      updateStateQuiet((st) => {
        if (!st.activeSession || st.activeSession.id !== active.id) return;
        if (manifest.length) {
          st.activeSession.audioSegments = manifest;
        } else if (playableUrl) {
          st.activeSession.fullRecitationAudioUrl = playableUrl;
        }
      });
      if (!evalPlayerSlot.isConnected) return;
      evalSessionPlayer = await mountSessionAudioPlayer(evalPlayerSlot, {
        sessionId: active.id,
        studentId: active.studentId,
        sessionObj: getState().activeSession || active,
        pins: sessionPins,
        fallbackUrl: playableUrl || active.fullRecitationAudioUrl || null,
      });
      container.querySelectorAll("[data-eval-seek-ms]").forEach((btn) => {
        btn.addEventListener("click", () => {
          evalSessionPlayer?.seekToMs(Number(btn.dataset.evalSeekMs), 3000);
        });
      });
    })();
  }

  mountVoiceRecorder(container.querySelector("#eval-voice-slot"), {
    initialUrl: active.summaryAudioUrl,
    label: "Voice Note Ringkasan / Apresiasi Suara Sesi (Opsional)",
    onChange: (url) => {
      updateStateQuiet((st) => {
        if (st.activeSession) st.activeSession.summaryAudioUrl = url;
      });
    },
  });

  stepCleanupFn = () => {
    flushPendingPinSaves();
    evalSessionPlayer?.destroy?.();
    evalSessionPlayer = null;
  };

  const saveFields = (quiet = false) => {
    const tGrade = container.querySelector("#eval-tahsin-grade")?.value;
    const tPass = container.querySelector("#eval-tahsin-pass")?.value;
    const hGrade = container.querySelector("#eval-tahfidz-grade")?.value;
    const hPass = container.querySelector("#eval-tahfidz-pass")?.value;
    const appreciation = container.querySelector("#eval-appreciation")?.value.trim();
    const note = container.querySelector("#eval-note")?.value.trim();
    const target = container.querySelector("#eval-target")?.value.trim();

    const fn = quiet ? updateStateQuiet : updateState;
    fn((st) => {
      if (!st.activeSession) return;
      if (tGrade) {
        st.activeSession.modules.tahsin.grade = tGrade;
        if (!isGradePassing(tGrade)) st.activeSession.modules.tahsin.passed = false;
      }
      if (tPass !== undefined && (!tGrade || isGradePassing(tGrade))) {
        st.activeSession.modules.tahsin.passed = tPass === "1";
      }
      if (hGrade) {
        st.activeSession.modules.tahfidz.grade = hGrade;
        if (!isGradePassing(hGrade)) st.activeSession.modules.tahfidz.passed = false;
      }
      if (hPass !== undefined && (!hGrade || isGradePassing(hGrade))) {
        st.activeSession.modules.tahfidz.passed = hPass === "1";
      }
      st.activeSession.appreciation = appreciation || "";
      st.activeSession.teacherNote = note || "";
      st.activeSession.nextTarget = target || "";
    });
  };

  container.querySelector("#eval-appreciation")?.addEventListener("input", () => {
    updateStateQuiet((st) => {
      if (st.activeSession) st.activeSession.appreciationEdited = true;
    });
    saveFields(true);
  });

  container.querySelector("#btn-regen-appreciation")?.addEventListener("click", () => {
    const ta = container.querySelector("#eval-appreciation");
    if (ta) ta.value = autoAppreciation;
    updateStateQuiet((st) => {
      if (st.activeSession) {
        st.activeSession.appreciation = autoAppreciation;
        st.activeSession.appreciationEdited = false;
      }
    });
    showToast("Apresiasi kontekstual diperbarui otomatis.");
  });

  container.querySelector("#btn-apply-rec")?.addEventListener("click", () => {
    updateState((st) => {
      if (!st.activeSession) return;
      st.activeSession.modules.tahsin.passed = rec.suggestedPassed;
      st.activeSession.modules.tahfidz.passed = rec.suggestedPassed;
    });
    showToast("Keputusan lanjut/ulang disesuaikan dengan saran sistem.");
  });

  // Changing grade recalculates system recommendation live!
  ["#eval-tahsin-grade", "#eval-tahfidz-grade"].forEach((sel) => {
    container.querySelector(sel)?.addEventListener("change", () => saveFields(false));
  });

  ["#eval-note", "#eval-target", "#eval-tahsin-pass", "#eval-tahfidz-pass"].forEach((sel) => {
    container.querySelector(sel)?.addEventListener("input", () => saveFields(true));
    container.querySelector(sel)?.addEventListener("change", () => saveFields(true));
  });

  container.querySelector("#btn-step5-prev")?.addEventListener("click", () => {
    flushPendingPinSaves();
    saveFields(true);
    setStep(previousTeachingStep(active));
  });
  container.querySelector("#btn-step5-next")?.addEventListener("click", () => {
    flushPendingPinSaves();
    saveFields(true);
    setStep(8);
  });
}

function renderStep6Closing(container, active, setStep) {
  const sop = getState().sop;
  const khotmil = sop.khotmilPrayer;
  const closing = sop.closingPrayer;
  const student = getUserById(active.studentId);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Tahap 8: Penutupan, Bukti Sesi &amp; Stop Sesi</h3>
          <p class="card-subtitle">Tutup pembelajaran dengan Doa Khotmil Qur'an &amp; Kafaratul Majelis, lampirkan bukti screenshot video call, lalu terbitkan laporan.</p>
        </div>
      </div>
      <div class="card-body stack" style="gap:16px;">
        <div class="doa-card">
          <span class="badge badge-primary">${esc(khotmil.title)}</span>
          <div class="doa-arabic">${esc(khotmil.arabic)}</div>
          <p class="doa-latin">${esc(khotmil.latin)}</p>
          <p class="doa-meaning">"${esc(khotmil.meaning)}"</p>
        </div>

        <div class="doa-card" style="padding:20px 24px;">
          <span class="badge badge-gold">${esc(closing.title)}</span>
          <div class="doa-arabic" style="font-size:26px;">${esc(closing.arabic)}</div>
          <p class="doa-latin">${esc(closing.latin)}</p>
          <p class="doa-meaning">"${esc(closing.meaning)}"</p>
        </div>

        <!-- Video Call Screenshot / Proof Uploader -->
        <div id="step6-proof-slot"></div>

        <div class="row-between" style="padding:14px 16px; border:1px solid var(--border); border-radius:12px; background:var(--surface-subtle);">
          <div class="row" style="gap:8px;">
            <span class="badge badge-success">✓ Pembukaan &amp; Refleksi</span>
            <span class="badge badge-success">✓ Doa Pembuka</span>
            <span class="badge badge-success">✓ Materi (${esc(describeModules(active))})</span>
            <span class="badge badge-success">✓ Evaluasi &amp; Apresiasi</span>
            <span class="badge badge-success">✓ Doa Khotmil</span>
          </div>
          <span style="font-size:12.5px; color:var(--text-secondary);">Hasil akan diterbitkan ke dashboard <strong>${esc(student?.name || "")}</strong> &amp; Orang Tua.</span>
        </div>

        <div class="row-between">
          <button type="button" class="btn btn-secondary" id="btn-step6-prev">${icon("chevronLeft")} Kembali ke Evaluasi</button>
          <button type="button" class="btn btn-danger btn-lg" id="btn-stop-session">
            ${icon("stop")} Stop Sesi &amp; Terbitkan Laporan
          </button>
        </div>
      </div>
    </div>
  `;

  stepCleanupFn = mountProofUploader(container.querySelector("#step6-proof-slot"), {
    initialUrl: active.proofImageUrl || null,
    channel: active.meetingChannel || "Zoom",
    label: `Bukti Screenshot Video Call (${active.meetingChannel || "WA / Zoom / GMeet"})`,
    onChange: (url) => {
      updateStateQuiet((st) => {
        if (st.activeSession) st.activeSession.proofImageUrl = url;
      });
    },
  });

  container.querySelector("#btn-step6-prev")?.addEventListener("click", () => setStep(7));
  container.querySelector("#btn-stop-session")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;

    const s0 = getState();
    const cur0 = s0.activeSession;
    if (!cur0) {
      button.disabled = false;
      return;
    }

    if (getRecordingStatus().recording && getRecordingStatus().sessionId === cur0.id) {
      try { await stopSessionRecording(); } catch { /* ignore */ }
    }
    const manifest = await flushPendingAudioUploads(cur0.id).catch(() => []);
    const s = getState();
    const cur = s.activeSession;
    if (!cur || cur.id !== cur0.id) return;

    const mergedSegments = manifest.length
      ? manifest
      : (Array.isArray(cur.audioSegments) ? cur.audioSegments : []);
    const fallbackSingleAudio = mergedSegments.length
      ? null
      : (cur.fullRecitationAudioUrl || (await getSessionPlayableDataUrl(cur.id).catch(() => null)));

    const studentObj = getUserById(cur.studentId);
    const endedAt = new Date().toISOString();
    const durationSec = Math.max(30, Math.floor((Date.now() - new Date(cur.startedAt).getTime()) / 1000));
    const allPins = getStudentAllPins(cur.studentId);
    const sessionPins = allPins.filter((p) => p.sessionId === cur.id);
    const errSum = summarizePinErrors(sessionPins);

    const prevSession = getStudentSessions(cur.studentId)[0] || null;
    const prevPins = prevSession ? allPins.filter((p) => p.sessionId === prevSession.id) : [];

    const rec = computeSessionRecommendation({
      currentPins: sessionPins,
      modeType: cur.modeType,
      tahsinGrade: cur.modules.tahsin?.grade,
      tahfidzGrade: cur.modules.tahfidz?.grade,
    });

    const finalAppreciation =
      cur.appreciation ||
      generateContextualAppreciation({
        student: studentObj,
        currentPins: sessionPins,
        previousSession: prevSession,
        previousPins: prevPins,
      });

    const hasTahsin = selectedModules(cur).includes("tahsin");
    const hasTahfidz = selectedModules(cur).includes("tahfidz");

    const tahsinPassed =
      hasTahsin && Boolean(cur.modules.tahsin.passed) && isGradePassing(cur.modules.tahsin.grade);
    const tahfidzPassed =
      hasTahfidz && Boolean(cur.modules.tahfidz.passed) && isGradePassing(cur.modules.tahfidz.grade);

    const nextT = hasTahsin && lessonTarget(cur.modules.tahsin,tahsinPassed);
    const nextH = hasTahfidz && lessonTarget(cur.modules.tahfidz,tahfidzPassed);
    const completedSession = {
      id: cur.id,
      tajwidOral: cur.tajwidOral?.items.length || cur.tajwidOral?.note.trim()
        ? {...cur.tajwidOral, id: uid("oral"), sessionId: cur.id, teacherName: getCurrentUser().name,
           createdAt: endedAt, date: endedAt.slice(0, 10)}
        : null,
      studentId: cur.studentId,
      teacherId: cur.teacherId,
      date: endedAt.slice(0, 10),
      startedAt: cur.startedAt,
      endedAt,
      durationSec,
      meetingChannel: cur.meetingChannel || "Zoom",
      punctuality: cur.punctuality || calibratePunctuality(cur.studentId, cur.startedAt),
      modeType: cur.modeType,
      status: "COMPLETED",
      reflectionDone: Boolean(cur.reflectionDone),
      reflectionNote: cur.reflectionNote || "",
      sopCompleted: {
        opening: true,
        reflection: Boolean(cur.reflectionDone),
        openingPrayer: Boolean(cur.openingPrayerDone),
        khotmilPrayer: true,
        closingPrayer: true,
      },
      modules: {
        tahsin: hasTahsin
          ? {
              ...cur.modules.tahsin,
              passed: tahsinPassed,
              endPage: Number(cur.modules.tahsin.endPage || cur.modules.tahsin.page) || 1,
              nextPage: nextT.page,
            }
          : null,
        tahfidz: hasTahfidz
          ? {
              ...cur.modules.tahfidz,
              passed: tahfidzPassed,
              endPage: Number(cur.modules.tahfidz.endPage || cur.modules.tahfidz.page) || 1,
              nextPage: nextH.page,
            }
          : null,
      },
      errorSummary: { jali: errSum.jali, khafi: errSum.khafi, lazim: errSum.lazim },
      recommendation: {
        action: rec.action,
        title: rec.title,
        reason: rec.reason,
      },
      appreciation: finalAppreciation,
      teacherNote:
        cur.teacherNote ||
        "Alhamdulillah sesi berjalan lancar sesuai SOP. Silakan buka file PDF ber-anotasi untuk mengulang bagian bertanda pin.",
      nextTarget: cur.nextTarget || [
        nextT && `Tahsin: ${nextT.text}`,
        nextH && `Tahfidz: ${nextH.text}`,
      ].filter(Boolean).join(" | "),
      audioSegments: mergedSegments,
      fullRecitationAudioUrl: fallbackSingleAudio,
      summaryAudioUrl: cur.summaryAudioUrl || null,
      proofImageUrl: cur.proofImageUrl || null,
    };

    try {
      await stageArchive(completedSession);
    } catch {
      button.disabled = false;
      showToast("Arsip lokal gagal disimpan. Periksa akun dan ruang penyimpanan sebelum menutup sesi.");
      return;
    }
    if (getState().activeSession?.id !== cur.id) { void flushArchives(); return; }
    updateState((st) => {
      st.sessions.unshift(completedSession);
      const stu = st.users.find((u) => u.id === cur.studentId);
      if (stu && stu.progress) {
        if (hasTahsin) {
          const tm = cur.modules.tahsin;
          const bk = getBookById(tm.bookId);
          stu.progress.tahsin.bookId = tm.bookId;
          stu.progress.tahsin.jilid = tm.jilid || 1;
          stu.progress.tahsin.bookPage = tm.endBookPage || tm.bookPage || 1;
          stu.progress.tahsin.page = Number(tm.endPage || tm.page) || 1;
          stu.progress.tahsin.label = tm.rangeLabel || `${bk.title} Hal. ${stu.progress.tahsin.bookPage}`;
          stu.progress.tahsin.lastGrade = tm.grade;
          stu.progress.tahsin.lastPassed = tahsinPassed;
          stu.progress.tahsin.percent = Math.min(100, (stu.progress.tahsin.percent || 20) + (tahsinPassed ? 8 : 2));
          stu.progress.tahsin.nextTarget = cur.nextTarget || nextT.text;
        }
        if (hasTahfidz) {
          stu.progress.tahfidz.bookId = cur.modules.tahfidz.bookId;
          stu.progress.tahfidz.page = Number(cur.modules.tahfidz.page) || 1;
          stu.progress.tahfidz.surah = cur.modules.tahfidz.rangeLabel || stu.progress.tahfidz.surah;
          stu.progress.tahfidz.lastGrade = cur.modules.tahfidz.grade;
          stu.progress.tahfidz.lastPassed = tahfidzPassed;
          stu.progress.tahfidz.percent = Math.min(100, (stu.progress.tahfidz.percent || 20) + (tahfidzPassed ? 8 : 2));
          stu.progress.tahfidz.nextTarget = cur.nextTarget || nextH.text;
        }
      }
      if (completedSession.tajwidOral) {
        const progress = getStudentTajwidProgress(cur.studentId);
        progress.oralChecks.push(completedSession.tajwidOral);
        st.tajwidProgress ??= {};
        st.tajwidProgress[cur.studentId] = progress;
      }
      if (st.studentCheckIns) delete st.studentCheckIns[cur.studentId];
      st.activeSession = null;
      st.activeRoute = "dashboard";
    });

    if (completedSession.tajwidOral) syncTajwid(cur.studentId);
    showToast("Sesi selesai. Laporan tersimpan di perangkat dan menunggu konfirmasi server.");
    void flushArchives();
  });
}

async function openPostSessionDetailModal(sessionId) {
  const s0 = getState();
  const sess = s0.sessions.find((x) => x.id === sessionId);
  if (!sess) return;
  const student = getUserById(sess.studentId);

  await ensureAllStudentAnnotationsLoaded(sess.studentId).catch(() => {});
  const sessionPins = getSessionPinsFor(sess.studentId, sess);
  const sessionPages = getSessionAnnotatedPagesFor(sess.studentId, sess);

  let summaryAudio = await resolveMediaDataUrl(sess.studentId, sess.summaryAudioFileId, sess.summaryAudioUrl);
  let proofImage = await resolveMediaDataUrl(sess.studentId, sess.proofImageFileId, sess.proofImageUrl);
  let summaryAudioChanged = false;
  let proofImageChanged = false;
  const pinNotesDraft = {};
  const pinAudiosDraft = {};
  const pinAudioChanged = new Set();
  for (const p of sessionPins) {
    pinNotesDraft[p.id] = p.note || "";
    pinAudiosDraft[p.id] = p.audioDataUrl
      || (p.audioFileId ? await resolveMediaDataUrl(sess.studentId, p.audioFileId, null) : null);
  }

  const cleanups = [];
  let tornDown = false;
  let closeFn = null;
  const teardown = (shouldClose = false) => {
    if (!tornDown) {
      tornDown = true;
      cleanups.forEach((fn) => {
        try { fn && fn(); } catch { /* ignore */ }
      });
    }
    if (shouldClose && closeFn) closeFn();
  };

  closeFn = openModal({
    title: `${icon("pen")} Lengkapi Detail Komentar &amp; Rekaman — ${esc(student?.name || "")}`,
    wide: true,
    onClose: () => teardown(false),
    bodyHtml: `
      <div style="font-size:12.5px; color:var(--text-secondary); background:var(--surface-mint); border:1px solid #cce7de; padding:10px 12px; border-radius:10px; margin-bottom:14px;">
        <strong>Sesi ${formatDateId(sess.startedAt)} (${esc(sess.meetingChannel || "Zoom")})</strong> — Anda dapat melengkapi detail komentar per pin, rekaman suara, catatan orang tua, atau apresiasi dengan santai setelah sesi berakhir. Perubahan otomatis tampil di dashboard Siswa &amp; Wali.
      </div>

      <div id="post-sess-player-slot" style="margin-bottom:14px;"></div>

      ${
        sessionPages.length
          ? `<div style="border:1px solid var(--border); border-radius:10px; padding:10px 12px; background:#fff; margin-bottom:14px;">
               <div style="font-size:12px; font-weight:700; color:var(--primary); margin-bottom:6px;">${icon("bookOpen")} Buka &amp; Edit Pin di Mushaf / Buku Sesi Ini</div>
               <div class="row" style="gap:6px; flex-wrap:wrap;">
                 ${sessionPages
                   .map(
                     (pg) => `<button type="button" class="btn btn-secondary btn-sm" data-post-open-page="${esc(pg.bookId)}::${pg.page}::${esc(pg.mode)}">
                       ${pg.bookId === "book_quran" ? "🧠 Mushaf" : "📖 Tahsin"} Hal. ${pg.page} (${pg.pinCount} pin)
                     </button>`
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }

      <div class="form-group">
        <label class="form-label">1. Detail Komentar &amp; Rekaman Suara per Pin (${sessionPins.length} Pin)</label>
        ${
          sessionPins.length === 0
            ? `<div style="font-size:12.5px; color:var(--text-muted); padding:10px; border:1px dashed var(--border-strong); border-radius:9px;">Tidak ada pin koreksi pada sesi ini.</div>`
            : `<div class="stack" style="gap:10px;">
                 ${sessionPins
                   .map((p, idx) => {
                     const errs = getPinErrors(p);
                     const bk = getBookById(p.bookId);
                     return `
                       <div style="border:1px solid var(--border); border-radius:11px; padding:12px; background:var(--surface-subtle);">
                         <div class="row-between" style="gap:6px; margin-bottom:8px; flex-wrap:wrap;">
                           <div class="row" style="gap:6px; flex-wrap:wrap;">
                             <span class="badge badge-neutral" style="font-weight:800;">Pin #${idx + 1}</span>
                             <span style="font-size:12px; color:var(--text-secondary);">${esc(bk.title)} • Hal. ${p.page}</span>
                             ${errs
                               .map((e) => {
                                 const cm = categoryMeta(e.category);
                                 return `<span class="badge ${cm.badgeClass}">${esc(e.templateLabel)}</span>`;
                               })
                               .join("")}
                           </div>
                           ${typeof p.audioOffsetMs === "number"
                             ? `<button type="button" class="btn btn-primary btn-sm" data-post-seek-ms="${p.audioOffsetMs}">▶ Dengarkan (${formatAudioTime(p.audioOffsetMs)})</button>`
                             : ""}
                         </div>
                         ${p.snapshotDataUrl
                           ? `<img src="${p.snapshotDataUrl}" alt="Cuplikan ayat/huruf pin #${idx + 1}" style="max-width:260px; width:100%; border-radius:8px; border:1px solid var(--border); margin-bottom:8px; display:block;" />`
                           : ""}
                         <div class="form-group" style="margin-bottom:8px;">
                           <textarea class="textarea" rows="2" data-post-pin-note="${esc(p.id)}" placeholder="Lengkapi detail komentar perbaikan untuk siswa...">${esc(p.note || "")}</textarea>
                         </div>
                         <div data-post-pin-voice="${esc(p.id)}"></div>
                       </div>`;
                   })
                   .join("")}
               </div>`
        }
      </div>

      <div class="divider"></div>

      <div class="form-group">
        <label class="form-label">2. Apresiasi untuk Siswa</label>
        <textarea class="textarea" id="post-sess-appreciation" rows="2">${esc(sess.appreciation || "")}</textarea>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">3. Catatan untuk Orang Tua / Wali</label>
          <textarea class="textarea" id="post-sess-note" rows="2">${esc(sess.teacherNote || "")}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">4. Target Pertemuan Berikutnya</label>
          <textarea class="textarea" id="post-sess-target" rows="2">${esc(sess.nextTarget || "")}</textarea>
        </div>
      </div>
      <div id="post-sess-voice-slot" style="margin-bottom:12px;"></div>
      <div id="post-sess-proof-slot"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="post-sess-cancel">Tutup</button>
      <button type="button" class="btn btn-primary" id="post-sess-save">${icon("check")} Simpan Perubahan</button>
    `,
    onMount: (root) => {
      const playerSlot = root.querySelector("#post-sess-player-slot");
      let postPlayer = null;
      if (playerSlot) {
        mountSessionAudioPlayer(playerSlot, {
          sessionId: sess.id,
          studentId: sess.studentId,
          sessionObj: sess,
          pins: sessionPins,
          fallbackUrl: sess.fullRecitationAudioUrl || null,
        }).then((p) => {
          if (tornDown) {
            p?.destroy?.();
            return;
          }
          postPlayer = p;
          if (p) cleanups.push(() => p.destroy?.());
        }).catch(() => {});
      }

      root.querySelectorAll("[data-post-open-page]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const [bId, pgStr, mode] = btn.dataset.postOpenPage.split("::");
          teardown(true);
          openSessionPageAnnotatorModal({
            studentId: sess.studentId,
            bookId: bId,
            page: Number(pgStr) || 1,
            mode: mode || (bId === "book_quran" ? "tahfidz" : "tahsin"),
            sessionId: sess.id,
            onDone: () => openPostSessionDetailModal(sess.id),
          });
        });
      });

      root.querySelectorAll("[data-post-seek-ms]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const ms = Number(btn.dataset.postSeekMs);
          if (postPlayer) postPlayer.seekToMs(ms, 3000);
          else showToast("Rekaman sesi sedang dimuat atau belum tersedia.", "error");
        });
      });

      root.querySelectorAll("[data-post-pin-note]").forEach((ta) => {
        ta.addEventListener("input", () => {
          pinNotesDraft[ta.dataset.postPinNote] = ta.value;
        });
      });

      root.querySelectorAll("[data-post-pin-voice]").forEach((slot) => {
        const pinId = slot.dataset.postPinVoice;
        const stopFn = mountVoiceRecorder(slot, {
          initialUrl: pinAudiosDraft[pinId],
          label: "Rekaman Contoh Bacaan Pin (Opsional)",
          onChange: (url) => {
            pinAudiosDraft[pinId] = url;
            pinAudioChanged.add(pinId);
          },
        });
        cleanups.push(stopFn);
      });

      cleanups.push(
        mountVoiceRecorder(root.querySelector("#post-sess-voice-slot"), {
          initialUrl: summaryAudio,
          label: "Voice Note Ringkasan Sesi (Opsional)",
          onChange: (url) => {
            summaryAudio = url;
            summaryAudioChanged = true;
          },
        })
      );

      cleanups.push(
        mountProofUploader(root.querySelector("#post-sess-proof-slot"), {
          initialUrl: proofImage,
          channel: sess.meetingChannel || "Zoom",
          label: "Bukti Screenshot Video Call / Dokumentasi Sesi",
          onChange: (url) => {
            proofImage = url;
            proofImageChanged = true;
          },
        })
      );

      root.querySelector("#post-sess-cancel")?.addEventListener("click", () => teardown(true));
      root.querySelector("#post-sess-save")?.addEventListener("click", async (event) => {
        const newAppreciation = root.querySelector("#post-sess-appreciation")?.value.trim() || "";
        const newNote = root.querySelector("#post-sess-note")?.value.trim() || "";
        const newTarget = root.querySelector("#post-sess-target")?.value.trim() || "";

        const button = event.currentTarget;
        button.disabled = true;
        try {
          await stageArchive({
            ...sess,
            appreciation: newAppreciation,
            teacherNote: newNote,
            nextTarget: newTarget,
            fullRecitationAudioUrl: null,
            summaryAudioUrl: summaryAudioChanged ? summaryAudio : null,
            proofImageUrl: proofImageChanged ? proofImage : null,
          });
        } catch {
          button.disabled = false;
          showToast("Gagal menyimpan perubahan lokal. Periksa akun dan ruang penyimpanan.");
          return;
        }
        updateState((st) => {
          // Update each pin's note & voice note
          sessionPins.forEach((p) => {
            const key = getAnnotationKey(sess.studentId, p.bookId, p.page);
            const target = st.annotations[key]?.pins?.find((x) => x.id === p.id);
            if (target) {
              target.note = (pinNotesDraft[p.id] || "").trim();
              if (pinAudioChanged.has(p.id)) {
                target.audioDataUrl = pinAudiosDraft[p.id] || null;
                if (!target.audioDataUrl) target.audioFileId = "";
              }
              saveAnnotationToDrive(sess.studentId, p.bookId, p.page, st.annotations[key]);
              if (pinAudioChanged.has(p.id) && target.audioDataUrl && target.audioDataUrl.startsWith("data:")) {
                const savedBookId = p.bookId;
                const savedPage = p.page;
                const savedPinId = p.id;
                uploadAudioToDrive(sess.studentId, `${savedPinId}.wav`, target.audioDataUrl).then((res) => {
                  if (res?.ok && res.fileId) {
                    let updatedSnap = null;
                    updateStateQuiet((st2) => {
                      const t2 = st2.annotations[key]?.pins?.find((x) => x.id === savedPinId);
                      if (t2) {
                        t2.audioFileId = res.fileId;
                        updatedSnap = st2.annotations[key];
                      }
                    });
                    if (updatedSnap) saveAnnotationToDrive(sess.studentId, savedBookId, savedPage, updatedSnap);
                  }
                }).catch((err) => console.warn("Gagal mengunggah suara pin:", err?.message || err));
              }
            }
          });
          // Update session summary fields
          const targetSess = st.sessions.find((x) => x.id === sess.id);
          if (targetSess) {
            targetSess.appreciation = newAppreciation;
            targetSess.teacherNote = newNote;
            targetSess.nextTarget = newTarget;
            if (summaryAudioChanged) targetSess.summaryAudioUrl = summaryAudio;
            if (proofImageChanged) targetSess.proofImageUrl = proofImage;
          }
        });

        teardown(true);
        showToast("Perubahan laporan tersimpan di perangkat.");
        void flushArchives();
      });
    },
  });
}

function renderTeacherHistory(container, teacher) {
  const sessions = getState()
    .sessions.filter((x) => x.teacherId === teacher.id)
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("fileText")} Riwayat Sesi Mengajar</h3>
          <p class="card-subtitle">Guru dapat melengkapi detail komentar &amp; rekaman suara pin kapan saja setelah sesi berakhir.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Tanggal &amp; Media</th>
              <th>Siswa</th>
              <th>Mode</th>
              <th>Materi &amp; Keputusan</th>
              <th>Kesalahan</th>
              <th style="text-align:right;">Tindak Lanjut</th>
            </tr>
          </thead>
          <tbody>
            ${
              sessions.length === 0
                ? `<tr><td colspan="6" class="empty-state">Belum ada riwayat sesi.</td></tr>`
                : sessions
                    .map((sess) => {
                      const stu = getUserById(sess.studentId);
                      const sessPins = getStudentAllPins(sess.studentId).filter((p) => p.sessionId === sess.id);
                      const incompleteCount = sessPins.filter((p) => !p.note || !p.note.trim()).length;
                      return `
                        <tr>
                          <td>
                            <div style="font-weight:700;">${formatDateId(sess.startedAt)}</div>
                            <div style="font-size:12px; color:var(--text-muted);">${formatTimeId(sess.startedAt)} • ${Math.max(1, Math.round(sess.durationSec / 60))} mnt • ${esc(sess.meetingChannel || "Zoom")}</div>
                          </td>
                          <td style="font-weight:600;">${esc(stu?.name || "-")}</td>
                          <td>${modeBadge(sess.modeType)}</td>
                          <td>
                            ${
                              sess.modules.tahsin
                                ? `<div style="font-size:12.5px;"><strong>Tahsin:</strong> ${esc(sess.modules.tahsin.rangeLabel)} ${gradeBadge(sess.modules.tahsin.grade)} <span class="badge ${sess.modules.tahsin.passed ? "badge-success" : "badge-khafi"}">${sess.modules.tahsin.passed ? "Lanjut" : "Ulangi"}</span></div>`
                                : ""
                            }
                            ${
                              sess.modules.tahfidz
                                ? `<div style="font-size:12.5px; margin-top:4px;"><strong>Tahfidz:</strong> ${esc(sess.modules.tahfidz.rangeLabel)} ${gradeBadge(sess.modules.tahfidz.grade)} <span class="badge ${sess.modules.tahfidz.passed ? "badge-success" : "badge-khafi"}">${sess.modules.tahfidz.passed ? "Lanjut" : "Muraja'ah"}</span></div>`
                                : ""
                            }
                          </td>
                          <td>
                            <div class="row" style="gap:4px;">
                              <span class="badge badge-jali">${sess.errorSummary?.jali || 0}</span>
                              <span class="badge badge-khafi">${sess.errorSummary?.khafi || 0}</span>
                              <span class="badge badge-lazim">${sess.errorSummary?.lazim || 0}</span>
                            </div>
                            ${
                              incompleteCount > 0
                                ? `<div style="margin-top:4px;"><span class="badge badge-gold" style="font-size:10.5px;">${incompleteCount} pin belum ada detail</span></div>`
                                : ""
                            }
                          </td>
                          <td style="text-align:right;">
                            <div class="row" style="justify-content:flex-end; gap:6px;">
                              ${
                                sess.proofImageUrl || sess.proofImageFileId
                                  ? `<button type="button" class="btn btn-soft btn-sm" data-view-proof="${esc(sess.id)}" title="Lihat bukti screenshot video call">
                                       ${icon("image")} Bukti
                                     </button>`
                                  : ""
                              }
                              <button type="button" class="btn btn-secondary btn-sm" data-post-edit="${esc(sess.id)}">
                                ${icon("pen")} Lengkapi Detail / Suara
                              </button>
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

  container.querySelectorAll("[data-post-edit]").forEach((btn) => {
    btn.addEventListener("click", () => openPostSessionDetailModal(btn.dataset.postEdit));
  });

  container.querySelectorAll("[data-view-proof]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = sessions.find((x) => x.id === btn.dataset.viewProof);
      if (!target) return;
      const url = await resolveMediaDataUrl(target.studentId, target.proofImageFileId, target.proofImageUrl);
      if (url) {
        const stu = getUserById(target.studentId);
        openImageLightbox(
          url,
          `Bukti Video Call — ${stu?.name || ""} (${formatDateId(target.startedAt)})`
        );
      } else {
        showToast("Bukti screenshot belum tersedia di perangkat/server ini.", "error");
      }
    });
  });
}
