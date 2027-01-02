import { sendPreview } from "./liveBoard.js";
import { getCurrentAudioOffsetMs, formatAudioTime, playSessionAudioAt, resolveMediaDataUrl } from "./sessionAudio.js";
import { readerHeader, readerDock } from "./readerControls.js";
import { pageWords, verseLinks, wordAt, toggleGroup, maskMarkup, pagePoint } from "./mushafMask.js";
import { icon } from "./icons.js";
import {
  getAnnotatedPagesForBook,
  getAnnotationKey,
  getBookById,
  getBooksAvailableToStudents,
  getCurrentUser,
  getPageAnnotations,
  getPinErrors,
  getPinSeverity,
  getState,
  isBookAvailableToStudents,
  uid,
  updateStateQuiet,
  updateStateRemote,
} from "./store.js";
import {
  fetchPdfBase64FromDrive,
  fetchAnnotationFromDrive,
  isGasConnected,
  saveAnnotationToDrive,
  saveTemplateToDrive,
  uploadAudioToDrive,
} from "./api.js";
import {
  buildPageOptionsHtml,
  pageRange,
  buildSurahOptionsHtml,
  getCalibratedQuranPdfPage,
  getSurahByNum,
  getSurahForPdfPage,
} from "./quranData.js";
import {
  buildCalibratedBookPageOptionsHtml,
  buildIqroJilidOptionsHtml,
  getBookLocationFromPdfPage,
  getCalibratedBookPdfPage,
  getIqroJilidInfo,
  isIqroBook,
  isUmmiBook,
} from "./bookCalibration.js";
import { categoryMeta, esc, mountVoiceRecorder, openModal, showToast } from "./ui.js";

const loadedPdfDocs = new Map();
const pendingDocs = new Map();
let pdfJsLoadingPromise = null;

const readerPrefs = {
  tool: "pan",
  color: "#dc2626",
  hidePins: false,
  studentBlurPreview: false, // Teacher can toggle preview of what student sees
  selfMaskLevel: "off", // Student offline self-study full-page blur ('off'|'partial'|'full')
  selectedPinId: null,
};

function ensurePdfJs() {
  pdfJsLoadingPromise ??= import("../vendor/pdfjs/pdf.min.mjs").then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
    return pdf;
  }).catch(err => {
    pdfJsLoadingPromise = null;
    throw err;
  });
  return pdfJsLoadingPromise;
}

// Batasi worker PDF di ponsel dan gabungkan permintaan yang sedang berlangsung.
async function loadBookPdfDocument(book) {
  const id = book.id;
  if (loadedPdfDocs.has(id)) {
    const doc = loadedPdfDocs.get(id);
    loadedPdfDocs.delete(id);
    loadedPdfDocs.set(id, doc);
    return doc;
  }
  if (!pendingDocs.has(id)) {
    const request = openBook(book).then(doc => {
      loadedPdfDocs.set(id,doc);
      if (loadedPdfDocs.size > 2) {
        const oldest = loadedPdfDocs.keys().next().value;
        const previous = loadedPdfDocs.get(oldest);
        loadedPdfDocs.delete(oldest);
        previous.destroy().catch(err => console.warn(err));
      }
      return doc;
    }).finally(() => pendingDocs.delete(id));
    pendingDocs.set(id,request);
  }
  return pendingDocs.get(id);
}

async function openBook(book) {
  const pdfjsLib = await ensurePdfJs();

  if (book.localPdfPath) {
    try {
      const doc = await pdfjsLib.getDocument({ url: book.localPdfPath }).promise;
      return doc;
    } catch (err) {
      console.warn("Gagal memuat PDF lokal, mencoba Google Drive:", err);
    }
  }

  if (isGasConnected() && book.driveFileId) {
    const b64 = await fetchPdfBase64FromDrive(book.driveFileId);
    if (b64) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
      return doc;
    }
  }

  throw new Error(`File PDF "${book.fileName}" tidak ditemukan.`);
}

function strokesToSvgMarkup(strokes) {
  return (strokes || [])
    .map((st) => {
      if (!st.points?.length) return "";
      if (st.tool === "dot") {
        const {x,y} = st.points[0];
        return `<ellipse cx="${x}" cy="${y}" rx="1.05" ry="${1.05*st.ratio}" fill="${esc(st.color)}"/>`;
      }
      if (st.points.length < 2) return "";
      const d = st.points
        .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
        .join(" ");
      const opacity = st.tool === "highlighter" ? 0.34 : 0.9;
      const strokeWidth = st.tool === "highlighter" ? 3.2 : 0.7;
      return `<path d="${d}" fill="none" stroke="${esc(st.color)}" stroke-width="${strokeWidth}" stroke-opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join("");
}

// Layar penuh CSS juga tersedia pada peramban tanpa Fullscreen API.
let fullReader = null;
function setFullScreen(host, enabled) {
  fullReader = enabled ? host : null;
  const options = host.querySelector(".reader-options");
  if (options) options.open = false;
  host.classList.toggle("reader-full", enabled);
  const button = host.querySelector("#reader-full");
  button?.setAttribute("aria-label", enabled ? "Keluar dari layar penuh" : "Layar penuh");
  button?.setAttribute("title", button.getAttribute("aria-label"));
  if (enabled && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (!enabled && document.fullscreenElement === document.documentElement) {
    document.exitFullscreen().catch(() => {});
  }
}
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && fullReader) setFullScreen(fullReader, false);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && fullReader && !document.querySelector(".modal-panel")) setFullScreen(fullReader, false);
});
export function leaveReader() {
  if (fullReader) setFullScreen(fullReader, false);
  document.querySelector(".reader-shell")?.disposeReader?.();
}

export function mountInteractiveReader(
  container,
  {
    studentId,
    bookId,
    page = 1,
    mode = "tahsin",
    editable = false,
    followTeacherMode = false, // True when Student is watching Teacher's live screen
    sessionId = null,
    allowBookSwitch = true,
    initialSelectedPinId = null,
    onContextChange = null,
  }
) {
  const local = {
    bookId: bookId || getState().books[0].id,
    page: Math.max(1, Number(page) || 1),
    totalPages: null,
    tool: editable ? readerPrefs.tool : "pan",
    panel: "",
    words: [],
    practice: new Map(),
    links: new Map(),
    pageRatio: 0.707,
    collapsed: false,
    color: readerPrefs.color,
    hidePins: followTeacherMode
      ? Boolean(getState().activeSession?.hidePins)
      : readerPrefs.hidePins,
    studentBlurPreview: readerPrefs.studentBlurPreview,
    selfMaskLevel: mode === "tahfidz" && !followTeacherMode ? readerPrefs.selfMaskLevel : "off",
    zoom: 1,
    selectedPinId: initialSelectedPinId ?? readerPrefs.selectedPinId,
    isDrawing: false,
    activePoints: [],
    blurDragStart: null,
    searchQuery: "",
    searchResults: null,
    renderSeq: 0,
    pdfStatus: "loading",
    pdfErrorMsg: "",
  };

  container.classList.add("reader-shell");
  const $ = selector => container.querySelector(selector);
  let board = null;
  let lastPreview = 0;
  const activeBoard = () => followTeacherMode && board?.book === local.bookId && board?.page === local.page ? board : null;
  const data = () => {
    const stored = getPageAnnotations(studentId,local.bookId,local.page);
    const overlay = activeBoard()?.data;
    if (!overlay) return stored;
    return {...overlay,pins:overlay.pins.map(pin=>{
      const match = stored.pins?.find(p=>p.id===pin.id);
      return {...pin, audioDataUrl: match?.audioDataUrl || null, audioFileId: match?.audioFileId || pin.audioFileId || ""};
    })};
  };
  const calibrated = () => local.bookId === "book_quran";
  const maskTools = ["word", "ayah", "blur"];
  if (maskTools.includes(local.tool) && !calibrated()) local.tool = "pan";
  let cached = null;
  const annotationLoads = new Map();
  let renderTask = null;
  let localDoc = null;
  container.disposeReader = () => {
    local.renderSeq++;
    renderTask?.cancel();
    local.dockObserver?.disconnect();
    localDoc?.destroy().catch(err => console.warn(err));
    cached = null;
  };
  let previousKey = "";
  let previousScroll = [0, 0];

  function currentBook() {
    return getBookById(local.bookId);
  }

  function currentRotation() {
    const s = getState();
    const book = currentBook();
    const saved = s.bookRotations?.[book.id];
    return typeof saved === "number" ? saved : book.defaultRotation || 0;
  }

  function setRotation(deltaDeg) {
    const next = (currentRotation() + deltaDeg + 360) % 360;
    updateStateQuiet((s) => {
      if (!s.bookRotations) s.bookRotations = {};
      s.bookRotations[local.bookId] = next;
    });
    layoutPage();
    const degEl = container.querySelector("#reader-rot-badge");
    if (degEl) degEl.textContent = `${next}°`;
  }

  function persistPageData(mutator, linked = []) {
    const key = getAnnotationKey(studentId, local.bookId, local.page);
    let savedSnapshot = null;
    updateStateQuiet((s) => {
      if (!s.annotations[key]) {
        s.annotations[key] = { strokes: [], pins: [], blurRegions: [] };
      }
      if (!Array.isArray(s.annotations[key].blurRegions)) {
        s.annotations[key].blurRegions = [];
      }
      mutator(s.annotations[key]);
      savedSnapshot = s.annotations[key];
      for (const part of linked) {
        const other = getAnnotationKey(studentId,local.bookId,part.page);
        const entry = s.annotations[other] ??= {pins:[],strokes:[],blurRegions:[]};
        entry.wordMask = part.hidden;
      }
      // Sync live view state to activeSession so Student following Teacher updates immediately!
      if (s.activeSession && s.activeSession.studentId === studentId) {
        s.activeSession.liveViewBookId = local.bookId;
        s.activeSession.liveViewPage = local.page;
        s.activeSession.liveViewMode = mode;
        s.activeSession.lastUpdatedAt = new Date().toISOString();
      }
    });
    if (savedSnapshot) {
      const activeId = getState().activeSession?.id;
      const writes = [saveAnnotationToDrive(studentId, local.bookId, local.page, savedSnapshot)];
      for (const part of linked) {
        writes.push(saveAnnotationToDrive(studentId,local.bookId,part.page,getPageAnnotations(studentId,local.bookId,part.page)));
      }
      Promise.all(writes).then(results => {
        const active = getState().activeSession;
        if (!editable || !activeId || active?.id !== activeId || active.studentId !== studentId ||
            !results.some(result => result.ok && !result.local)) return;
        updateStateQuiet(s => { s.activeSession.annotationRevision = Date.now(); });
      });
    }
  }

  function goToPage(targetPage) {
    const max = local.totalPages || currentBook().pageCount || 9999;
    const clamped = Math.min(Math.max(1, Math.floor(Number(targetPage) || 1)), max);
    if (clamped === local.page && local.pdfStatus === "ready") {
      if ($("#reader-page-input")) $("#reader-page-input").value = clamped;
      return;
    }
    local.page = clamped;
    if ($(".reader-options")) $(".reader-options").open = false;
    local.selectedPinId = null;
    readerPrefs.selectedPinId = null;
    if (editable) {
      updateStateQuiet((s) => {
        if (s.activeSession && s.activeSession.studentId === studentId) {
          s.activeSession.liveViewBookId = local.bookId;
          s.activeSession.liveViewPage = local.page;
          s.activeSession.lastUpdatedAt = new Date().toISOString();
        }
      });
    }
    onContextChange?.({ bookId: local.bookId, page: local.page });
    render();
  }

  // Fast Multi-Error Pin Creation Modal (all color-coded chips without tabs + manual template creator)
  function openAddPinModal(xPct, yPct) {
    const catOrder = { jali: 0, khafi: 1, lazim: 2 };
    const getOrderedTemplates = () =>
      [...getState().errorTemplates].sort(
        (a, b) => (catOrder[a.category] ?? 9) - (catOrder[b.category] ?? 9)
      );
    const selectedIds = new Set();

    const renderSelectedTray = () => {
      const templates = getState().errorTemplates;
      if (selectedIds.size === 0) {
        return `<span style="font-size:12px; color:var(--text-muted);">Klik satu atau beberapa kesalahan di bawah. Detail komentar &amp; rekaman suara dapat dilengkapi saat Evaluasi, tap pin, atau setelah sesi berakhir.</span>`;
      }
      return [...selectedIds]
        .map((id) => {
          const tpl = templates.find((t) => t.id === id);
          if (!tpl) return "";
          const cm = categoryMeta(tpl.category);
          return `
            <span class="badge ${cm.badgeClass}" style="padding:4px 8px;">
              ${esc(tpl.label)}
              <button type="button" data-unselect="${esc(id)}" style="background:none; border:none; color:inherit; cursor:pointer; font-weight:800; padding:0 0 0 4px;">×</button>
            </span>`;
        })
        .join("");
    };

    const renderAllTemplateChips = () =>
      getOrderedTemplates()
        .map(
          (t) => `
          <button type="button" class="tag-chip ${esc(t.category)} ${
            selectedIds.has(t.id) ? "selected" : ""
          }" data-tpl="${esc(t.id)}" title="${esc(t.tip || "")}">
            ${selectedIds.has(t.id) ? "✓ " : "+ "}${esc(t.label)}
          </button>`
        )
        .join("");

    openModal({
      title: `${icon("pin")} Tambah pin koreksi`,
      wide: true,
      bodyHtml: `
        <div class="form-group">
          <div class="row-between" style="margin-bottom:4px;">
            <label class="form-label" style="margin:0;">Kesalahan Terpilih pada Titik Ini (<span id="pin-sel-count">0</span>)</label>
            <span class="badge badge-primary" style="font-size:11px;">Mode Cepat — Tanpa Tunggu Mengetik</span>
          </div>
          <div id="pin-selected-tray" class="quick-tags" style="padding:10px; border-radius:10px; border:1px solid var(--border); background:var(--surface-subtle); min-height:42px;">
            ${renderSelectedTray()}
          </div>
        </div>

        <div class="form-group">
          <div class="row-between" style="margin-bottom:8px;">
            <label class="form-label" style="margin:0;">Pilih satu atau beberapa kesalahan</label>
            <div class="row" style="gap:6px;">
              <span class="badge badge-jali">● Lahn Jali</span>
              <span class="badge badge-khafi">● Lahn Khafi</span>
              <span class="badge badge-lazim">● Lazim / Tahfidz</span>
            </div>
          </div>
          <div class="quick-tags" id="pin-tpl-list">${renderAllTemplateChips()}</div>
        </div>

        <div style="border:1px solid #cce7de; border-radius:10px; padding:11px 12px; background:var(--surface-mint); margin-bottom:12px;">
          <div style="font-size:12px; font-weight:700; color:var(--primary); margin-bottom:7px;">
            + Tambah Template Manual Guru (Tersimpan Permanen ke Sistem)
          </div>
          <div class="row" style="gap:6px; align-items:stretch;">
            <select id="manual-tpl-cat" class="select" style="width:auto; min-width:140px; padding:6px 8px; font-size:12px; font-weight:600;">
              <option value="jali">🔴 Lahn Jali</option>
              <option value="khafi" selected>🟠 Lahn Khafi</option>
              <option value="lazim">🔵 Lazim / Tahfidz</option>
            </select>
            <input type="text" id="manual-tpl-label" class="input" style="flex:1; min-width:180px; padding:6px 10px; font-size:12.5px;" placeholder="Ketik nama kesalahan baru..." />
            <button type="button" class="btn btn-primary btn-sm" id="btn-add-manual-tpl">${icon("plus")} Simpan &amp; Pilih</button>
          </div>
          <input type="text" id="manual-tpl-tip" class="input" style="margin-top:6px; padding:5px 10px; font-size:12px;" placeholder="Opsional: panduan singkat perbaikan untuk siswa..." />
        </div>

        <details style="border:1px solid var(--border); border-radius:10px; padding:9px 12px; background:var(--surface-subtle);">
          <summary style="cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text-secondary);">
            + Tambah catatan singkat khusus pin ini (opsional)
          </summary>
          <div style="margin-top:8px;">
            <textarea id="pin-custom-note" class="textarea" rows="2" placeholder="Opsional: catatan singkat jika perlu..."></textarea>
          </div>
        </details>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="pin-cancel-btn">Batal</button>
        <button type="button" class="btn btn-primary" id="pin-save-btn">${icon("check")} Simpan Pin Cepat</button>
      `,
      onMount: (root, close) => {
        const refreshSelectionUI = () => {
          root.querySelector("#pin-sel-count").textContent = String(selectedIds.size);
          root.querySelector("#pin-selected-tray").innerHTML = renderSelectedTray();
          root.querySelector("#pin-tpl-list").innerHTML = renderAllTemplateChips();
          bindChipClicks();
          root.querySelectorAll("[data-unselect]").forEach((btn) => {
            btn.addEventListener("click", () => {
              selectedIds.delete(btn.dataset.unselect);
              refreshSelectionUI();
            });
          });
        };

        const bindChipClicks = () => {
          root.querySelectorAll("[data-tpl]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const id = btn.dataset.tpl;
              if (selectedIds.has(id)) selectedIds.delete(id);
              else selectedIds.add(id);
              refreshSelectionUI();
            });
          });
        };

        bindChipClicks();

        const handleAddManualTemplate = () => {
          const cat = root.querySelector("#manual-tpl-cat")?.value || "khafi";
          const labelInput = root.querySelector("#manual-tpl-label");
          const tipInput = root.querySelector("#manual-tpl-tip");
          const label = labelInput?.value.trim() || "";
          const tip = tipInput?.value.trim() || "";
          if (!label) {
            showToast("Ketik nama template kesalahan terlebih dahulu.");
            labelInput?.focus();
            return;
          }
          const existing = getState().errorTemplates.find(
            (t) => t.label.toLowerCase() === label.toLowerCase()
          );
          if (existing) {
            selectedIds.add(existing.id);
            labelInput.value = "";
            if (tipInput) tipInput.value = "";
            refreshSelectionUI();
            showToast(`Template "${existing.label}" sudah ada dan langsung dipilih.`);
            return;
          }
          const newTpl = {
            id: uid("tpl_guru"),
            category: cat,
            label,
            tip: tip || `Perhatikan dan latih perbaikan pada aspek ${label}.`,
            createdBy: getCurrentUser()?.name || "Guru",
          };
          updateStateQuiet((st) => {
            st.errorTemplates.push(newTpl);
          });
          saveTemplateToDrive(newTpl);
          selectedIds.add(newTpl.id);
          labelInput.value = "";
          if (tipInput) tipInput.value = "";
          refreshSelectionUI();
          showToast(`Template "${label}" disimpan permanen ke sistem & dipilih!`);
        };

        root.querySelector("#btn-add-manual-tpl")?.addEventListener("click", handleAddManualTemplate);
        root.querySelector("#manual-tpl-label")?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleAddManualTemplate();
          }
        });

        root.querySelector("#pin-cancel-btn")?.addEventListener("click", close);
        root.querySelector("#pin-save-btn")?.addEventListener("click", () => {
          const templatesNow = getState().errorTemplates;
          const note = root.querySelector("#pin-custom-note")?.value.trim() || "";
          if (selectedIds.size === 0 && !note) {
            showToast("Pilih minimal 1 template kesalahan tajwid/hafalan.");
            return;
          }
          const errors = [...selectedIds]
            .map((id) => templatesNow.find((t) => t.id === id))
            .filter(Boolean)
            .map((t) => ({
              category: t.category,
              templateId: t.id,
              templateLabel: t.label,
              tip: t.tip,
            }));
          if (errors.length === 0) {
            errors.push({ category: "lazim", templateId: "custom", templateLabel: "Catatan Koreksi Guru", tip: "" });
          }

          const pinId = uid("pin");
          const me = getCurrentUser();
          const audioOffsetMs = getCurrentAudioOffsetMs(sessionId);
          let snapshotDataUrl = null;
          try {
            const pdfCanvas = container.querySelector("canvas");
            if (pdfCanvas && pdfCanvas.width > 40 && pdfCanvas.height > 40) {
              const cx = (xPct / 100) * pdfCanvas.width;
              const cy = (yPct / 100) * pdfCanvas.height;
              const cropW = Math.min(pdfCanvas.width, Math.max(180, Math.round(pdfCanvas.width * 0.36)));
              const cropH = Math.min(pdfCanvas.height, Math.max(70, Math.round(pdfCanvas.height * 0.11)));
              const sx = Math.max(0, Math.min(pdfCanvas.width - cropW, Math.round(cx - cropW / 2)));
              const sy = Math.max(0, Math.min(pdfCanvas.height - cropH, Math.round(cy - cropH / 2)));
              const off = document.createElement("canvas");
              off.width = 260;
              off.height = Math.max(76, Math.round((cropH / cropW) * 260));
              const ctx = off.getContext("2d");
              ctx.drawImage(pdfCanvas, sx, sy, cropW, cropH, 0, 0, off.width, off.height);
              const dotX = ((cx - sx) / cropW) * off.width;
              const dotY = ((cy - sy) / cropH) * off.height;
              ctx.beginPath();
              ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
              ctx.fillStyle = "rgba(220, 38, 38, 0.85)";
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.strokeStyle = "#ffffff";
              ctx.stroke();
              snapshotDataUrl = off.toDataURL("image/jpeg", 0.72);
            }
          } catch { /* ignore tainted canvas */ }
          const newPin = {
            id: pinId,
            x: Number(xPct.toFixed(2)),
            y: Number(yPct.toFixed(2)),
            page: local.page,
            bookId: local.bookId,
            errors,
            note,
            audioDataUrl: null,
            audioOffsetMs: typeof audioOffsetMs === "number" ? audioOffsetMs : null,
            snapshotDataUrl,
            sessionId: sessionId || null,
            createdAt: new Date().toISOString(),
            authorName: me ? me.name : "Guru",
          };

          persistPageData((pageObj) => {
            pageObj.pins.push(newPin);
          });
          local.selectedPinId = pinId;
          readerPrefs.selectedPinId = pinId;
          close();
          render();
          showToast(
            typeof audioOffsetMs === "number"
              ? `Pin tersimpan & tersinkron ke audio (${formatAudioTime(audioOffsetMs)}).`
              : `Pin disimpan (${errors.length} template) — tap pin untuk edit atau geser untuk memindah.`
          );
        });
      },
    });
  }

  // Tap-to-Edit Pin Modal: edit multi-error templates, detail note, per-pin voice note, or delete pin!
  async function openEditPinModal(pinId) {
    const pageData = data();
    const pin = (pageData.pins || []).find((p) => p.id === pinId);
    if (!pin) return;

    const catOrder = { jali: 0, khafi: 1, lazim: 2 };
    const getOrderedTemplates = () =>
      [...getState().errorTemplates].sort(
        (a, b) => (catOrder[a.category] ?? 9) - (catOrder[b.category] ?? 9)
      );

    const selectedIds = new Set(
      getPinErrors(pin)
        .map((e) => e.templateId)
        .filter((id) => getState().errorTemplates.some((t) => t.id === id))
    );
    let voiceDataUrl = pin.audioDataUrl || null;
    const originalVoiceUrl = voiceDataUrl;
    if (!voiceDataUrl && pin.audioFileId && studentId) {
      voiceDataUrl = await resolveMediaDataUrl(studentId, pin.audioFileId, null);
    }

    const renderChips = () =>
      getOrderedTemplates()
        .map(
          (t) => `
          <button type="button" class="tag-chip ${esc(t.category)} ${
            selectedIds.has(t.id) ? "selected" : ""
          }" data-edit-tpl="${esc(t.id)}">
            ${selectedIds.has(t.id) ? "✓ " : "+ "}${esc(t.label)}
          </button>`
        )
        .join("");

    openModal({
      title: `${icon("pen")} Edit Pin Koreksi, Template &amp; Suara Pin`,
      wide: true,
      bodyHtml: `
        <div class="form-group">
          <div class="row-between" style="margin-bottom:6px;">
            <label class="form-label" style="margin:0;">Template Kesalahan pada Pin Ini (<span id="edit-pin-cnt">${selectedIds.size}</span>)</label>
            <span style="font-size:11.5px; color:var(--text-muted);">Klik untuk menambah / menghapus kesalahan pada pin ini</span>
          </div>
          <div class="quick-tags" id="edit-pin-chips">${renderChips()}</div>
        </div>

        <div class="form-group">
          <label class="form-label" for="edit-pin-note">Detail Komentar Perbaikan</label>
          <textarea id="edit-pin-note" class="textarea" rows="3" placeholder="Tuliskan penjelasan rinci cara memperbaiki bacaan pada bagian ini...">${esc(pin.note || "")}</textarea>
        </div>

        <div id="edit-pin-voice-slot"></div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost" id="edit-pin-delete" style="color:var(--jali); margin-right:auto;">${icon("trash")} Hapus Pin</button>
        <button type="button" class="btn btn-secondary" id="edit-pin-cancel">Batal</button>
        <button type="button" class="btn btn-primary" id="edit-pin-save">${icon("check")} Simpan Perubahan Pin</button>
      `,
      onMount: (root, close) => {
        const bindEditChips = () => {
          root.querySelectorAll("[data-edit-tpl]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const id = btn.dataset.editTpl;
              if (selectedIds.has(id)) selectedIds.delete(id);
              else selectedIds.add(id);
              root.querySelector("#edit-pin-cnt").textContent = String(selectedIds.size);
              root.querySelector("#edit-pin-chips").innerHTML = renderChips();
              bindEditChips();
            });
          });
        };
        bindEditChips();

        const cleanupVoice = mountVoiceRecorder(root.querySelector("#edit-pin-voice-slot"), {
          initialUrl: voiceDataUrl,
          label: "Rekaman Suara Terpisah untuk Pin Ini (Opsional)",
          onChange: (url) => {
            voiceDataUrl = url;
          },
        });

        root.querySelector("#edit-pin-cancel")?.addEventListener("click", () => {
          cleanupVoice();
          close();
        });

        root.querySelector("#edit-pin-delete")?.addEventListener("click", () => {
          persistPageData((pageObj) => {
            pageObj.pins = pageObj.pins.filter((x) => x.id !== pinId);
          });
          if (local.selectedPinId === pinId) {
            local.selectedPinId = null;
            readerPrefs.selectedPinId = null;
          }
          cleanupVoice();
          close();
          render();
          showToast("Pin koreksi dihapus.");
        });

        root.querySelector("#edit-pin-save")?.addEventListener("click", () => {
          const updatedNote = root.querySelector("#edit-pin-note")?.value.trim() || "";
          const allTpls = getState().errorTemplates;
          const updatedErrors = [...selectedIds]
            .map((id) => allTpls.find((t) => t.id === id))
            .filter(Boolean)
            .map((t) => ({
              category: t.category,
              templateId: t.id,
              templateLabel: t.label,
              tip: t.tip,
            }));

          persistPageData((pageObj) => {
            const target = pageObj.pins.find((x) => x.id === pinId);
            if (target) {
              if (updatedErrors.length > 0) target.errors = updatedErrors;
              target.note = updatedNote;
              target.audioDataUrl = voiceDataUrl;
              if (!voiceDataUrl) target.audioFileId = "";
            }
          });
          if (voiceDataUrl && voiceDataUrl.startsWith("data:") && (voiceDataUrl !== originalVoiceUrl || !pin.audioFileId)) {
            const savedBookId = local.bookId;
            const savedPage = local.page;
            uploadAudioToDrive(studentId, `${pinId}.wav`, voiceDataUrl).then((res) => {
              if (res?.ok && res.fileId) {
                const key = getAnnotationKey(studentId, savedBookId, savedPage);
                let snap = null;
                updateStateQuiet((s) => {
                  const target = s.annotations[key]?.pins?.find((x) => x.id === pinId);
                  if (target) {
                    target.audioFileId = res.fileId;
                    snap = s.annotations[key];
                  }
                });
                if (snap) saveAnnotationToDrive(studentId, savedBookId, savedPage, snap);
              }
            }).catch((err) => console.warn("Gagal mengunggah suara pin:", err?.message || err));
          }
          cleanupVoice();
          close();
          render();
          showToast("Pin koreksi & rekaman suara diperbarui.");
        });
      },
    });
  }

  async function runPdfSearch(query) {
    const q = String(query || "").trim();
    if (!q) {
      local.searchResults = null;
      renderSearchPanel();
      return;
    }
    const reference = calibrated() && !localDoc && q.match(/^(\d{1,3})\s*:\s*(\d{1,3})$/);
    if (reference) {
      const surah = getSurahByNum(reference[1]);
      const ayah = Number(reference[2]);
      if (surah.num !== Number(reference[1]) || !ayah || ayah > surah.ayahCount) {
        showToast("Periksa nomor surah dan ayat.");
        return;
      }
      local.searchResults = null;
      goToPage(getCalibratedQuranPdfPage(surah.num,ayah));
      showToast(`${surah.name} ayat ${ayah} · hal. ${local.page}`);
      return;
    }
    if (/^\d+$/.test(q)) {
      const target = Number(q);
      local.searchResults = null;
      goToPage(target);
      showToast(`Membuka halaman PDF ${Math.min(Math.max(1, target), local.totalPages || target)}.`);
      return;
    }

    const doc = localDoc || loadedPdfDocs.get(local.bookId);
    if (!doc) {
      showToast("Tunggu hingga dokumen PDF selesai dimuat.");
      return;
    }

    local.searchResults = { scanning: true, matches: [], scannedPages: 0, total: doc.numPages, note: "" };
    renderSearchPanel();

    const lowerQ = q.toLowerCase();
    const matches = [];
    let pagesWithText = 0;
    const scanLimit = Math.min(doc.numPages, 150);

    for (let p = 1; p <= scanLimit; p++) {
      try {
        const pdfPage = await doc.getPage(p);
        const textContent = await pdfPage.getTextContent();
        const combined = textContent.items.map((it) => it.str).join(" ");
        if (combined.trim().length > 0) pagesWithText += 1;
        const idx = combined.toLowerCase().indexOf(lowerQ);
        if (idx !== -1) {
          const start = Math.max(0, idx - 25);
          const snippet = combined.slice(start, idx + q.length + 35).trim();
          matches.push({ page: p, snippet });
          if (matches.length >= 12) break;
        }
      } catch {
        // ignore
      }
    }

    local.searchResults = {
      scanning: false,
      matches,
      scannedPages: scanLimit,
      total: doc.numPages,
      note:
        matches.length === 0 && pagesWithText === 0
          ? "PDF ini berupa hasil pindai gambar. Gunakan dropdown Jilid/Halaman/Surat yang sudah dikalibrasi."
          : matches.length === 0
            ? `Tidak ditemukan kata "${q}" pada ${scanLimit} halaman pertama.`
            : "",
    };
    renderSearchPanel();
  }

  function renderSearchPanel() {
    const slot = container.querySelector("#pdf-search-results-slot");
    if (!slot) return;
    const sr = local.searchResults;
    if (!sr) {
      slot.innerHTML = "";
      return;
    }
    if (sr.scanning) {
      slot.innerHTML = `<div class="pdf-search-banner">🔍 Mencari "${esc(local.searchQuery)}" di dalam PDF...</div>`;
      return;
    }
    if (sr.matches.length === 0) {
      slot.innerHTML = `<div class="pdf-search-banner">${esc(sr.note)}</div>`;
      return;
    }
    slot.innerHTML = `
      <div class="pdf-search-banner">
        <div class="row-between" style="margin-bottom:6px;">
          <strong>Ditemukan di ${sr.matches.length} halaman:</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="close-search-res" style="padding:2px 6px;">Tutup</button>
        </div>
        <div class="quick-tags">
          ${sr.matches
            .map((m) => `<button type="button" class="tag-chip" data-search-jump="${m.page}" title="${esc(m.snippet)}">Hal. ${m.page}</button>`)
            .join("")}
        </div>
      </div>
    `;
    slot.querySelector("#close-search-res")?.addEventListener("click", () => {
      local.searchResults = null;
      renderSearchPanel();
    });
    slot.querySelectorAll("[data-search-jump]").forEach((btn) => {
      btn.addEventListener("click", () => goToPage(Number(btn.dataset.searchJump)));
    });
  }

  function layoutPage() {
    const rot = currentRotation();
    const side = rot % 180 !== 0;
    const frame = $("#book-page-frame");
    const paper = $(".reader-paper");
    frame.style.aspectRatio = side ? 1 / local.pageRatio : local.pageRatio;
    frame.style.width = `min(${local.zoom * 100}%, ${local.zoom * (side ? 1120 : 800)}px)`;
    paper.style.width = side ? `${100 * local.pageRatio}%` : "100%";
    paper.style.height = side ? `${100 / local.pageRatio}%` : "100%";
    paper.style.setProperty("--angle", rot + "deg");
    const fitLbl = $("#reader-fit");
    if (fitLbl) fitLbl.textContent = Math.round(local.zoom * 100) + "%";
  }

  function zoomTo(next, focusX, focusY) {
    const stage = $(".book-stage-outer");
    const frame = $("#book-page-frame");
    const origin = stage.getBoundingClientRect();
    const old = frame.getBoundingClientRect();
    const x = ((focusX ?? origin.left + stage.clientWidth/2) - old.left) / old.width;
    const y = ((focusY ?? origin.top + stage.clientHeight/2) - old.top) / old.height;
    local.zoom = Math.min(4, Math.max(0.75,next));
    layoutPage();
    const now = frame.getBoundingClientRect();
    stage.scrollBy(now.left-old.left+x*(now.width-old.width), now.top-old.top+y*(now.height-old.height));
  }

  const studentSeesInk = () => !followTeacherMode || (activeBoard()?.showInk ?? (getState().activeSession?.showInkOnStudent !== false));
  const studentSeesMasks = () => !followTeacherMode || (activeBoard()?.showMasks ?? (getState().activeSession?.showMasksOnStudent !== false));

  function hiddenWords() {
    if (!studentSeesMasks()) return [];
    return editable || followTeacherMode ? data().wordMask || [] : local.practice.get(local.page) || [];
  }

  function paintMasks(message) {
    const hidden = hiddenWords();
    const opaque = !editable || local.studentBlurPreview;
    $("#word-layer").innerHTML = maskMarkup(local.words, hidden, opaque);
    container.querySelectorAll("[data-map]").forEach(b => b.disabled = !local.words.length);

    const status = $("[data-mask-status]");
    if (status) {
      const hint = local.tool === "blur" ? "Tarik kotak, ketuk untuk membuka." :
        local.words.length ? `Ketuk ${local.tool==="word" ? "kata" : "ayat"} untuk menutup atau membuka.` : "Peta kata tidak tersedia pada PDF ini.";
      status.textContent = (message || hint) + (local.words.length ? ` · ${hidden.length}/${local.words.length} kata` : "");
    }
  }

  function applyMask(hidden, message, linked = []) {
    if (editable) persistPageData(p => { p.wordMask = hidden; },linked);
    else {
      local.practice.set(local.page,hidden);
      for (const part of linked) local.practice.set(part.page,part.hidden);
    }
    paintMasks(message);
  }

  function selectWord(w, reveal = false) {
    const byVerse = local.tool === "ayah";
    const next = toggleGroup(local.words, hiddenWords(), w, byVerse, reveal);
    const name = w.ayah ? `${getSurahByNum(w.surah).name} ${w.ayah}` : "Basmalah";
    const part = byVerse ? name : `${name}, kata ${w.number}`;
    const close = next.includes(w.index);
    const links = byVerse ? local.links.get(w.verse) || [] : [];
    const linked = links.map(({page,ids}) => {
      const mask = new Set(editable ? getPageAnnotations(studentId,local.bookId,page).wordMask : local.practice.get(page));
      for (const i of ids) {
        if (close) mask.add(i);
        else mask.delete(i);
      }
      return {page,hidden:[...mask].sort((a,b)=>a-b)};
    });
    const extent = links.length ? ` (${links.length+1} halaman)` : "";
    applyMask(next, `${part}${extent} · ${close ? "tertutup" : "terbuka"}`,linked);
  }

  function ready() {
    local.pdfStatus = "ready";
    layoutPage();
    paintMasks();
    $("#pdf-loading-overlay").style.display = "none";
    $(".book-stage-outer").scrollTo(...previousScroll);
  }

  async function renderPdfCanvas() {
    const seq = ++local.renderSeq;
    const book = currentBook();
    const canvas = container.querySelector("#pdf-real-canvas");
    if (cached) {
      cached.className = canvas.className;
      canvas.replaceWith(cached);
      ready();
      return;
    }
    local.pdfStatus = "loading";
    renderTask?.cancel();
    const frame = container.querySelector("#book-page-frame");
    const statusBox = container.querySelector("#pdf-loading-overlay");
    if (!canvas || !frame) return;

    if (statusBox) {
      statusBox.style.display = "flex";
      statusBox.innerHTML = `<div style="text-align:center;"><strong>Memuat PDF sumber...</strong><div style="font-size:12px; color:var(--text-muted); margin-top:4px;">${esc(book.fileName)}</div></div>`;
    }

    try {
      const doc = localDoc || await loadBookPdfDocument(book);
      if (seq !== local.renderSeq || !container.isConnected) return;

      local.totalPages = doc.numPages;
      if (local.page > doc.numPages) local.page = doc.numPages;
      if (local.page < 1) local.page = 1;

      const totalEl = container.querySelector("#reader-total-pages");
      const inputEl = container.querySelector("#reader-page-input");
      if (totalEl) totalEl.textContent = `/ ${doc.numPages}`;
      if (inputEl) {
        inputEl.max = String(doc.numPages);
        inputEl.value = String(local.page);
      }

      const prevBtn = container.querySelector("#reader-prev-page");
      const nextBtn = container.querySelector("#reader-next-page");
      const prev10Btn = container.querySelector("#reader-prev10");
      const next10Btn = container.querySelector("#reader-next10");
      if (prevBtn) prevBtn.disabled = local.page <= 1;
      if (prev10Btn) prev10Btn.disabled = local.page <= 1;
      if (nextBtn) nextBtn.disabled = local.page >= doc.numPages;
      if (next10Btn) next10Btn.disabled = local.page >= doc.numPages;

      const page = local.page;
      const pdfPage = await doc.getPage(page);
      if (seq !== local.renderSeq || !container.isConnected) return;
      const base = pdfPage.getViewport({scale:1});
      local.pageRatio = base.width/base.height;
      layoutPage();
      const width = window.innerWidth < 700 ? 1580 : 2000;
      const scale = Math.min(width/base.width, Math.sqrt(4200000/(base.width*base.height)));
      const viewport = pdfPage.getViewport({scale});
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      renderTask = pdfPage.render({canvasContext:canvas.getContext("2d"), viewport});
      // Render and resolve verse boundaries concurrently, then reveal the masked page.
      const index = async () => {
        const words = calibrated() ? await pageWords(doc, page) : [];
        return { words, links: await verseLinks(doc, page, words, pageRange) };
      };
      const [, mapping] = await Promise.all([renderTask.promise, index()]);
      if (seq !== local.renderSeq || !container.isConnected) return;
      local.words = mapping.words;
      local.links = mapping.links;
      renderTask = null;
      pdfPage.cleanup();
      cached = canvas;
      ready();
    } catch (err) {
      if (seq !== local.renderSeq) return;
      local.pdfStatus = "error";
      local.pdfErrorMsg = err.message;
      if (statusBox) {
        statusBox.style.display = "flex";
        statusBox.innerHTML = `<div style="text-align:center; padding:20px;"><strong style="color:var(--jali);">Gagal memuat file PDF sumber</strong><p style="font-size:12.5px; color:var(--text-secondary);">${esc(err.message)}</p></div>`;
      }
    }
  }

  function render() {
    if (!container.isConnected) return;
    const key = local.bookId + ":" + local.page;
    const stage = $(".book-stage-outer");
    if (key !== previousKey) {
      cached = null;
      local.words = [];
      local.links.clear();
      previousScroll = [0,0];
      previousKey = key;
      if (!calibrated() && maskTools.includes(local.tool)) {
        local.panel = "";
        local.tool = "pan";
      }
    } else if (stage) previousScroll = [stage.scrollLeft,stage.scrollTop];
    const optionsOpen = $(".reader-options")?.open;
    const state = getState();
    const book = currentBook();
    const annotationKey = getAnnotationKey(studentId, local.bookId, local.page);
    if (!editable && studentId && isGasConnected() && !annotationLoads.has(annotationKey)) {
      const request = {};
      annotationLoads.set(annotationKey, request);
      fetchAnnotationFromDrive(studentId, local.bookId, local.page).then((remoteData) => {
        if (annotationLoads.get(annotationKey) !== request || !remoteData || !container.isConnected) return;
        updateStateQuiet((current) => { current.annotations[annotationKey] = remoteData; });
        if (local.bookId + ":" + local.page === previousKey) render();
      }).catch((error) => console.warn("Gagal memuat anotasi GAS:", error));
    }
    const sharePins = activeBoard()?.visible ?? (!followTeacherMode || state.activeSession?.showAnnotationsOnStudent !== false);
    const pageData = data();
    const pins = sharePins ? pageData.pins || [] : [];
    const strokes = studentSeesInk() ? pageData.strokes || [] : [];
    const blurRegions = studentSeesMasks() ? pageData.blurRegions || [] : [];
    const annotatedPages = getAnnotatedPagesForBook(studentId, local.bookId);
    const rot = currentRotation();

    const pinsVisible = followTeacherMode
      ? !(activeBoard()?.hidden ?? Boolean(state.activeSession?.hidePins))
      : !local.hidePins;

    const showAyatBlurTools = !followTeacherMode && (editable || calibrated());
    const isOpaqueBlurView = followTeacherMode || !editable || local.studentBlurPreview;


    const selectedPin = pins.find((p) => p.id === local.selectedPinId) || null;
    const selectedPinIndex = selectedPin ? pins.findIndex((p) => p.id === selectedPin.id) + 1 : 0;

    const {firstSurah, firstAyah, lastSurah, lastAyah} = pageRange(local.page);
    const pageTitle = calibrated() && !localDoc
      ? `${getSurahByNum(firstSurah).name} ${firstAyah}–${firstSurah===lastSurah ? "" : getSurahByNum(lastSurah).name+" "}${lastAyah}`
      : book.title;
    const viewer = getCurrentUser();
    const visibleBookCatalog = viewer?.role === "siswa" || viewer?.role === "wali"
      ? getBooksAvailableToStudents()
      : state.books;
    const bookOptions = visibleBookCatalog
      .map((b) => `<option value="${esc(b.id)}" ${b.id === local.bookId ? "selected" : ""}>${esc(b.title)}</option>`)
      .join("");

    const selfMaskClass =
      !editable && !followTeacherMode
        ? local.selfMaskLevel === "full"
          ? "pdf-mask-full"
          : local.selfMaskLevel === "partial"
            ? "pdf-mask-partial"
            : ""
        : "";

    container.innerHTML = `
      ${
        !followTeacherMode
          ? `<details class="reader-options" ${optionsOpen ? "open" : ""}>
             <summary>${icon("bookOpen")}<strong>${esc(pageTitle)}</strong><span>Atur buku ${icon("sliders")}</span></summary>
             <div class="reader-toolbar">
               <div class="row" style="gap:8px;">
                 ${
                   allowBookSwitch
                     ? `<select class="select" id="reader-book-select" style="width:auto; min-width:205px; max-width:255px; padding:6px 10px; font-size:13px; font-weight:600;">
                          ${bookOptions}
                        </select>`
                     : `<span class="badge badge-primary">${esc(book.title)}</span>`
                 }
                 ${
                   local.bookId === "book_quran"
                     ? `<select class="select" id="reader-surah-jump" title="Surat sesuai halaman PDF (terkalibrasi)" style="width:auto; max-width:225px; padding:6px 9px; font-size:12.5px; font-weight:600;">
                          ${buildSurahOptionsHtml(getSurahForPdfPage(local.page).num)}
                        </select>`
                     : isIqroBook(local.bookId)
                       ? (() => {
                           const loc = getBookLocationFromPdfPage(local.bookId, local.page);
                           return `
                             <select class="select" id="reader-iqro-jilid" title="Pilih Jilid Iqro'" style="width:auto; padding:6px 8px; font-size:12.5px; font-weight:600;">
                               ${buildIqroJilidOptionsHtml(loc.jilid)}
                             </select>
                             <select class="select" id="reader-cal-bookpage" title="Halaman cetak Iqro'" style="width:auto; padding:6px 8px; font-size:12.5px; font-weight:600;">
                               ${buildCalibratedBookPageOptionsHtml(local.bookId, loc.bookPage, { jilid: loc.jilid })}
                             </select>`;
                         })()
                       : isUmmiBook(local.bookId)
                         ? (() => {
                             const loc = getBookLocationFromPdfPage(local.bookId, local.page);
                             return `
                               <select class="select" id="reader-cal-bookpage" title="Halaman cetak UMMI (1–40)" style="width:auto; padding:6px 8px; font-size:12.5px; font-weight:600;">
                                 ${buildCalibratedBookPageOptionsHtml(local.bookId, loc.bookPage)}
                               </select>`;
                           })()
                         : `<select class="select" id="reader-page-dropdown" style="width:auto; padding:6px 9px; font-size:12.5px; font-weight:600;">
                              ${buildPageOptionsHtml(local.totalPages || book.pageCount || 30, local.page)}
                            </select>`
                 }

                 <div class="tool-group">
                   <button class="tool-btn" id="reader-prev10">−10 hal.</button>
                   <button class="tool-btn" id="reader-next10">+10 hal.</button>
                 </div>
                 <div class="tool-group" title="Putar PDF">
                   <button type="button" class="tool-btn" id="reader-rot-ccw">${icon("rotateCcw")}</button>
                   <span id="reader-rot-badge" style="font-size:11.5px; font-weight:700; padding:0 4px;">${rot}°</span>
                   <button type="button" class="tool-btn" id="reader-rot-cw">${icon("rotateCw")}</button>
                 </div>

               </div>

               <div class="row" style="gap:8px;">
                 <form id="reader-search-form" class="row" style="gap:4px; flex-wrap:nowrap;">
                   <input type="text" id="reader-search-input" class="input" value="${esc(local.searchQuery)}" placeholder="${calibrated() ? "Hal. atau 2:255" : "Halaman / teks"}" style="width:155px; padding:5px 9px; font-size:12.5px;" />
                   <button type="submit" class="btn btn-secondary btn-sm">${icon("search")}</button>
                 </form>
                 <label class="btn btn-ghost btn-sm" style="cursor:pointer; border:1px solid var(--border);">
                   ${icon("upload")} PDF Lain
                   <input type="file" accept="application/pdf" id="reader-pdf-upload" style="display:none;" />
                 </label>
               </div>
             </div>

             <div class="reader-toolbar">
               <div class="row">
                 ${!editable ? `<button class="btn btn-secondary" id="reader-toggle-pins">${local.hidePins ? "Tampilkan pin" : "Sembunyikan pin"}</button>` : ""}
                 ${
                   !editable && mode === "tahfidz"
                     ? `<div class="tool-group" style="background:#fff;" title="Latihan Mandiri Tutup Halaman">
                          <button type="button" class="tool-btn ${local.selfMaskLevel === "off" ? "active" : ""}" data-self-mask="off">${icon("eye")} Terbuka</button>
                          <button type="button" class="tool-btn ${local.selfMaskLevel === "partial" ? "active" : ""}" data-self-mask="partial">Samar</button>
                          <button type="button" class="tool-btn ${local.selfMaskLevel === "full" ? "active" : ""}" data-self-mask="full">${icon("eyeOff")} Tutup</button>
                        </div>`
                     : ""
                 }
               </div>

               <div class="row" style="gap:6px;">
                 <span style="font-size:12px; font-weight:600; color:var(--text-muted);">Halaman Ber-Anotasi:</span>
                 ${
                   annotatedPages.length === 0
                     ? `<span style="font-size:12px; color:var(--text-muted);">Belum ada</span>`
                     : annotatedPages
                         .map(
                           (ap) => `
                           <button type="button" class="tag-chip ${ap.page === local.page ? "selected lazim" : ""}" data-jump-ann-page="${ap.page}">
                             PDF ${ap.page} (${ap.pinCount})
                           </button>`
                         )
                         .join("")
                 }
               </div>
             </div>
             </details>`
          : ""
      }

      <div id="pdf-search-results-slot"></div>

      <div class="${followTeacherMode ? "follow-layout" : "reader-layout"}">
        <div class="reader-column">
          ${followTeacherMode ? "" : readerHeader(local, false, (() => {
            if (!editable || book.id !== "book_quran") return "";
            const curS = getSurahForPdfPage(local.page) || getSurahByNum(1);
            const defaultAyah = curS?.num === firstSurah ? (firstAyah || 1) : 1;
            return `<span class="reader-divider"></span>
              <span class="reader-surah-nav">
                <select id="reader-bar-surah" aria-label="Pilih Surat" title="Pindah Surat" style="max-width:135px; height:28px; font-size:12px; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text-primary); padding:0 4px;">
                  ${buildSurahOptionsHtml(curS?.num || 1)}
                </select>
                <input type="number" inputmode="numeric" id="reader-bar-ayah" aria-label="Ayat" title="Nomor Ayat" min="1" max="${curS?.ayahCount || 286}" value="${defaultAyah}" style="width:48px; height:28px; font-size:12px; text-align:center; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text-primary);">
                <button type="button" id="reader-bar-go-ayah" title="Pindah ke Surat & Ayat" style="font-size:12px; padding:0 8px;">Ke</button>
              </span>`;
          })())}
          <div class="reader-view">
          <div class="book-stage-outer">
            <div class="book-page-frame" id="book-page-frame">
              <div class="reader-paper">
              <canvas id="pdf-real-canvas" class="pdf-canvas-layer active ${selfMaskClass}"></canvas>
              <div id="pdf-loading-overlay" class="pdf-loading-overlay">
                <div>Memuat buku PDF sumber...</div>
              </div>

              <!-- Visual Per-Ayat / Per-Line Blur Layer (sits above PDF canvas, below strokes & pins) -->
              <div id="blur-regions-layer" class="blur-regions-layer">
                ${blurRegions
                  .map((reg) => {
                    const cls = reg.blurred
                      ? isOpaqueBlurView
                        ? "blur-region opaque"
                        : "blur-region teacher-peek"
                      : editable
                        ? "blur-region revealed-teacher"
                        : "blur-region revealed-student";
                    return `<div class="${cls}" style="left:${reg.x}%; top:${reg.y}%; width:${reg.w}%; height:${reg.h}%;"></div>`;
                  })
                  .join("")}
                <div id="live-blur-draft" class="blur-draft-rect" style="display:none;"></div>
              </div>

              <div id="word-layer" class="blur-regions-layer"></div>
              <svg id="draw-svg-layer" class="draw-svg-layer" viewBox="0 0 100 100" preserveAspectRatio="none">
                <g id="saved-strokes">${strokesToSvgMarkup(strokes)}</g>
                <path id="live-stroke-path" fill="none" stroke-linecap="round" stroke-linejoin="round" />
              </svg>

              <div id="interaction-layer" class="interaction-layer mode-${local.tool}">
                ${
                  editable && local.tool === "blur"
                    ? blurRegions
                        .map(
                          (reg) => `
                          <div class="blur-ctrl-strip" style="left:${reg.x}%; top:${reg.y}%; width:${reg.w}%;">
                            <button type="button" class="blur-region-pill ${reg.blurred ? "is-blurred" : "is-open"}" data-toggle-blur="${esc(reg.id)}" title="Klik untuk ${reg.blurred ? "buka (unblur)" : "tutup (blur)"} di layar siswa">
                              ${reg.blurred ? "🔒" : "👁️"} ${esc(reg.label || "Ayat")}
                            </button>
                            <button type="button" class="blur-region-del" data-del-blur="${esc(reg.id)}" title="Hapus blok blur">×</button>
                          </div>`
                        )
                        .join("")
                    : ""
                }
                ${
                  pinsVisible
                    ? pins
                        .map((p, idx) => {
                          const errs = getPinErrors(p);
                          const sev = getPinSeverity(p);
                          return `
                            <button
                              type="button"
                              class="annotation-pin ${sev} ${local.selectedPinId === p.id ? "selected" : ""} ${editable ? "draggable-pin" : ""}"
                              style="left:${p.x}%; top:${p.y}%;"
                              data-pin-id="${esc(p.id)}"
                              title="${esc(
                                editable
                                  ? `${errs.map((e) => e.templateLabel).join(" + ")} — Tap untuk Edit, Geser untuk Pindah`
                                  : errs.map((e) => e.templateLabel).join(" + ")
                              )}"
                            >
                              ${idx + 1}
                              ${errs.length > 1 ? `<span class="pin-multi-badge">×${errs.length}</span>` : ""}
                              ${p.audioDataUrl || p.audioFileId ? `<span class="pin-audio-dot" title="Ada rekaman suara"></span>` : ""}
                            </button>`;
                        })
                        .join("")
                    : ""
                }
              </div>
              </div>
            </div>
          </div>
          ${!followTeacherMode && showAyatBlurTools ? readerDock(
            local, editable, showAyatBlurTools, strokes, pins, blurRegions,
            editable && sessionId && state.activeSession?.id === sessionId ? state.activeSession : null,
          ) : ""}
          </div>

          ${
            !followTeacherMode && selectedPin
              ? (() => {
                  const errs = getPinErrors(selectedPin);
                  return `
                    <div class="card pin-detail" style="margin-top:12px; border:1.5px solid var(--primary); background:#fff;">
                      <div class="card-body" style="padding:14px 16px;">
                        <div class="row-between" style="margin-bottom:8px;">
                          <div class="row" style="gap:6px;">
                            <span class="badge badge-primary">Pin #${selectedPinIndex} Dipilih</span>
                            ${errs
                              .map((e) => {
                                const cm = categoryMeta(e.category);
                                return `<span class="badge ${cm.badgeClass}">${esc(cm.label)}: ${esc(e.templateLabel)}</span>`;
                              })
                              .join("")}
                          </div>
                          <div class="row" style="gap:6px;">
                            ${
                              editable
                                ? `<button type="button" class="btn btn-soft btn-sm" id="btn-detail-edit-pin">${icon("pen")} Edit Pin</button>`
                                : ""
                            }
                            <button type="button" class="btn btn-ghost btn-sm" id="close-selected-pin">Tutup Detail</button>
                          </div>
                        </div>
                        ${
                          selectedPin.snapshotDataUrl
                            ? `<img src="${selectedPin.snapshotDataUrl}" alt="Cuplikan ayat/huruf pin" style="max-width:260px; width:100%; border-radius:8px; border:1px solid var(--border); margin:6px 0 8px; display:block;" />`
                            : ""
                        }
                        <div style="font-size:13.5px; color:var(--text); margin-bottom:6px;">
                          <strong>Catatan Guru:</strong> ${
                            selectedPin.note
                              ? esc(selectedPin.note)
                              : `<span style="color:var(--text-muted); font-style:italic;">Belum ada catatan tambahan (lihat panduan template di bawah).</span>`
                          }
                        </div>
                        ${
                          errs.some((e) => e.tip)
                            ? `<div style="font-size:12px; color:var(--text-secondary); background:var(--surface-subtle); padding:8px 10px; border-radius:8px; margin-bottom:8px;">
                                 ${errs.filter((e) => e.tip).map((e) => `<div>• <strong>${esc(e.templateLabel)}:</strong> ${esc(e.tip)}</div>`).join("")}
                               </div>`
                            : ""
                        }
                        ${
                          typeof selectedPin.audioOffsetMs === "number"
                            ? `<div style="margin-bottom:8px;">
                                 <button type="button" class="btn btn-primary btn-sm" id="btn-play-pin-synced-audio">
                                   ▶ Dengarkan Momen Rekaman Guru (${formatAudioTime(selectedPin.audioOffsetMs)})
                                 </button>
                               </div>`
                            : ""
                        }
                        ${
                          selectedPin.audioDataUrl
                            ? `<div class="audio-pill">
                                 <span style="font-size:12px; font-weight:700; color:var(--primary);">Contoh Bacaan Guru (Pin):</span>
                                 <audio controls preload="auto" src="${selectedPin.audioDataUrl}"></audio>
                               </div>`
                            : selectedPin.audioFileId
                              ? `<div data-reader-pin-audio="${esc(selectedPin.audioFileId)}"></div>`
                              : ""
                        }
                      </div>
                    </div>`;
                })()
              : ""
          }

          ${followTeacherMode ? "" : `<div class="reader-hint">${
            editable ? "Geser untuk membaca. Ketuk pin untuk mengedit, tahan dan geser untuk memindahkannya." :
            "Ketuk pin untuk membaca koreksi dan mendengar contoh guru."}</div>`}
        </div>

        ${
          !followTeacherMode
            ? `<aside class="annotation-sidebar">
                 <div class="card-header" style="padding:13px 15px;">
                   <div>
                     <div class="card-title" style="font-size:14px;">${icon("pin")} Anotasi PDF Hal. ${local.page}</div>
                     <div class="card-subtitle">${pins.length} pin • ${pins.reduce((acc, p) => acc + getPinErrors(p).length, 0)} total kesalahan</div>
                   </div>
                   ${
                     editable
                       ? `<button type="button" class="btn btn-ghost btn-sm" id="reader-clear-strokes" ${strokes.length ? "" : "hidden"} style="color:var(--jali);">Hapus Coretan</button>`
                       : ""
                   }
                 </div>
                 <div class="annotation-list">
                   ${
                     pins.length === 0
                       ? `<div class="empty-state" style="padding:28px 14px;">
                            <p style="margin:0 0 6px; font-weight:600; color:var(--text-secondary);">Belum ada anotasi di halaman ini</p>
                            <p style="margin:0; font-size:12px;">${
                              editable
                                ? "Klik pada kata/huruf di PDF untuk menempel Pin Cepat."
                                : "Pilih halaman ber-anotasi di toolbar atas."
                            }</p>
                          </div>`
                       : pins
                           .map((p, idx) => {
                             const errs = getPinErrors(p);
                             return `
                               <div class="ann-item ${local.selectedPinId === p.id ? "selected" : ""}" data-select-pin="${esc(p.id)}">
                                 <div class="row-between" style="margin-bottom:7px;">
                                   <div class="row" style="gap:5px;">
                                     <span class="badge badge-neutral" style="font-weight:800;">Pin #${idx + 1}</span>
                                     ${errs.length > 1 ? `<span class="badge badge-primary">${errs.length} kesalahan</span>` : ""}
                                     ${p.audioDataUrl || p.audioFileId ? `<span class="badge badge-success">${icon("mic")} Suara</span>` : ""}
                                   </div>
                                   ${
                                     editable
                                       ? `<div class="row" style="gap:2px;">
                                            <button type="button" class="btn btn-ghost btn-icon" data-edit-pin="${esc(p.id)}" title="Edit / Rekam suara pin" style="width:26px; height:26px; color:var(--primary);">${icon("pen")}</button>
                                            <button type="button" class="btn btn-ghost btn-icon" data-del-pin="${esc(p.id)}" title="Hapus pin" style="width:26px; height:26px; color:var(--text-muted);">${icon("trash")}</button>
                                          </div>`
                                       : ""
                                   }
                                 </div>
                                 <div class="quick-tags" style="margin-bottom:7px;">
                                   ${errs
                                     .map((e) => {
                                       const cm = categoryMeta(e.category);
                                       return `<span class="badge ${cm.badgeClass}" style="white-space:normal; text-align:left;">${esc(e.templateLabel)}</span>`;
                                     })
                                     .join("")}
                                 </div>
                                 <div style="font-size:12.5px; color:var(--text-secondary); line-height:1.5;">
                                   ${
                                     p.note
                                       ? esc(p.note)
                                       : `<span style="color:var(--text-muted); font-style:italic;">Template cepat — tap pin untuk lengkapi detail/suara.</span>`
                                   }
                                 </div>
                                 ${
                                   typeof p.audioOffsetMs === "number"
                                     ? `<button type="button" class="btn btn-primary btn-sm" style="margin-top:6px;" data-sidebar-play-pin="${esc(p.id)}">▶ Dengarkan (${formatAudioTime(p.audioOffsetMs)})</button>`
                                     : ""
                                 }
                                 ${
                                   p.audioDataUrl
                                     ? `<div class="audio-pill" style="margin-top:8px;"><audio controls preload="auto" src="${p.audioDataUrl}"></audio></div>`
                                     : p.audioFileId
                                       ? `<div data-reader-pin-audio="${esc(p.audioFileId)}"></div>`
                                       : ""
                                 }
                               </div>`;
                           })
                           .join("")
                   }
                 </div>
               </aside>`
            : ""
        }
      </div>
    `;

    local.dockObserver?.disconnect();
    const dock = $(".reader-dock");
    if (dock) {
      local.dockObserver = new ResizeObserver(() => {
        container.style.setProperty("--dock", (dock.offsetHeight+20)+"px");
      });
      local.dockObserver.observe(dock);
    }
    container.classList.toggle("tools-collapsed", local.collapsed);
    container.classList.toggle("has-tools", !!$(".reader-dock"));
    const full = $("#reader-full");
    if (full) {
      if (fullReader === container) {
        full.setAttribute("aria-label","Keluar dari layar penuh");
        full.title = "Keluar dari layar penuh";
      }
      full.onclick = () => setFullScreen(container, fullReader !== container);
      // Pada layar sentuh, klik berikutnya setelah drag bisa dibatalkan browser.
      full.addEventListener("touchend", e => {
        if (!e.cancelable || e.touches.length) return;
        const t = e.changedTouches[0];
        if (!full.contains(document.elementFromPoint(t.clientX,t.clientY))) return;
        e.preventDefault();
        full.click();
      }, {passive:false});
    }
    layoutPage();

    // ----- Bind Toolbar Navigation (when not in followTeacherMode) -----
    container.querySelector("#reader-book-select")?.addEventListener("change", (e) => {
      const viewerRole = getCurrentUser()?.role;
      if ((viewerRole === "siswa" || viewerRole === "wali") && !isBookAvailableToStudents(e.target.value)) {
        e.target.value = local.bookId;
        showToast("Buku ini belum tersedia untuk siswa.");
        return;
      }
      local.bookId = e.target.value;
      localDoc?.destroy().catch(err => console.warn(err));
      localDoc = null;
      local.page = isIqroBook(local.bookId)
        ? getCalibratedBookPdfPage(local.bookId, 5, 1)
        : isUmmiBook(local.bookId)
          ? getCalibratedBookPdfPage(local.bookId, 1)
          : 1;
      local.totalPages = null;
      local.selectedPinId = null;
      local.searchResults = null;
      readerPrefs.selectedPinId = null;
      onContextChange?.({ bookId: local.bookId, page: local.page });
      render();
    });

    container.querySelector("#reader-page-dropdown")?.addEventListener("change", (e) => goToPage(Number(e.target.value)));
    const barSurah = container.querySelector("#reader-bar-surah");
    const barAyah = container.querySelector("#reader-bar-ayah");
    const jumpBarSurahAyah = () => {
      if (!barSurah) return;
      const sNum = Number(barSurah.value) || 1;
      const sInfo = getSurahByNum(sNum);
      const aNum = Math.max(1, Math.min(sInfo?.ayahCount || 286, Number(barAyah?.value) || 1));
      if (barAyah && sInfo) barAyah.max = String(sInfo.ayahCount);
      const targetPg = getCalibratedQuranPdfPage(sNum, aNum);
      if (targetPg) goToPage(targetPg);
    };
    barSurah?.addEventListener("change", () => {
      if (barAyah) barAyah.value = "1";
      jumpBarSurahAyah();
    });
    container.querySelector("#reader-bar-go-ayah")?.addEventListener("click", jumpBarSurahAyah);
    barAyah?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); jumpBarSurahAyah(); }
    });
    container.querySelector("#reader-iqro-jilid")?.addEventListener("change", (e) => {
      const j = Number(e.target.value);
      const info = getIqroJilidInfo(j);
      const pdfPg = getCalibratedBookPdfPage(local.bookId, info.firstBookPage, j);
      goToPage(pdfPg);
      showToast(`Membuka ${info.label} — Hal. ${info.firstBookPage} (PDF p.${pdfPg}).`);
    });
    container.querySelector("#reader-cal-bookpage")?.addEventListener("change", (e) => {
      const bp = Number(e.target.value);
      const j = Number(container.querySelector("#reader-iqro-jilid")?.value || 1);
      goToPage(getCalibratedBookPdfPage(local.bookId, bp, j));
    });
    container.querySelector("#reader-surah-jump")?.addEventListener("change", (e) => {
      const sNum = Number(e.target.value);
      if (!sNum) return;
      const targetPg = getCalibratedQuranPdfPage(sNum, 1, local.totalPages || 569);
      goToPage(targetPg);
      showToast(`Membuka QS. ${getSurahByNum(sNum).name} (Hal. ${targetPg}).`);
    });

    container.querySelector("#reader-prev-page")?.addEventListener("click", () => goToPage(local.page - 1));
    container.querySelector("#reader-next-page")?.addEventListener("click", () => goToPage(local.page + 1));
    container.querySelector("#reader-prev10")?.addEventListener("click", () => goToPage(local.page - 10));
    container.querySelector("#reader-next10")?.addEventListener("click", () => goToPage(local.page + 10));

    const pageInput = container.querySelector("#reader-page-input");
    pageInput?.addEventListener("change", () => goToPage(pageInput.value));
    pageInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        goToPage(pageInput.value);
      }
    });

    container.querySelector("#reader-rot-ccw")?.addEventListener("click", () => setRotation(-90));
    container.querySelector("#reader-rot-cw")?.addEventListener("click", () => setRotation(90));
    const zoomOutBtn = $("#reader-zoom-out");
    const zoomInBtn = $("#reader-zoom-in");
    const fitBtn = $("#reader-fit");
    if (zoomOutBtn) zoomOutBtn.onclick = () => zoomTo(local.zoom-0.25);
    if (zoomInBtn) zoomInBtn.onclick = () => zoomTo(local.zoom+0.25);
    if (fitBtn) fitBtn.onclick = () => zoomTo(1);

    container.querySelector("#reader-search-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      local.searchQuery = container.querySelector("#reader-search-input")?.value || "";
      runPdfSearch(local.searchQuery);
    });

    container.querySelectorAll("[data-jump-ann-page]").forEach((btn) => {
      btn.addEventListener("click", () => goToPage(Number(btn.dataset.jumpAnnPage)));
    });

    container.querySelector("#reader-pdf-upload")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        showToast("Memuat file PDF...");
        const pdfjsLib = await ensurePdfJs();
        const arrayBuf = await file.arrayBuffer();
        const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuf }).promise;
        localDoc?.destroy().catch(err => console.warn(err));
        localDoc = pdfDoc;
        local.practice.clear();
        previousKey = "";
        local.page = 1;
        local.totalPages = pdfDoc.numPages;
        showToast(`PDF "${file.name}" dimuat (${pdfDoc.numPages} halaman).`);
        render();
      } catch (err) {
        showToast(`Gagal memuat PDF: ${err.message}`);
      }
    });

    // Hide / Show Pins toggle
    container.querySelector("#reader-toggle-pins")?.addEventListener("click", () => {
      local.hidePins = !local.hidePins;
      readerPrefs.hidePins = local.hidePins;
      render();
    });

    // Offline Student Self-Masking
    container.querySelectorAll("[data-self-mask]").forEach((btn) => {
      btn.addEventListener("click", () => {
        local.selfMaskLevel = btn.dataset.selfMask;
        readerPrefs.selfMaskLevel = local.selfMaskLevel;
        render();
      });
    });

    // Alat mengambang. Geser tetap tersedia saat halaman diperbesar.
    function useTool(tool) {
      local.tool = tool;
      if (editable) readerPrefs.tool = tool;
      local.panel = maskTools.includes(tool) ? "mask" : "";
      local.collapsed = false;
      render();
    }
    container.querySelectorAll("[data-tool]").forEach(b => b.onclick = () => useTool(b.dataset.tool));
    container.querySelectorAll("[data-share]").forEach(button => button.onclick = () => {
      const field = button.dataset.share;
      const next = button.getAttribute("aria-pressed") !== "true";
      updateStateRemote(st => {
        if (st.activeSession?.id !== sessionId) return;
        st.activeSession[field] = next;
        if (field === "showAnnotationsOnStudent") st.activeSession.hidePins = false;
      });
      render();
      showToast(button.textContent.trim() + (next ? " ditampilkan di layar siswa." : " disembunyikan dari layar siswa."));
    });
    container.querySelectorAll("[data-open]").forEach(b => b.onclick = () => {
      const key = b.dataset.open;
      if (key === "mask" && !maskTools.includes(local.tool)) {
        useTool(local.words.length ? "ayah" : editable ? "blur" : "ayah");
        return;
      }
      local.panel = local.panel === key ? "" : key;
      render();
    });
    $("#reader-hide-tools")?.addEventListener("click", () => {
      local.collapsed = true;
      container.classList.add("tools-collapsed");
    });
    $("#reader-show-tools")?.addEventListener("click", () => {
      local.collapsed = false;
      container.classList.remove("tools-collapsed");
    });
    container.querySelectorAll("[data-color]").forEach(b => b.onclick = () => {
      readerPrefs.color = local.color = b.dataset.color;
      useTool(["pen","dot","highlighter"].includes(local.tool) ? local.tool : "pen");
    });
    function repaintInk() {
      const ink = data().strokes || [];
      $("#saved-strokes").innerHTML = strokesToSvgMarkup(ink);
      $("#live-stroke-path").removeAttribute("d");
      const undoBtn = $("#reader-undo-stroke");
      const clearBtn = $("#reader-clear-strokes");
      if (undoBtn) undoBtn.disabled = !ink.length;
      if (clearBtn) clearBtn.hidden = !ink.length;
    }
    $("#reader-undo-stroke")?.addEventListener("click", () => {
      persistPageData(p => p.strokes.pop());
      repaintInk();
    });
    $("#reader-clear-strokes")?.addEventListener("click", () => {
      if (!confirm("Hapus semua coretan di halaman ini?")) return;
      persistPageData(p => { p.strokes = []; });
      repaintInk();
    });

    function bulkMask(action) {
      if (local.tool === "blur" && editable) {
        persistPageData(p => {
          if (action === "next") {
            const r = p.blurRegions.find(r => r.blurred);
            if (r) r.blurred = false;
          } else p.blurRegions.forEach(r => r.blurred = action === "close");
        });
        render();
      } else if (local.words.length) {
        if (action === "next") {
          const w = local.words[hiddenWords()[0]];
          if (w) selectWord(w,true);
          else paintMasks("Semua kata sudah terbuka.");
        } else applyMask(action === "close" ? local.words.map(w => w.index) : []);
      }
    }
    $("#btn-blur-reveal-next")?.addEventListener("click", () => bulkMask("next"));
    $("#btn-blur-all")?.addEventListener("click", () => bulkMask("close"));
    $("#btn-unblur-all")?.addEventListener("click", () => bulkMask("open"));
    $("#btn-clear-blur")?.addEventListener("click", () => {
      if (!confirm("Hapus semua kotak manual di halaman ini?")) return;
      persistPageData(p => { p.blurRegions = []; });
      render();
    });
    $("#btn-toggle-student-preview")?.addEventListener("click", () => {
      readerPrefs.studentBlurPreview = local.studentBlurPreview = !local.studentBlurPreview;
      render();
    });

    // Click individual blur toggle pill or delete button (in Teacher mode)
    if (editable) {
      container.querySelectorAll("[data-del-blur]").forEach((btn) => {
        btn.addEventListener("pointerdown", (e) => e.stopPropagation());
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const bid = btn.dataset.delBlur;
          persistPageData((p) => {
            p.blurRegions = (p.blurRegions || []).filter((r) => r.id !== bid);
          });
          render();
        });
      });

      container.querySelectorAll("[data-toggle-blur]").forEach((btn) => {
        btn.addEventListener("pointerdown", (e) => e.stopPropagation());
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const bid = btn.dataset.toggleBlur;
          persistPageData((p) => {
            const target = (p.blurRegions || []).find((r) => r.id === bid);
            if (target) target.blurred = !target.blurred;
          });
          render();
        });
      });
    }

    // ----- Pin Drag-to-Reposition & Tap-to-Edit -----
    const interLayer = container.querySelector("#interaction-layer");
    const viewport = $(".book-stage-outer");
    // Pinch untuk memperbesar halaman tanpa ikut memperbesar menu.
    let pinch = null;
    const distance = ([a,b]) => Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    viewport.addEventListener("touchstart", e => {
      if (e.touches.length !== 2) return;
      pinch = {initial:distance(e.touches), zoom:local.zoom};
      local.isDrawing = false;
      local.blurDragStart = null;
      livePath.removeAttribute("d");
      draftBlur.style.display = "none";
    }, {passive:true});
    viewport.addEventListener("touchmove", e => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const [a,b] = e.touches;
      zoomTo(pinch.zoom*distance(e.touches)/Math.max(1,pinch.initial),
        (a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2);
    }, {passive:false});
    viewport.addEventListener("touchend", e => { if (!e.touches.length) pinch=null; }, {passive:true});
    viewport.addEventListener("touchcancel", () => { pinch=null; }, {passive:true});
    // Hindari klik sintetis pada isi dialog yang baru dibuka oleh pointerup.
    if (editable) interLayer.addEventListener("touchend", e => {
      if (e.cancelable && (e.target.closest("[data-pin-id]") || local.tool === "pin")) e.preventDefault();
    }, {passive:false});
    const livePath = container.querySelector("#live-stroke-path");
    const draftBlur = container.querySelector("#live-blur-draft");

    const getRelCoords = (e) => {
      const rect = interLayer.getBoundingClientRect();
      const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
      return pagePoint(x,y,currentRotation());
    };

    container.querySelectorAll("[data-pin-id]").forEach((pinBtn) => {
      const pinId = pinBtn.dataset.pinId;

      if (!editable) {
        pinBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          local.selectedPinId = pinId;
          readerPrefs.selectedPinId = pinId;
          render();
        });
        return;
      }

      // Editable mode: distinguish Drag (>=5px) to move pin vs Tap (<5px) to Edit Pin!
      pinBtn.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        let dragged = false;
        let lastRel = null;
        pinBtn.setPointerCapture(e.pointerId);

        const onMove = (me) => {
          const dist = Math.hypot(me.clientX - startClientX, me.clientY - startClientY);
          if (dist >= 5) {
            dragged = true;
            pinBtn.classList.add("dragging");
            lastRel = getRelCoords(me);
            pinBtn.style.left = `${lastRel.x.toFixed(2)}%`;
            pinBtn.style.top = `${lastRel.y.toFixed(2)}%`;
          }
        };

        const onUp = event => {
          pinBtn.removeEventListener("pointermove", onMove);
          pinBtn.removeEventListener("pointerup", onUp);
          pinBtn.removeEventListener("pointercancel", onUp);
          pinBtn.classList.remove("dragging");

          if (event.type === "pointercancel") {
            render();
            return;
          }
          if (dragged && lastRel) {
            persistPageData((p) => {
              const target = p.pins.find((x) => x.id === pinId);
              if (target) {
                target.x = Number(lastRel.x.toFixed(2));
                target.y = Number(lastRel.y.toFixed(2));
              }
            });
            showToast("Posisi pin berhasil digeser.");
          } else {
            // Short tap -> Select & directly open Edit Pin Modal!
            local.selectedPinId = pinId;
            readerPrefs.selectedPinId = pinId;
            openEditPinModal(pinId);
          }
        };

        pinBtn.addEventListener("pointermove", onMove);
        pinBtn.addEventListener("pointerup", onUp);
        pinBtn.addEventListener("pointercancel", onUp);
      });
    });

    // Sidebar pin cards & buttons
    container.querySelectorAll("[data-select-pin]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.tagName === "AUDIO" || e.target.closest("button")) return;
        local.selectedPinId = card.dataset.selectPin;
        readerPrefs.selectedPinId = local.selectedPinId;
        render();
      });
    });

    container.querySelector("#btn-detail-edit-pin")?.addEventListener("click", () => {
      if (local.selectedPinId) openEditPinModal(local.selectedPinId);
    });

    const playPinAudio = async (pin, btn) => {
      if (!pin || typeof pin.audioOffsetMs !== "number") return;
      const st = getState();
      const matchedSess = st.sessions.find((s) => s.id === pin.sessionId) ||
        (st.activeSession?.id === pin.sessionId ? st.activeSession : null);
      const origText = btn ? btn.textContent : "";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "⏳ Memuat…";
      }
      let ok = false;
      try {
        ok = await playSessionAudioAt(
          pin.sessionId,
          pin.audioOffsetMs,
          {
            studentId,
            sessionObj: matchedSess,
            fallbackUrl: matchedSess?.fullRecitationAudioUrl || null,
          },
          3000
        );
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = origText;
        }
      }
      if (!ok) showToast("Rekaman sesi belum tersedia di server/perangkat ini.", "error");
    };

    container.querySelector("#btn-play-pin-synced-audio")?.addEventListener("click", (e) => {
      playPinAudio(selectedPin, e.currentTarget);
    });

    container.querySelectorAll("[data-sidebar-play-pin]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const pin = pins.find((p) => p.id === btn.dataset.sidebarPlayPin);
        playPinAudio(pin, btn);
      });
    });

    container.querySelectorAll("[data-reader-pin-audio]").forEach(async (slot) => {
      const fileId = slot.dataset.readerPinAudio;
      if (!fileId || slot.dataset.loaded) return;
      slot.dataset.loaded = "1";
      const url = await resolveMediaDataUrl(studentId, fileId, null);
      if (url && slot.isConnected) {
        slot.innerHTML = `<div class="audio-pill" style="margin-top:6px;"><span style="font-size:11.5px; font-weight:700; color:var(--primary);">Contoh Bacaan Guru (Pin):</span><audio controls preload="none" src="${url}"></audio></div>`;
      } else if (slot.isConnected) {
        slot.innerHTML = "";
      }
    });

    container.querySelector("#close-selected-pin")?.addEventListener("click", () => {
      local.selectedPinId = null;
      readerPrefs.selectedPinId = null;
      render();
    });

    container.querySelectorAll("[data-edit-pin]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openEditPinModal(btn.dataset.editPin);
      });
    });

    container.querySelectorAll("[data-del-pin]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const delId = btn.dataset.delPin;
        persistPageData((p) => {
          p.pins = p.pins.filter((x) => x.id !== delId);
        });
        if (local.selectedPinId === delId) {
          local.selectedPinId = null;
          readerPrefs.selectedPinId = null;
        }
        render();
        showToast("Pin koreksi dihapus.");
      });
    });

    // Tap hanya setelah jari diangkat. Scroll native membatalkan pointer.
    if (!followTeacherMode && interLayer) {
      let pointer = null;
      let start = null;
      const finishTap = pt => {
        if (local.tool === "word" || local.tool === "ayah") {
          const word = wordAt(local.words,pt);
          if (word) selectWord(word);
          else paintMasks("Ketuk tepat di atas kata.");
        } else if (editable && local.tool === "pin") openAddPinModal(pt.x,pt.y);
        else if (editable && local.tool === "dot") {
          persistPageData(p => p.strokes.push({
            id:uid("str"), tool:"dot", color:local.color, points:[pt], ratio:local.pageRatio,
            sessionId: sessionId || null, createdAt: new Date().toISOString(),
          }));
          repaintInk();
        } else if (editable && local.tool === "eraser") {
          const hit = [...data().strokes].reverse().find(st => st.points.some((p,i) => {
            const a = st.points[i-1] || p;
            const dx = p.x-a.x, dy = (p.y-a.y)/local.pageRatio;
            const x = pt.x-a.x, y = (pt.y-a.y)/local.pageRatio;
            const t = Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy || 1)));
            return Math.hypot(x-dx*t,y-dy*t) < (st.tool==="highlighter" ? 3.5 : 2);
          }));
          if (hit) {
            persistPageData(p => {p.strokes = p.strokes.filter(s => s !== hit);});
            repaintInk();
          }
        }
      };
      interLayer.addEventListener("pointerdown", (e) => {
        if (e.target.closest("[data-pin-id],.blur-ctrl-strip") || local.pdfStatus !== "ready" ||
            pointer !== null || !e.isPrimary || e.button !== 0) return;
        if (local.tool === "pan" && e.pointerType !== "mouse") return;
        const pt = getRelCoords(e);
        pointer = e.pointerId;
        interLayer.setPointerCapture(pointer);
        const stage = $(".book-stage-outer");
        start = {x:e.clientX,y:e.clientY,left:stage.scrollLeft,top:stage.scrollTop};
        if (!editable) return;
        if (local.tool === "blur") {
          local.blurDragStart = pt;
          interLayer.setPointerCapture(e.pointerId);
          if (draftBlur) {
            draftBlur.style.display = "block";
            draftBlur.style.left = `${pt.x}%`;
            draftBlur.style.top = `${pt.y}%`;
            draftBlur.style.width = "0%";
            draftBlur.style.height = "0%";
          }
          return;
        }

        if (local.tool === "pointer") {
          local.isDrawing = true;
          local.activePoints = [pt];
          interLayer.setPointerCapture(e.pointerId);
          if (livePath) {
            livePath.setAttribute("stroke", "#ff2a2a");
            livePath.setAttribute("stroke-width", "2.2");
            livePath.setAttribute("stroke-linecap", "round");
            livePath.setAttribute("stroke-linejoin", "round");
            livePath.setAttribute("stroke-opacity", "0.95");
            livePath.style.filter = "drop-shadow(0 0 5px #ff1e1e) drop-shadow(0 0 11px rgba(255,30,30,0.9))";
            livePath.setAttribute("d", `M ${pt.x.toFixed(2)} ${pt.y.toFixed(2)} L ${(pt.x + 0.01).toFixed(2)} ${pt.y.toFixed(2)}`);
          }
          if (editable) {
            lastPreview = performance.now();
            sendPreview(sessionId, local.bookId, local.page, ["pointer", "#ff2a2a", [[Math.round(pt.x * 100), Math.round(pt.y * 100)]]]);
          }
          return;
        }

        if (local.tool === "pen" || local.tool === "highlighter") {
          local.isDrawing = true;
          local.activePoints = [pt];
          interLayer.setPointerCapture(e.pointerId);
          if (livePath) {
            livePath.style.filter = "";
            livePath.setAttribute("stroke", local.color);
            livePath.setAttribute("stroke-width", local.tool === "highlighter" ? "3.2" : "0.7");
            livePath.setAttribute("stroke-opacity", local.tool === "highlighter" ? "0.34" : "0.9");
            livePath.setAttribute("d", `M ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
          }
        }
      });

      interLayer.addEventListener("pointermove", (e) => {
        if (e.pointerId !== pointer) return;
        if (local.tool === "pan") {
          $(".book-stage-outer").scrollTo(start.left+start.x-e.clientX,start.top+start.y-e.clientY);
          return;
        }
        if (local.blurDragStart && draftBlur) {
          const cur = getRelCoords(e);
          const x = Math.min(local.blurDragStart.x, cur.x);
          const y = Math.min(local.blurDragStart.y, cur.y);
          const w = Math.abs(cur.x - local.blurDragStart.x);
          const h = Math.abs(cur.y - local.blurDragStart.y);
          draftBlur.style.left = `${x}%`;
          draftBlur.style.top = `${y}%`;
          draftBlur.style.width = `${w}%`;
          draftBlur.style.height = `${h}%`;
          return;
        }

        if (!local.isDrawing) return;
        const pt = getRelCoords(e);
        if (local.tool === "pointer") {
          local.activePoints = [...local.activePoints.slice(-7), pt];
          if (livePath) {
            const dStr = local.activePoints.length === 1
              ? `M ${pt.x.toFixed(2)} ${pt.y.toFixed(2)} L ${(pt.x + 0.01).toFixed(2)} ${pt.y.toFixed(2)}`
              : local.activePoints.map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
            livePath.setAttribute("d", dStr);
          }
          if (editable && performance.now() - lastPreview >= 45) {
            lastPreview = performance.now();
            sendPreview(sessionId, local.bookId, local.page, ["pointer", "#ff2a2a", local.activePoints.map((p) => [Math.round(p.x * 100), Math.round(p.y * 100)])]);
          }
          return;
        }
        const last = local.activePoints[local.activePoints.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.35) {
          local.activePoints.push(pt);
          if (editable && performance.now()-lastPreview >= 80) {
            lastPreview = performance.now();
            sendPreview(sessionId,local.bookId,local.page,[local.tool,local.color,
              local.activePoints.slice(-600).map(p=>[Math.round(p.x*100),Math.round(p.y*100)])]);
          }
          livePath.setAttribute("d", livePath.getAttribute("d")+` L ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
        }
      });

      const finishPointer = (e) => {
        if (pointer !== e.pointerId) return;
        if (editable && local.isDrawing) sendPreview(sessionId,local.bookId,local.page,null);
        pointer = null;
        if (local.tool === "pointer") {
          local.isDrawing = false;
          local.activePoints = [];
          if (livePath) {
            livePath.style.filter = "";
            livePath.removeAttribute("d");
          }
          return;
        }
        if (e.type === "pointercancel" || e.type === "lostpointercapture") {
          local.blurDragStart = null;
          local.isDrawing = false;
          local.activePoints = [];
          livePath.removeAttribute("d");
          draftBlur.style.display = "none";
          return;
        }
        if (pinch) return;
        if (Math.hypot(e.clientX-start.x,e.clientY-start.y) < 9) finishTap(getRelCoords(e));
        if (local.blurDragStart) {
          const start = local.blurDragStart;
          local.blurDragStart = null;
          if (draftBlur) draftBlur.style.display = "none";
          const end = getRelCoords(e);
          const x = Math.min(start.x, end.x);
          const y = Math.min(start.y, end.y);
          const w = Math.abs(end.x - start.x);
          const h = Math.abs(end.y - start.y);
          if (w >= 3 && h >= 1.5) {
            persistPageData((p) => {
              const count = (p.blurRegions || []).length + 1;
              p.blurRegions.push({
                id: uid("blur"),
                x: Number(x.toFixed(2)),
                y: Number(y.toFixed(2)),
                w: Number(w.toFixed(2)),
                h: Number(h.toFixed(2)),
                blurred: true,
                label: `Kotak ${count}`,
              });
            });
            render();
            showToast("Blok blur ayat dipasang (tertutup di layar siswa).");
          }
          return;
        }

        if (!local.isDrawing) return;
        local.isDrawing = false;
        if (local.activePoints.length >= 2) {
          const strokeObj = {
            id: uid("str"),
            tool: local.tool,
            color: local.color,
            points: local.activePoints.map((p) => ({
              x: Number(p.x.toFixed(2)),
              y: Number(p.y.toFixed(2)),
            })),
            sessionId: sessionId || null,
            createdAt: new Date().toISOString(),
          };
          persistPageData((p) => {
            p.strokes.push(strokeObj);
          });
        }
        local.activePoints = [];
        repaintInk();
      };

      interLayer.addEventListener("pointerup", finishPointer);
      interLayer.addEventListener("pointercancel", finishPointer);
      interLayer.addEventListener("lostpointercapture", finishPointer);
    }

    renderSearchPanel();
    renderPdfCanvas();
  }

  render();

  return {
    setBoard(next) {
      if (!followTeacherMode || next===board || !container.isConnected) return;
      board=next;
      render();
    },
    showDraft(stroke) {
      const path=$("#live-stroke-path");
      if (!path || !followTeacherMode) return;
      path.removeAttribute("d");
      path.style.filter = "";
      if (!stroke || (!studentSeesInk() && stroke[0] !== "pointer")) return;
      const [tool,color,points]=stroke;
      path.setAttribute("stroke", /^#[0-9a-f]{3,8}$/i.test(color)?color:"#ff2a2a");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      if (tool === "pointer" && points?.length) {
        path.setAttribute("stroke-width", "2.2");
        path.setAttribute("stroke-opacity", "0.95");
        path.style.filter = "drop-shadow(0 0 5px #ff1e1e) drop-shadow(0 0 11px rgba(255,30,30,0.9))";
        if (points.length === 1) {
          const [x, y] = points[0];
          path.setAttribute("d", `M ${x / 100} ${y / 100} L ${(x / 100) + 0.01} ${y / 100}`);
        } else {
          path.setAttribute("d", points.map(([x, y], i) => (i ? "L" : "M") + (x / 100) + " " + (y / 100)).join(" "));
        }
        return;
      }
      path.setAttribute("stroke-width",tool==="highlighter"?"3.2":"0.7");
      path.setAttribute("stroke-opacity",tool==="highlighter"?"0.34":"0.9");
      path.setAttribute("d",points.map(([x,y],i)=>(i?"L":"M")+(x/100)+" "+(y/100)).join(" "));
    },
    pageReady(book, page) {
      return container.isConnected && local.bookId === book && local.page === page && local.pdfStatus === "ready" && $("#pdf-loading-overlay")?.style.display === "none";
    },
    setContext(newBookId, newPage, newMode) {
      if (board && (board.book !== newBookId || board.page !== newPage)) board=null;
      if (newBookId && newBookId !== local.bookId) {
        local.bookId = newBookId;
        localDoc = null;
        local.totalPages = currentBook().pageCount;
      }
      if (newPage) local.page = newPage;
      if (newMode) mode = newMode;
      if (!editable && studentId) annotationLoads.delete(getAnnotationKey(studentId, local.bookId, local.page));
      if (editable) {
        updateStateQuiet(s => {
          if (s.activeSession?.id !== sessionId) return;
          Object.assign(s.activeSession,{liveViewPage: local.page,liveViewBookId: local.bookId,liveViewMode: mode});
        });
        onContextChange?.({bookId:local.bookId,page:local.page});
      }
      render();
    },
    selectPin(pinId) {
      local.selectedPinId = pinId || null;
      readerPrefs.selectedPinId = local.selectedPinId;
      render();
    },
    refresh() {
      render();
    },
  };
}
