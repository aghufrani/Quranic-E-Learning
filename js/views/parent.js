// Parent / Wali Dashboard (Lightweight Post-Session Sync — NO Live Streaming Overhead)
// Multi-Child Switcher, Multi-Error Analytics, Appreciation & System Advice, Annotated PDF Viewer, Pin Directory, Printable Reports.
import { icon } from "../icons.js";
import {
  formatDateId,
  formatTimeId,
  getChildrenForParent,
  getBooksAvailableToStudents,
  getCurrentUser,
  getStudentAllPins,
  getStudentPunctualityStats,
  getStudentSchedule,
  getStudentSessions,
  getUserById,
  isBookAvailableToStudents,
  summarizePinErrors,
  updateState,
} from "../store.js";
import { ensureAllStudentAnnotationsLoaded } from "../api.js";
import { mountSessionAudioPlayer, resolveMediaDataUrl } from "../sessionAudio.js";
import { mountPinDirectory } from "../pinDirectory.js";
import { mountInteractiveReader } from "../reader.js?v=20270102b";
import { categoryMeta, esc, gradeBadge, modeBadge, openImageLightbox } from "../ui.js";

let selectedChildId = null;
let parentPdfCtx = null;
let parentPlayers = [];
let parentDirHandle = null;

function cleanupParentResources() {
  while (parentPlayers.length) {
    try { parentPlayers.pop()?.destroy?.(); } catch { /* ignore */ }
  }
  parentDirHandle?.destroy?.();
  parentDirHandle = null;
}

function availableChildBook(progress, category) {
  const saved = progress || {};
  if (saved.bookId && isBookAvailableToStudents(saved.bookId)) return saved;
  const fallback = getBooksAvailableToStudents().find((book) => book.category === category || book.category === "both");
  return fallback
    ? { ...saved, bookId: fallback.id, page: 1, label: `Mulai dari ${fallback.title}` }
    : { ...saved, bookId: null, page: 1, label: "Belum ada buku yang dibuka" };
}

import { renderPerformance } from "./tajwid.js";

export function renderParentView(container, route) {
  cleanupParentResources();
  const me = getCurrentUser();
  if (!me) return;

  const children = getChildrenForParent(me.id);
  if (children.length === 0) {
    container.innerHTML = `<div class="card"><div class="card-body empty-state">Belum ada data anak yang tertaut ke akun wali ini.</div></div>`;
    return;
  }

  if (!selectedChildId || !children.some((c) => c.id === selectedChildId)) {
    selectedChildId = children[0].id;
  }
  const child = children.find((c) => c.id === selectedChildId) || children[0];

  const childSwitcherHtml =
    children.length > 1
      ? `<div class="row-between no-print" style="margin-bottom:16px;">
           <div class="tabs">
             ${children
               .map(
                 (c) => `
                 <button type="button" class="tab-btn ${c.id === child.id ? "active" : ""}" data-pick-child="${esc(c.id)}">
                   ${esc(c.name)}
                 </button>`
               )
               .join("")}
           </div>
           <span style="font-size:12.5px; color:var(--text-muted);">Memantau hasil belajar <strong>${esc(child.name)}</strong> (${esc(child.className || "-")})</span>
         </div>`
      : "";

  container.innerHTML = `
    ${childSwitcherHtml}
    <div id="parent-route-body"></div>
  `;

  container.querySelectorAll("[data-pick-child]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedChildId = btn.dataset.pickChild;
      parentPdfCtx = null;
      renderParentView(container, route);
    });
  });

  const body = container.querySelector("#parent-route-body");
  if (route === "performance") return renderPerformance(container, children);
  if (route === "pdf") {
    renderParentPdfViewer(body, child);
  } else if (route === "reports") {
    renderParentReports(body, child);
  } else {
    renderParentDashboard(body, child);
  }
}

function renderParentDashboard(container, child) {
  const teacher = getUserById(child.teacherId);
  const sessions = getStudentSessions(child.id);
  const latest = sessions[0] || null;
  const pins = getStudentAllPins(child.id);
  const pStats = getStudentPunctualityStats(child.id);
  const sch = getStudentSchedule(child.id);
  const errSum = summarizePinErrors(pins);
  const totalErr = Math.max(1, errSum.total);

  const topErrors = [...errSum.byTemplate.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  container.innerHTML = `
    <div class="card" style="margin-bottom:18px; background:var(--surface-subtle);">
      <div class="card-body row-between" style="padding:12px 18px;">
        <div class="row" style="gap:10px;">
          <span class="badge badge-primary">Sinkron Pasca-Sesi • Ringan</span>
          <span class="badge ${pStats.rate >= 80 ? "badge-success" : "badge-khafi"}">Ketepatan Waktu: ${pStats.rate}%</span>
          <span style="font-size:12.5px; color:var(--text-secondary);">
            ${
              sch
                ? `Jadwal: <strong>${sch.type === "rutin" ? (sch.days || []).join(", ") : "Fleksibel"} ${esc(sch.startTime)}</strong> • `
                : ""
            }Laporan rinci, apresiasi, &amp; anotasi PDF otomatis tampil setelah guru mengakhiri sesi.
          </span>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-open-child-pdf">
          ${icon("bookOpen")} Buka PDF Ber-Anotasi
        </button>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:18px;">
      <div class="card">
        <div class="card-body">
          <div class="row-between" style="margin-bottom:8px;">
            <span class="badge badge-success">📖 Capaian Tahsin</span>
            ${gradeBadge(child.progress?.tahsin?.lastGrade)}
          </div>
          <div style="font-weight:800; font-size:17px; margin-bottom:6px;">${esc(child.progress?.tahsin?.label || "-")}</div>
          <div class="progress-track" style="margin-bottom:8px;">
            <div class="progress-fill" style="width:${child.progress?.tahsin?.percent || 0}%"></div>
          </div>
          <div style="font-size:12.5px; color:var(--text-secondary);">
            Target: ${esc(child.progress?.tahsin?.nextTarget || "-")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-body">
          <div class="row-between" style="margin-bottom:8px;">
            <span class="badge badge-gold">🧠 Capaian Tahfidz</span>
            ${gradeBadge(child.progress?.tahfidz?.lastGrade)}
          </div>
          <div style="font-weight:800; font-size:17px; margin-bottom:6px;">${esc(child.progress?.tahfidz?.surah || "-")}</div>
          <div class="progress-track" style="margin-bottom:8px;">
            <div class="progress-fill gold" style="width:${child.progress?.tahfidz?.percent || 0}%"></div>
          </div>
          <div style="font-size:12.5px; color:var(--text-secondary);">
            Target: ${esc(child.progress?.tahfidz?.nextTarget || "-")}
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("barChart")} Analitik Kesalahan Dominan</h3>
            <p class="card-subtitle">Menghitung seluruh kesalahan (termasuk multi-kesalahan dalam 1 pin).</p>
          </div>
          <span class="badge badge-neutral">${errSum.total} kesalahan (${pins.length} pin)</span>
        </div>
        <div class="card-body">
          <div class="stack" style="gap:12px; margin-bottom:18px;">
            <div>
              <div class="row-between" style="font-size:12.5px; margin-bottom:4px;">
                <span style="font-weight:700; color:var(--jali);">🔴 Lahn Jali (Kesalahan Berat)</span>
                <strong>${errSum.jali} (${Math.round((errSum.jali / totalErr) * 100)}%)</strong>
              </div>
              <div class="progress-track"><div class="progress-fill jali" style="width:${(errSum.jali / totalErr) * 100}%"></div></div>
            </div>
            <div>
              <div class="row-between" style="font-size:12.5px; margin-bottom:4px;">
                <span style="font-weight:700; color:var(--khafi);">🟠 Lahn Khafi (Hukum Tajwid)</span>
                <strong>${errSum.khafi} (${Math.round((errSum.khafi / totalErr) * 100)}%)</strong>
              </div>
              <div class="progress-track"><div class="progress-fill khafi" style="width:${(errSum.khafi / totalErr) * 100}%"></div></div>
            </div>
            <div>
              <div class="row-between" style="font-size:12.5px; margin-bottom:4px;">
                <span style="font-weight:700; color:var(--lazim);">🔵 Kesalahan Lazim &amp; Tahfidz</span>
                <strong>${errSum.lazim} (${Math.round((errSum.lazim / totalErr) * 100)}%)</strong>
              </div>
              <div class="progress-track"><div class="progress-fill lazim" style="width:${(errSum.lazim / totalErr) * 100}%"></div></div>
            </div>
          </div>

          <div class="form-label" style="margin-bottom:8px;">Pola Kesalahan Paling Sering:</div>
          ${
            topErrors.length === 0
              ? `<p style="font-size:12.5px; color:var(--text-muted); margin:0;">Belum ada catatan kesalahan.</p>`
              : `<div class="stack" style="gap:7px;">
                   ${topErrors
                     .map((item) => {
                       const cm = categoryMeta(item.category);
                       return `
                         <div class="row-between" style="padding:8px 11px; border:1px solid var(--border); border-radius:9px; background:var(--surface-subtle);">
                           <span style="font-size:12.5px; font-weight:600;">${esc(item.label)}</span>
                           <span class="badge ${cm.badgeClass}">${item.count}x</span>
                         </div>`;
                     })
                     .join("")}
                 </div>`
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon("fileText")} Ringkasan Sesi Terakhir</h3>
            <p class="card-subtitle">Guru pengampu: ${esc(teacher?.name || "-")}</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="btn-all-reports">Semua Laporan</button>
        </div>
        <div class="card-body">
          ${
            !latest
              ? `<div class="empty-state">Belum ada laporan sesi selesai.</div>`
              : `
                <div class="row-between" style="margin-bottom:10px;">
                  <div>
                    <div style="font-weight:800;">${formatDateId(latest.startedAt)}</div>
                    <div style="font-size:12px; color:var(--text-muted);">${formatTimeId(latest.startedAt)} • ${Math.max(1, Math.round((latest.durationSec || 0) / 60))} mnt • ${esc(latest.meetingChannel || "Zoom")}</div>
                  </div>
                  ${modeBadge(latest.modeType)}
                </div>

                ${
                  latest.appreciation
                    ? `<div class="appreciation-card" style="padding:11px 13px; margin-bottom:10px;">
                         <div style="font-size:11.5px; font-weight:700; color:#115344; margin-bottom:3px;">✨ Apresiasi untuk ${esc(child.name)}:</div>
                         <div style="font-size:12.5px; color:#15382e;">"${esc(latest.appreciation)}"</div>
                       </div>`
                    : ""
                }

                ${
                  latest.modules?.tahsin
                    ? `<div style="padding:9px 12px; background:var(--surface-subtle); border:1px solid var(--border); border-radius:9px; margin-bottom:8px; font-size:12.5px;">
                         <strong>Tahsin:</strong> ${esc(latest.modules.tahsin.rangeLabel)} ${gradeBadge(latest.modules.tahsin.grade)}
                         <span class="badge ${latest.modules.tahsin.passed ? "badge-success" : "badge-khafi"}">${latest.modules.tahsin.passed ? "Lanjut" : "Ulangi"}</span>
                       </div>`
                    : ""
                }
                ${
                  latest.modules?.tahfidz
                    ? `<div style="padding:9px 12px; background:var(--surface-gold); border:1px solid #ead8ad; border-radius:9px; margin-bottom:10px; font-size:12.5px;">
                         <strong>Tahfidz:</strong> ${esc(latest.modules.tahfidz.rangeLabel)} ${gradeBadge(latest.modules.tahfidz.grade)}
                         <span class="badge ${latest.modules.tahfidz.passed ? "badge-success" : "badge-khafi"}">${latest.modules.tahfidz.passed ? "Lanjut" : "Muraja'ah"}</span>
                       </div>`
                    : ""
                }
                <div style="font-size:13px; color:var(--text); line-height:1.55; margin-bottom:10px;">
                  <strong>Catatan Guru:</strong> ${esc(latest.teacherNote)}
                </div>
                <div id="parent-latest-full-audio" style="margin-bottom:8px;"></div>
                <div id="parent-latest-sum-audio" style="margin-bottom:8px;">
                  ${
                    latest.summaryAudioUrl
                      ? `<div class="audio-pill">
                           <span style="font-size:12px; font-weight:700; color:var(--primary);">Voice Note Guru:</span>
                           <audio controls preload="none" src="${latest.summaryAudioUrl}"></audio>
                         </div>`
                      : ""
                  }
                </div>
                <div id="parent-latest-proof-wrap" style="margin-bottom:12px;">
                  ${
                    latest.proofImageUrl
                      ? `<div class="proof-preview-row">
                           <img src="${latest.proofImageUrl}" alt="Bukti video call" class="proof-thumb" id="parent-latest-proof" title="Klik untuk memperbesar bukti sesi" />
                           <div style="font-size:12px; color:var(--text-secondary);">
                             <strong style="color:var(--text);">Bukti Video Call (${esc(latest.meetingChannel || "Daring")})</strong><br/>
                             Klik gambar untuk melihat ukuran penuh.
                           </div>
                         </div>`
                      : ""
                  }
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="btn-inspect-latest">
                  ${icon("bookOpen")} Buka PDF &amp; Anotasi Sesi Ini
                </button>
              `
          }
        </div>
      </div>
    </div>
  `;

  if (latest) {
    const fullSlot = container.querySelector("#parent-latest-full-audio");
    if (fullSlot && (latest.fullRecitationAudioUrl || latest.fullAudioFileId || latest.audioSegments?.length)) {
      const sessPins = pins.filter((p) => p.sessionId === latest.id);
      mountSessionAudioPlayer(fullSlot, {
        sessionId: latest.id,
        studentId: child.id,
        sessionObj: latest,
        pins: sessPins,
        fallbackUrl: latest.fullRecitationAudioUrl || null,
      }).then((p) => { if (p) parentPlayers.push(p); });
    }
    const sumSlot = container.querySelector("#parent-latest-sum-audio");
    if (sumSlot && !latest.summaryAudioUrl && latest.summaryAudioFileId) {
      resolveMediaDataUrl(child.id, latest.summaryAudioFileId, null).then((url) => {
        if (url && sumSlot.isConnected) {
          sumSlot.innerHTML = `<div class="audio-pill"><span style="font-size:12px; font-weight:700; color:var(--primary);">Voice Note Guru:</span><audio controls preload="none" src="${url}"></audio></div>`;
        }
      });
    }
    const proofWrap = container.querySelector("#parent-latest-proof-wrap");
    if (proofWrap && !latest.proofImageUrl && latest.proofImageFileId) {
      resolveMediaDataUrl(child.id, latest.proofImageFileId, null).then((url) => {
        if (url && proofWrap.isConnected) {
          latest.proofImageUrl = url;
          proofWrap.innerHTML = `<div class="proof-preview-row"><img src="${url}" alt="Bukti video call" class="proof-thumb" id="parent-latest-proof" title="Klik untuk memperbesar bukti sesi" /><div style="font-size:12px; color:var(--text-secondary);"><strong style="color:var(--text);">Bukti Video Call (${esc(latest.meetingChannel || "Daring")})</strong><br/>Klik gambar untuk melihat ukuran penuh.</div></div>`;
          proofWrap.querySelector("#parent-latest-proof")?.addEventListener("click", () => {
            openImageLightbox(url, `Bukti Sesi ${child.name} — ${formatDateId(latest.startedAt)} (${latest.meetingChannel || "Daring"})`);
          });
        }
      });
    }
  }

  ensureAllStudentAnnotationsLoaded(child.id).then((updated) => {
    if (updated && container.isConnected && getStudentAllPins(child.id).length !== pins.length) {
      renderParentDashboard(container, child);
    }
  });

  container.querySelector("#btn-open-child-pdf")?.addEventListener("click", () => {
    const fallback = availableChildBook(child.progress?.tahsin, "tahsin");
    parentPdfCtx = {
      bookId: fallback.bookId,
      page: fallback.page || 1,
      mode: "tahsin",
    };
    updateState((st) => {
      st.activeRoute = "pdf";
    });
  });

  container.querySelector("#btn-all-reports")?.addEventListener("click", () => {
    updateState((st) => {
      st.activeRoute = "reports";
    });
  });

  container.querySelector("#parent-latest-proof")?.addEventListener("click", () => {
    if (latest?.proofImageUrl) {
      openImageLightbox(
        latest.proofImageUrl,
        `Bukti Sesi ${child.name} — ${formatDateId(latest.startedAt)} (${latest.meetingChannel || "Daring"})`
      );
    }
  });

  container.querySelector("#btn-inspect-latest")?.addEventListener("click", () => {
    const mod = latest?.modules?.tahsin || latest?.modules?.tahfidz;
    const fallback = availableChildBook(mod || child.progress?.tahsin, latest?.modules?.tahsin ? "tahsin" : "both");
    parentPdfCtx = {
      bookId: fallback.bookId,
      page: mod?.page || fallback.page || 1,
      mode: latest?.modules?.tahsin ? "tahsin" : "tahfidz",
    };
    updateState((st) => {
      st.activeRoute = "pdf";
    });
  });
}

function renderParentPdfViewer(container, child) {
  const tahsin = availableChildBook(child.progress?.tahsin, "tahsin");
  const requestedBook = parentPdfCtx?.bookId || tahsin.bookId;
  const bookId = isBookAvailableToStudents(requestedBook) ? requestedBook : tahsin.bookId;
  const page = bookId === parentPdfCtx?.bookId ? parentPdfCtx?.page || 1 : tahsin.page || 1;
  const mode = parentPdfCtx?.mode || "tahsin";
  const initialSelectedPinId = parentPdfCtx?.selectedPinId || null;

  container.innerHTML = `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-body row-between" style="padding:12px 16px;">
        <div class="row" style="gap:10px;">
          <span class="badge badge-primary">Hasil Anotasi PDF</span>
          <span style="font-size:13px;">
            Menampilkan buku PDF sumber &amp; pin koreksi guru milik <strong>${esc(child.name)}</strong>. Klik pin bernomor di PDF atau daftar di bawah untuk membaca detail perbaikan &amp; memutar suara guru.
          </span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-pdf-back">${icon("chevronLeft")} Kembali</button>
      </div>
    </div>

    <div id="parent-pin-directory"></div>

    ${bookId ? `<div id="parent-reader-mount"></div>` : `<div class="card"><div class="card-body empty-state">Admin belum membuka akses buku untuk siswa.</div></div>`}
  `;

  container.querySelector("#btn-pdf-back")?.addEventListener("click", () => {
    updateState((st) => {
      st.activeRoute = "dashboard";
    });
  });

  let readerApi = null;
  if (bookId) {
    readerApi = mountInteractiveReader(container.querySelector("#parent-reader-mount"), {
      studentId: child.id,
      bookId,
      page,
      mode,
      editable: false,
      allowBookSwitch: true,
      initialSelectedPinId,
      onContextChange: (ctx) => {
        parentPdfCtx = { ...parentPdfCtx, ...ctx };
      },
    });
  }

  parentDirHandle = mountPinDirectory(container.querySelector("#parent-pin-directory"), {
    studentId: child.id,
    onlyAvailableBooks: true,
    defaultOpen: false,
    title: `Daftar Seluruh Pin & Catatan Guru — ${child.name}`,
    onJumpToPin: ({ pinId, bookId: bId, page: pg }) => {
      if (!isBookAvailableToStudents(bId)) return;
      parentPdfCtx = { bookId: bId, page: pg, mode: bId === "book_quran" ? "tahfidz" : "tahsin", selectedPinId: pinId };
      if (readerApi?.setContext) {
        readerApi.setContext(bId, pg, parentPdfCtx.mode);
        readerApi.selectPin?.(pinId);
        container.querySelector("#parent-reader-mount")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        renderParentPdfViewer(container, child);
      }
    },
  });

  ensureAllStudentAnnotationsLoaded(child.id).then((updated) => {
    if (updated && container.isConnected) parentDirHandle?.refresh?.();
  });
}

function renderParentReports(container, child) {
  const sessions = getStudentSessions(child.id);
  const teacher = getUserById(child.teacherId);
  const allPins = getStudentAllPins(child.id);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon("fileText")} Laporan Rinci Perkembangan — ${esc(child.name)}</h3>
          <p class="card-subtitle">${esc(child.className || "-")} • Guru: ${esc(teacher?.name || "-")}</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm no-print" id="btn-print-report">
          ${icon("printer")} Cetak / Simpan PDF
        </button>
      </div>
      <div class="card-body stack" style="gap:14px;">
        ${
          sessions.length === 0
            ? `<div class="empty-state">Belum ada sesi yang selesai untuk anak ini.</div>`
            : sessions
                .map(
                  (sess) => `
                  <div style="border:1px solid var(--border); border-radius:14px; padding:16px 18px; background:var(--surface);">
                    <div class="row-between" style="margin-bottom:10px;">
                      <div>
                        <div style="font-weight:800; font-size:15px;">${formatDateId(sess.startedAt)} (${formatTimeId(sess.startedAt)} – ${formatTimeId(sess.endedAt)})</div>
                        <div style="font-size:12px; color:var(--text-muted);">Durasi ${Math.max(1, Math.round((sess.durationSec || 0) / 60))} mnt • Media: ${esc(sess.meetingChannel || "Zoom")} • SOP Pembukaan, Doa &amp; Khotmil Qur'an Terlaksana</div>
                      </div>
                      <div class="row" style="gap:6px;">
                        ${
                          sess.punctuality
                            ? `<span class="badge ${sess.punctuality.status === "terlambat" ? "badge-khafi" : "badge-success"}">${sess.punctuality.status === "terlambat" ? `Telat ${sess.punctuality.lateMinutes} mnt` : "Tepat Waktu"}</span>`
                            : ""
                        }
                        ${modeBadge(sess.modeType)}
                        <span class="badge badge-jali">${sess.errorSummary?.jali || 0} Jali</span>
                        <span class="badge badge-khafi">${sess.errorSummary?.khafi || 0} Khafi</span>
                        <span class="badge badge-lazim">${sess.errorSummary?.lazim || 0} Lazim</span>
                      </div>
                    </div>

                    ${
                      sess.appreciation
                        ? `<div class="appreciation-card" style="padding:10px 13px; margin-bottom:12px;">
                             <strong style="font-size:12px; color:#115344;">✨ Apresiasi Siswa:</strong>
                             <span style="font-size:12.5px; color:#15382e;"> "${esc(sess.appreciation)}"</span>
                           </div>`
                        : ""
                    }

                    <div class="grid-2" style="margin-bottom:12px;">
                      ${
                        sess.modules?.tahsin
                          ? `<div style="padding:10px 12px; border-radius:10px; background:var(--surface-subtle); border:1px solid var(--border);">
                               <div class="row-between" style="margin-bottom:4px;">
                                 <strong style="font-size:12.5px; color:var(--primary);">📖 Modul Tahsin</strong>
                                 <div class="row" style="gap:5px;">
                                   ${gradeBadge(sess.modules.tahsin.grade)}
                                   <span class="badge ${sess.modules.tahsin.passed ? "badge-success" : "badge-khafi"}">${sess.modules.tahsin.passed ? "Lanjut" : "Ulangi"}</span>
                                 </div>
                               </div>
                               <div style="font-size:13px;">${esc(sess.modules.tahsin.rangeLabel)}</div>
                             </div>`
                          : ""
                      }
                      ${
                        sess.modules?.tahfidz
                          ? `<div style="padding:10px 12px; border-radius:10px; background:var(--surface-gold); border:1px solid #ead8ad;">
                               <div class="row-between" style="margin-bottom:4px;">
                                 <strong style="font-size:12.5px; color:var(--gold);">🧠 Modul Tahfidz</strong>
                                 <div class="row" style="gap:5px;">
                                   ${gradeBadge(sess.modules.tahfidz.grade)}
                                   <span class="badge ${sess.modules.tahfidz.passed ? "badge-success" : "badge-khafi"}">${sess.modules.tahfidz.passed ? "Lanjut" : "Muraja'ah"}</span>
                                 </div>
                               </div>
                               <div style="font-size:13px;">${esc(sess.modules.tahfidz.rangeLabel)}</div>
                             </div>`
                          : ""
                      }
                    </div>

                    ${
                      sess.recommendation
                        ? `<div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:8px;">
                             <strong>Rekomendasi Sistem:</strong> ${esc(sess.recommendation.title)} — ${esc(sess.recommendation.reason)}
                           </div>`
                        : ""
                    }
                    <div style="font-size:13px; margin-bottom:8px;">
                      <strong>Catatan Guru:</strong> ${esc(sess.teacherNote)}
                    </div>
                    <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:10px;">
                      <strong>Target Pertemuan Berikutnya:</strong> ${esc(sess.nextTarget)}
                    </div>
                    <div data-rep-full-audio="${esc(sess.id)}" style="margin-bottom:8px;"></div>
                    <div data-rep-sum-audio="${esc(sess.id)}" style="margin-bottom:8px;">
                      ${
                        sess.summaryAudioUrl
                          ? `<div class="audio-pill">
                               <span style="font-size:12px; font-weight:600; color:var(--primary);">Voice Note Guru:</span>
                               <audio controls preload="none" src="${sess.summaryAudioUrl}"></audio>
                             </div>`
                          : ""
                      }
                    </div>
                    <div data-rep-proof="${esc(sess.id)}" style="margin-bottom:12px;">
                      ${
                        sess.proofImageUrl
                          ? `<div class="proof-preview-row">
                               <img src="${sess.proofImageUrl}" alt="Bukti video call" class="proof-thumb" data-parent-proof="${esc(sess.id)}" title="Klik untuk perbesar" />
                               <div style="font-size:12px; color:var(--text-secondary);">
                                 <strong style="color:var(--text);">Bukti Dokumentasi Video Call (${esc(sess.meetingChannel || "Daring")})</strong><br/>
                                 Terlampir sebagai bukti kehadiran &amp; pembelajaran. Klik untuk memperbesar.
                               </div>
                             </div>`
                          : ""
                      }
                    </div>
                    <div class="row no-print">
                      ${
                        sess.modules?.tahsin
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-open-ann-book="${esc(sess.modules.tahsin.bookId)}" data-open-ann-page="${sess.modules.tahsin.page}" data-open-ann-mode="tahsin">
                               ${icon("bookOpen")} Buka PDF Anotasi Tahsin
                             </button>`
                          : ""
                      }
                      ${
                        sess.modules?.tahfidz
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-open-ann-book="${esc(sess.modules.tahfidz.bookId)}" data-open-ann-page="${sess.modules.tahfidz.page}" data-open-ann-mode="tahfidz">
                               ${icon("bookOpen")} Buka PDF Anotasi Tahfidz
                             </button>`
                          : ""
                      }
                    </div>
                  </div>`
                )
                .join("")
        }
      </div>
    </div>
  `;

  ensureAllStudentAnnotationsLoaded(child.id).catch(() => {});

  sessions.forEach((sess) => {
    const fullSlot = container.querySelector(`[data-rep-full-audio="${CSS.escape(sess.id)}"]`);
    if (fullSlot && (sess.fullRecitationAudioUrl || sess.fullAudioFileId || sess.audioSegments?.length)) {
      const sessPins = allPins.filter((p) => p.sessionId === sess.id);
      mountSessionAudioPlayer(fullSlot, {
        sessionId: sess.id,
        studentId: child.id,
        sessionObj: sess,
        pins: sessPins,
        fallbackUrl: sess.fullRecitationAudioUrl || null,
      }).then((p) => { if (p) parentPlayers.push(p); });
    }
    const sumSlot = container.querySelector(`[data-rep-sum-audio="${CSS.escape(sess.id)}"]`);
    if (sumSlot && !sess.summaryAudioUrl && sess.summaryAudioFileId) {
      resolveMediaDataUrl(child.id, sess.summaryAudioFileId, null).then((url) => {
        if (url && sumSlot.isConnected) {
          sumSlot.innerHTML = `<div class="audio-pill"><span style="font-size:12px; font-weight:600; color:var(--primary);">Voice Note Guru:</span><audio controls preload="none" src="${url}"></audio></div>`;
        }
      });
    }
    const proofSlot = container.querySelector(`[data-rep-proof="${CSS.escape(sess.id)}"]`);
    if (proofSlot && !sess.proofImageUrl && sess.proofImageFileId) {
      resolveMediaDataUrl(child.id, sess.proofImageFileId, null).then((url) => {
        if (url && proofSlot.isConnected) {
          sess.proofImageUrl = url;
          proofSlot.innerHTML = `<div class="proof-preview-row"><img src="${url}" alt="Bukti video call" class="proof-thumb" data-parent-proof="${esc(sess.id)}" title="Klik untuk perbesar" /><div style="font-size:12px; color:var(--text-secondary);"><strong style="color:var(--text);">Bukti Dokumentasi Video Call (${esc(sess.meetingChannel || "Daring")})</strong><br/>Terlampir sebagai bukti kehadiran &amp; pembelajaran. Klik untuk memperbesar.</div></div>`;
          proofSlot.querySelector("[data-parent-proof]")?.addEventListener("click", () => {
            openImageLightbox(url, `Bukti Sesi ${child.name} — ${formatDateId(sess.startedAt)} (${sess.meetingChannel || "Daring"})`);
          });
        }
      });
    }
  });

  container.querySelector("#btn-print-report")?.addEventListener("click", () => {
    window.print();
  });

  container.querySelectorAll("[data-parent-proof]").forEach((img) => {
    img.addEventListener("click", () => {
      const target = sessions.find((x) => x.id === img.dataset.parentProof);
      if (target && target.proofImageUrl) {
        openImageLightbox(
          target.proofImageUrl,
          `Bukti Sesi ${child.name} — ${formatDateId(target.startedAt)} (${target.meetingChannel || "Daring"})`
        );
      }
    });
  });

  container.querySelectorAll("[data-open-ann-book]").forEach((btn) => {
    btn.addEventListener("click", () => {
      parentPdfCtx = {
        bookId: btn.dataset.openAnnBook,
        page: Number(btn.dataset.openAnnPage || 1),
        mode: btn.dataset.openAnnMode || "tahsin",
      };
      updateState((st) => {
        st.activeRoute = "pdf";
      });
    });
  });
}
