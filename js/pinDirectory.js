// Shared Filterable Directory of All Pins, Voice Notes, Teacher Notes & Session Recordings
import { icon } from "./icons.js";
import {
  formatDateId,
  formatTimeId,
  getBookById,
  getPinErrors,
  getState,
  getStudentAllPins,
  getStudentSessions,
  isBookAvailableToStudents,
} from "./store.js";
import { pageRange, getSurahByNum } from "./quranData.js";
import { formatAudioTime, mountSessionAudioPlayer, playSessionAudioAt, resolveMediaDataUrl } from "./sessionAudio.js";
import { categoryMeta, esc, gradeBadge, modeBadge, showToast } from "./ui.js";

function pinLocationLabel(pin) {
  const bk = getBookById(pin.bookId);
  if (pin.bookId === "book_quran") {
    try {
      const r = pageRange(pin.page);
      const s = getSurahByNum(r.firstSurah);
      return `${bk.title} • Hal. ${pin.page} (QS. ${s.name} ${r.firstAyah}–${r.lastAyah})`;
    } catch { /* fallback */ }
  }
  return `${bk.title} • Hal. ${pin.page}`;
}

export function mountPinDirectory(
  container,
  {
    studentId,
    onlyAvailableBooks = true,
    defaultOpen = true,
    onJumpToPin = null,
    title = "Daftar Seluruh Pin, Voice Note & Catatan Guru",
  } = {}
) {
  if (!container || !studentId) return () => {};
  let filter = "all"; // all | jali | khafi | lazim | sessions
  let query = "";
  const mountedPlayers = [];

  const cleanupPlayers = () => {
    while (mountedPlayers.length) {
      try { mountedPlayers.pop()?.destroy?.(); } catch { /* ignore */ }
    }
  };

  function getFilteredPins() {
    let pins = getStudentAllPins(studentId);
    if (onlyAvailableBooks) pins = pins.filter((p) => isBookAvailableToStudents(p.bookId));
    if (["jali", "khafi", "lazim"].includes(filter)) {
      pins = pins.filter((p) => getPinErrors(p).some((e) => e.category === filter));
    }
    const q = query.trim().toLowerCase();
    if (q) {
      pins = pins.filter((p) => {
        const bk = getBookById(p.bookId);
        const errText = getPinErrors(p).map((e) => `${e.templateLabel} ${e.tip}`).join(" ");
        return `${bk.title} hal ${p.page} ${p.note || ""} ${errText}`.toLowerCase().includes(q);
      });
    }
    return pins;
  }

  function hydrateAsyncMedia() {
    // Lazy-load pin voice notes that only have audioFileId
    container.querySelectorAll("[data-pin-audio-file]").forEach(async (slot) => {
      const fileId = slot.dataset.pinAudioFile;
      if (!fileId || slot.dataset.loaded) return;
      slot.dataset.loaded = "1";
      const dataUrl = await resolveMediaDataUrl(studentId, fileId, null);
      if (dataUrl && slot.isConnected) {
        slot.innerHTML = `<div class="audio-pill" style="margin-top:6px;"><span style="font-size:11.5px; font-weight:600;">Voice Note Pin:</span><audio controls preload="none" src="${dataUrl}"></audio></div>`;
      } else if (slot.isConnected) {
        slot.innerHTML = "";
      }
    });

    // Lazy-load session summary voice notes
    container.querySelectorAll("[data-sess-sum-file]").forEach(async (slot) => {
      const fileId = slot.dataset.sessSumFile;
      if (!fileId || slot.dataset.loaded) return;
      slot.dataset.loaded = "1";
      const dataUrl = await resolveMediaDataUrl(studentId, fileId, null);
      if (dataUrl && slot.isConnected) {
        slot.innerHTML = `<div class="audio-pill" style="margin-top:6px;"><span style="font-size:11.5px; font-weight:700; color:var(--primary);">Voice Note Guru:</span><audio controls preload="none" src="${dataUrl}"></audio></div>`;
      } else if (slot.isConnected) {
        slot.innerHTML = "";
      }
    });

    // Mount session full audio players on Sessions tab
    const sessions = getStudentSessions(studentId);
    const allPins = getStudentAllPins(studentId);
    container.querySelectorAll("[data-dir-sess-player]").forEach(async (slot) => {
      const sessId = slot.dataset.dirSessPlayer;
      if (!sessId || slot.dataset.loaded) return;
      slot.dataset.loaded = "1";
      const sess = sessions.find((s) => s.id === sessId);
      const sessPins = allPins.filter((p) => p.sessionId === sessId);
      if (!sess) return;
      if (sess.fullRecitationAudioUrl || sess.fullAudioFileId || (Array.isArray(sess.audioSegments) && sess.audioSegments.length)) {
        const player = await mountSessionAudioPlayer(slot, {
          sessionId: sess.id,
          studentId,
          sessionObj: sess,
          pins: sessPins,
          fallbackUrl: sess.fullRecitationAudioUrl || null,
        });
        if (player) mountedPlayers.push(player);
      } else {
        slot.innerHTML = "";
      }
    });
  }

  function render() {
    if (!container.isConnected) return;
    cleanupPlayers();
    const allPinsRaw = getStudentAllPins(studentId);
    const allPins = onlyAvailableBooks ? allPinsRaw.filter((p) => isBookAvailableToStudents(p.bookId)) : allPinsRaw;
    const sessions = getStudentSessions(studentId);
    const jaliCount = allPins.filter((p) => getPinErrors(p).some((e) => e.category === "jali")).length;
    const khafiCount = allPins.filter((p) => getPinErrors(p).some((e) => e.category === "khafi")).length;
    const lazimCount = allPins.filter((p) => getPinErrors(p).some((e) => e.category === "lazim")).length;
    const filteredPins = getFilteredPins();
    const wasOpen = container.querySelector("details")?.open ?? defaultOpen;

    container.innerHTML = `
      <details class="card" style="margin-bottom:14px;" ${wasOpen ? "open" : ""}>
        <summary class="card-header" style="cursor:pointer; list-style:none; gap:8px;">
          <div>
            <h3 class="card-title" style="margin:0;">${icon("pin")} ${esc(title)}</h3>
            <p class="card-subtitle" style="margin:2px 0 0;">${allPins.length} pin koreksi • ${sessions.length} catatan sesi • klik pin untuk loncat ke halaman PDF</p>
          </div>
          <div class="row" style="gap:6px;">
            ${jaliCount ? `<span class="badge badge-jali">${jaliCount} Jali</span>` : ""}
            ${khafiCount ? `<span class="badge badge-khafi">${khafiCount} Khafi</span>` : ""}
            ${lazimCount ? `<span class="badge badge-lazim">${lazimCount} Lazim</span>` : ""}
            <span class="badge badge-primary">${wasOpen ? "Tutup / Buka" : "Buka Daftar"}</span>
          </div>
        </summary>
        <div class="card-body" style="padding-top:10px; border-top:1px solid var(--border);">
          <div class="row-between" style="gap:8px; margin-bottom:12px; flex-wrap:wrap;">
            <div class="tabs">
              <button type="button" class="tab-btn ${filter === "all" ? "active" : ""}" data-dir-filter="all">Semua Pin (${allPins.length})</button>
              <button type="button" class="tab-btn ${filter === "jali" ? "active" : ""}" data-dir-filter="jali">Jali (${jaliCount})</button>
              <button type="button" class="tab-btn ${filter === "khafi" ? "active" : ""}" data-dir-filter="khafi">Khafi (${khafiCount})</button>
              <button type="button" class="tab-btn ${filter === "lazim" ? "active" : ""}" data-dir-filter="lazim">Lazim (${lazimCount})</button>
              <button type="button" class="tab-btn ${filter === "sessions" ? "active" : ""}" data-dir-filter="sessions">Catatan &amp; Rekaman Sesi (${sessions.length})</button>
            </div>
            ${filter !== "sessions" ? `<input type="search" class="input" id="dir-search-input" value="${esc(query)}" placeholder="Cari catatan, surat, halaman..." style="max-width:240px; min-height:36px; padding:5px 10px; font-size:12.5px;" />` : ""}
          </div>

          ${
            filter === "sessions"
              ? sessions.length === 0
                ? `<div class="empty-state" style="padding:18px;">Belum ada catatan sesi yang selesai.</div>`
                : `<div class="stack" style="gap:10px; max-height:420px; overflow-y:auto;">
                     ${sessions.map((sess) => `
                       <div style="border:1px solid var(--border); border-radius:12px; padding:12px 14px; background:var(--surface-subtle);">
                         <div class="row-between" style="gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                           <div>
                             <strong style="font-size:13.5px;">${formatDateId(sess.startedAt)}</strong>
                             <span style="font-size:12px; color:var(--text-muted);"> • ${formatTimeId(sess.startedAt)} • ${Math.max(1, Math.round((sess.durationSec || 0) / 60))} mnt</span>
                           </div>
                           <div class="row" style="gap:5px;">
                             ${modeBadge(sess.modeType)}
                             <span class="badge badge-jali">${sess.errorSummary?.jali || 0} Jali</span>
                             <span class="badge badge-khafi">${sess.errorSummary?.khafi || 0} Khafi</span>
                             <span class="badge badge-lazim">${sess.errorSummary?.lazim || 0} Lazim</span>
                           </div>
                         </div>
                         ${sess.modules?.tahsin ? `<div style="font-size:12.5px;">📖 <strong>Tahsin:</strong> ${esc(sess.modules.tahsin.rangeLabel)} ${gradeBadge(sess.modules.tahsin.grade)}</div>` : ""}
                         ${sess.modules?.tahfidz ? `<div style="font-size:12.5px; margin-top:2px;">🧠 <strong>Tahfidz:</strong> ${esc(sess.modules.tahfidz.rangeLabel)} ${gradeBadge(sess.modules.tahfidz.grade)}</div>` : ""}
                         ${sess.appreciation ? `<div style="margin-top:6px; padding:8px 10px; background:var(--surface-mint); border-radius:8px; font-size:12.5px; color:#115344;"><strong>✨ Apresiasi:</strong> "${esc(sess.appreciation)}"</div>` : ""}
                         ${sess.teacherNote ? `<div style="margin-top:6px; font-size:12.5px;"><strong>Catatan Guru:</strong> ${esc(sess.teacherNote)}</div>` : ""}
                         ${sess.nextTarget ? `<div style="margin-top:4px; font-size:12px; color:var(--text-secondary);"><strong>Target Berikutnya:</strong> ${esc(sess.nextTarget)}</div>` : ""}
                         ${sess.summaryAudioUrl ? `<div class="audio-pill" style="margin-top:6px;"><span style="font-size:11.5px; font-weight:700; color:var(--primary);">Voice Note Guru:</span><audio controls preload="none" src="${sess.summaryAudioUrl}"></audio></div>` : (sess.summaryAudioFileId ? `<div data-sess-sum-file="${esc(sess.summaryAudioFileId)}"></div>` : "")}
                         <div data-dir-sess-player="${esc(sess.id)}" style="margin-top:8px;"></div>
                       </div>
                     `).join("")}
                   </div>`
              : filteredPins.length === 0
                ? `<div class="empty-state" style="padding:18px;">${allPins.length === 0 ? "Belum ada pin koreksi dari guru untuk siswa ini." : "Tidak ada pin yang sesuai filter/pencarian."}</div>`
                : `<div class="stack" style="gap:10px; max-height:420px; overflow-y:auto;">
                     ${filteredPins.map((p, idx) => {
                       const errs = getPinErrors(p);
                       const tips = errs.map((e) => e.tip).filter(Boolean);
                       return `
                         <div style="border:1px solid var(--border); border-radius:12px; padding:12px 14px; background:var(--surface-subtle);">
                           <div class="row-between" style="gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                             <div class="row" style="gap:6px; flex-wrap:wrap;">
                               <span class="badge badge-neutral" style="font-weight:800;">Pin #${idx + 1}</span>
                               <strong style="font-size:12.5px;">${esc(pinLocationLabel(p))}</strong>
                               ${p.createdAt ? `<span style="font-size:11.5px; color:var(--text-muted);">• ${formatDateId(p.createdAt)}</span>` : ""}
                             </div>
                             <div class="row" style="gap:6px;">
                               ${typeof p.audioOffsetMs === "number" ? `<button type="button" class="btn btn-primary btn-sm" data-dir-play-pin="${esc(p.id)}" data-dir-sess="${esc(p.sessionId || "")}" data-dir-offset="${p.audioOffsetMs}">▶ Dengarkan (${formatAudioTime(p.audioOffsetMs)})</button>` : ""}
                               ${onJumpToPin ? `<button type="button" class="btn btn-secondary btn-sm" data-dir-jump-pin="${esc(p.id)}" data-dir-book="${esc(p.bookId)}" data-dir-page="${p.page}">${icon("bookOpen")} Buka di PDF</button>` : ""}
                             </div>
                           </div>
                           <div class="quick-tags" style="margin-bottom:6px;">
                             ${errs.map((e) => `<span class="badge ${categoryMeta(e.category).badgeClass}">${esc(e.templateLabel)}</span>`).join("")}
                           </div>
                           ${p.snapshotDataUrl ? `<img src="${p.snapshotDataUrl}" alt="Cuplikan ayat/huruf" style="max-width:250px; width:100%; border-radius:8px; border:1px solid var(--border); margin:4px 0 6px; display:block;" />` : ""}
                           <div style="font-size:12.5px; color:var(--text); line-height:1.5;">
                             <strong>Catatan Guru:</strong> ${p.note ? esc(p.note) : `<span style="color:var(--text-muted); font-style:italic;">Belum ada catatan tambahan.</span>`}
                           </div>
                           ${tips.length ? `<div style="font-size:12px; color:var(--text-secondary); margin-top:4px;">💡 ${esc(tips.join(" • "))}</div>` : ""}
                           ${p.audioDataUrl
                             ? `<div class="audio-pill" style="margin-top:6px;"><span style="font-size:11.5px; font-weight:600;">Voice Note Pin:</span><audio controls preload="none" src="${p.audioDataUrl}"></audio></div>`
                             : (p.audioFileId ? `<div data-pin-audio-file="${esc(p.audioFileId)}"></div>` : "")}
                         </div>`;
                     }).join("")}
                   </div>`
          }
        </div>
      </details>
    `;

    container.querySelectorAll("[data-dir-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filter = btn.dataset.dirFilter;
        render();
      });
    });

    const searchInput = container.querySelector("#dir-search-input");
    searchInput?.addEventListener("input", () => {
      query = searchInput.value;
      const pos = searchInput.selectionStart;
      render();
      const next = container.querySelector("#dir-search-input");
      if (next) {
        next.focus();
        try { next.setSelectionRange(pos, pos); } catch { /* ignore */ }
      }
    });

    container.querySelectorAll("[data-dir-jump-pin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        onJumpToPin?.({
          pinId: btn.dataset.dirJumpPin,
          bookId: btn.dataset.dirBook,
          page: Number(btn.dataset.dirPage || 1),
        });
      });
    });

    container.querySelectorAll("[data-dir-play-pin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sessId = btn.dataset.dirSess;
        const offsetMs = Number(btn.dataset.dirOffset);
        const st = getState();
        const sessObj = st.sessions.find((s) => s.id === sessId) ||
          (st.activeSession?.id === sessId ? st.activeSession : null);
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "⏳ Memuat…";
        const ok = await playSessionAudioAt(sessId, offsetMs, {
          studentId,
          sessionObj: sessObj,
          fallbackUrl: sessObj?.fullRecitationAudioUrl || null,
        });
        btn.disabled = false;
        btn.textContent = origText;
        if (!ok) showToast("Rekaman sesi belum tersedia di server/perangkat ini.", "error");
      });
    });

    hydrateAsyncMedia();
  }

  render();

  return {
    refresh: render,
    destroy: cleanupPlayers,
  };
}
