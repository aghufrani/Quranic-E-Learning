// Real PDF.js Source-Book Reader with:
// - Calibrated 114 Surah/Ayat, Iqro' Jilid 1–6, and UMMI Jilid 1–6 (40 hal./jilid)
// - Rotation, Page Jump/Search, Zoom
// - Pin Hide/Show, Drag-to-Reposition, Tap-to-Edit (multi-error + per-pin voice note)
// - Mature Teacher-Controlled Per-Ayat / 15-Line Mushaf Blur Curtain (asymmetric Teacher-Peek vs Student-Opaque)
// - Pure Student Follow-Teacher Live Mode (read-only mirror of Teacher's screen)

import { icon } from "./icons.js";
import {
  getAnnotatedPagesForBook,
  getAnnotationKey,
  getBookById,
  getCurrentUser,
  getPageAnnotations,
  getPinErrors,
  getPinSeverity,
  getState,
  uid,
  updateStateQuiet,
} from "./store.js";
import {
  fetchPdfBase64FromDrive,
  isGasConnected,
  saveAnnotationToDrive,
  saveTemplateToDrive,
  uploadAudioToDrive,
} from "./api.js";
import {
  buildPageOptionsHtml,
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
let pdfJsLoadingPromise = null;

const readerPrefs = {
  tool: "pin", // 'pin' | 'blur' | 'pen' | 'highlighter'
  color: "#dc2626",
  hidePins: false,
  studentBlurPreview: false, // Teacher can toggle preview of what student sees
  selfMaskLevel: "off", // Student offline self-study full-page blur ('off'|'partial'|'full')
  zoom: 1,
  selectedPinId: null,
};

function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsLoadingPromise) return pdfJsLoadingPromise;
  pdfJsLoadingPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      resolve(window.pdfjsLib);
    };
    script.onerror = () => reject(new Error("Gagal memuat library PDF.js dari CDN."));
    document.head.appendChild(script);
  });
  return pdfJsLoadingPromise;
}

async function loadBookPdfDocument(book) {
  if (loadedPdfDocs.has(book.id)) return loadedPdfDocs.get(book.id);
  const pdfjsLib = await ensurePdfJs();

  if (book.localPdfPath) {
    try {
      const doc = await pdfjsLib.getDocument({ url: book.localPdfPath }).promise;
      loadedPdfDocs.set(book.id, doc);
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
      loadedPdfDocs.set(book.id, doc);
      return doc;
    }
  }

  throw new Error(`File PDF "${book.fileName}" tidak ditemukan.`);
}

function strokesToSvgMarkup(strokes) {
  return (strokes || [])
    .map((st) => {
      if (!st.points || st.points.length < 2) return "";
      const d = st.points
        .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
        .join(" ");
      const opacity = st.tool === "highlighter" ? 0.34 : 0.9;
      const strokeWidth = st.tool === "highlighter" ? 3.2 : 0.7;
      return `<path d="${d}" fill="none" stroke="${esc(st.color)}" stroke-width="${strokeWidth}" stroke-opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join("");
}

/**
 * Generates a calibrated 15-line Mushaf curtain grid covering the exact Arabic text lines
 * of The_Holy_Quran.pdf (top 8.5% to bottom 91.5%, left 8.5%, width 83%).
 */
function build15LineMushafCurtains() {
  const lines = 15;
  const topStart = 8.5;
  const totalH = 83.0;
  const rowH = totalH / lines;
  const regions = [];
  for (let i = 0; i < lines; i++) {
    regions.push({
      id: uid("blur"),
      x: 8.5,
      y: Number((topStart + i * rowH).toFixed(2)),
      w: 83.0,
      h: Number((rowH - 0.35).toFixed(2)),
      blurred: true,
      label: `Baris ${i + 1}`,
    });
  }
  return regions;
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
    onContextChange = null,
  }
) {
  const local = {
    bookId: bookId || getState().books[0].id,
    page: Math.max(1, Number(page) || 1),
    totalPages: null,
    tool: editable ? readerPrefs.tool : "view",
    color: readerPrefs.color,
    hidePins: followTeacherMode
      ? Boolean(getState().activeSession?.hidePins)
      : readerPrefs.hidePins,
    studentBlurPreview: readerPrefs.studentBlurPreview,
    selfMaskLevel: mode === "tahfidz" && !followTeacherMode ? readerPrefs.selfMaskLevel : "off",
    zoom: readerPrefs.zoom || 1,
    selectedPinId: readerPrefs.selectedPinId,
    isDrawing: false,
    activePoints: [],
    blurDragStart: null,
    searchQuery: "",
    searchResults: null,
    renderSeq: 0,
    pdfStatus: "loading",
    pdfErrorMsg: "",
  };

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
    renderPdfCanvas();
    const degEl = container.querySelector("#reader-rot-badge");
    if (degEl) degEl.textContent = `${next}°`;
  }

  function persistPageData(mutator) {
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
      // Sync live view state to activeSession so Student following Teacher updates immediately!
      if (s.activeSession && s.activeSession.studentId === studentId) {
        s.activeSession.liveViewBookId = local.bookId;
        s.activeSession.liveViewPage = local.page;
        s.activeSession.liveViewMode = mode;
        s.activeSession.hidePins = local.hidePins;
        s.activeSession.lastUpdatedAt = new Date().toISOString();
      }
    });
    if (savedSnapshot) {
      saveAnnotationToDrive(studentId, local.bookId, local.page, savedSnapshot);
    }
  }

  function goToPage(targetPage) {
    const max = local.totalPages || 9999;
    const clamped = Math.min(Math.max(1, Math.floor(Number(targetPage) || 1)), max);
    if (clamped === local.page && local.pdfStatus === "ready") return;
    local.page = clamped;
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
      title: `${icon("pin")} Pin Cepat Template Kesalahan (Saat Menyimak)`,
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
            <label class="form-label" style="margin:0;">Pilih Template Kesalahan (Bisa Multi-Kesalahan dalam 1 Pin)</label>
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
          const newPin = {
            id: pinId,
            x: Number(xPct.toFixed(2)),
            y: Number(yPct.toFixed(2)),
            errors,
            note,
            audioDataUrl: null,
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
          showToast(`Pin disimpan (${errors.length} template) — tap pin untuk edit atau geser untuk memindah.`);
        });
      },
    });
  }

  // Tap-to-Edit Pin Modal: edit multi-error templates, detail note, per-pin voice note, or delete pin!
  function openEditPinModal(pinId) {
    const pageData = getPageAnnotations(studentId, local.bookId, local.page);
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
            }
          });
          if (voiceDataUrl) {
            uploadAudioToDrive(studentId, `${pinId}.wav`, voiceDataUrl);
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
    if (/^\d+$/.test(q)) {
      const target = Number(q);
      local.searchResults = null;
      goToPage(target);
      showToast(`Membuka halaman PDF ${Math.min(Math.max(1, target), local.totalPages || target)}.`);
      return;
    }

    const doc = loadedPdfDocs.get(local.bookId);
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

  async function renderPdfCanvas() {
    const seq = ++local.renderSeq;
    const book = currentBook();
    const canvas = container.querySelector("#pdf-real-canvas");
    const frame = container.querySelector("#book-page-frame");
    const statusBox = container.querySelector("#pdf-loading-overlay");
    if (!canvas || !frame) return;

    if (statusBox) {
      statusBox.style.display = "flex";
      statusBox.innerHTML = `<div style="text-align:center;"><strong>Memuat PDF sumber...</strong><div style="font-size:12px; color:var(--text-muted); margin-top:4px;">${esc(book.fileName)}</div></div>`;
    }

    try {
      const doc = await loadBookPdfDocument(book);
      if (seq !== local.renderSeq) return;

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

      const pdfPage = await doc.getPage(local.page);
      if (seq !== local.renderSeq) return;

      const rotation = (pdfPage.rotate + currentRotation()) % 360;
      const baseViewport = pdfPage.getViewport({ scale: 1, rotation });
      const renderScale = Math.max(1.5, Math.min(2.4, (740 / baseViewport.width) * local.zoom));
      const viewport = pdfPage.getViewport({ scale: renderScale, rotation });

      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      const displayWidth = Math.round(Math.min(920, 680 * local.zoom));
      frame.style.maxWidth = `${displayWidth}px`;
      frame.style.aspectRatio = `${viewport.width} / ${viewport.height}`;

      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvasContext: ctx, viewport }).promise;
      if (seq !== local.renderSeq) return;

      local.pdfStatus = "ready";
      if (statusBox) statusBox.style.display = "none";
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
    const state = getState();
    const book = currentBook();
    const pageData = getPageAnnotations(studentId, local.bookId, local.page);
    const pins = pageData.pins || [];
    const strokes = pageData.strokes || [];
    const blurRegions = pageData.blurRegions || [];
    const annotatedPages = getAnnotatedPagesForBook(studentId, local.bookId);
    const rot = currentRotation();

    const pinsVisible = followTeacherMode
      ? !Boolean(state.activeSession?.hidePins)
      : !local.hidePins;

    const showAyatBlurTools = editable && (mode === "tahfidz" || local.bookId === "book_quran");
    const isOpaqueBlurView = followTeacherMode || !editable || local.studentBlurPreview;
    const blurredCount = blurRegions.filter((r) => r.blurred).length;

    const selectedPin = pins.find((p) => p.id === local.selectedPinId) || null;
    const selectedPinIndex = selectedPin ? pins.findIndex((p) => p.id === selectedPin.id) + 1 : 0;

    const bookOptions = state.books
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
          ? `<!-- Row 1: Book, Calibrated Jump, Page Nav, Rotate, Zoom & Search -->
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

                 <div class="tool-group" title="Navigasi Halaman PDF">
                   <button type="button" class="tool-btn" id="reader-prev10" ${local.page <= 1 ? "disabled" : ""}>«</button>
                   <button type="button" class="tool-btn" id="reader-prev-page" ${local.page <= 1 ? "disabled" : ""}>${icon("chevronLeft")}</button>
                   <div class="row" style="gap:4px; padding:0 4px; flex-wrap:nowrap;">
                     <span style="font-size:12px; color:var(--text-muted);">PDF</span>
                     <input type="number" id="reader-page-input" min="1" max="${local.totalPages || 999}" value="${local.page}" style="width:52px; padding:3px 5px; border:1px solid var(--border-strong); border-radius:6px; text-align:center; font-weight:700; font-size:12px;" />
                     <span id="reader-total-pages" style="font-size:12px; font-weight:700; color:var(--text-secondary);">${local.totalPages ? `/ ${local.totalPages}` : "/ ..."}</span>
                   </div>
                   <button type="button" class="tool-btn" id="reader-next-page" ${local.totalPages && local.page >= local.totalPages ? "disabled" : ""}>${icon("chevronRight")}</button>
                   <button type="button" class="tool-btn" id="reader-next10" ${local.totalPages && local.page >= local.totalPages ? "disabled" : ""}>»</button>
                 </div>

                 <div class="tool-group" title="Putar PDF">
                   <button type="button" class="tool-btn" id="reader-rot-ccw">${icon("rotateCcw")}</button>
                   <span id="reader-rot-badge" style="font-size:11.5px; font-weight:700; padding:0 4px;">${rot}°</span>
                   <button type="button" class="tool-btn" id="reader-rot-cw">${icon("rotateCw")}</button>
                 </div>

                 <div class="tool-group" title="Zoom">
                   <button type="button" class="tool-btn" id="reader-zoom-out">${icon("zoomOut")}</button>
                   <span style="font-size:11.5px; font-weight:700; padding:0 4px;">${Math.round(local.zoom * 100)}%</span>
                   <button type="button" class="tool-btn" id="reader-zoom-in">${icon("zoomIn")}</button>
                 </div>
               </div>

               <div class="row" style="gap:8px;">
                 <form id="reader-search-form" class="row" style="gap:4px; flex-wrap:nowrap;">
                   <input type="text" id="reader-search-input" class="input" value="${esc(local.searchQuery)}" placeholder="Cari hal / teks PDF..." style="width:155px; padding:5px 9px; font-size:12.5px;" />
                   <button type="submit" class="btn btn-secondary btn-sm">${icon("search")}</button>
                 </form>
                 <label class="btn btn-ghost btn-sm" style="cursor:pointer; border:1px solid var(--border);">
                   ${icon("upload")} PDF Lain
                   <input type="file" accept="application/pdf" id="reader-pdf-upload" style="display:none;" />
                 </label>
               </div>
             </div>

             <!-- Row 2: Annotation Tools, Pin Hide/Show & Annotated Pages -->
             <div class="reader-toolbar" style="padding:9px 14px; background:var(--surface-subtle);">
               <div class="row" style="gap:8px;">
                 ${
                   editable
                     ? `<div class="tool-group" style="background:#fff;">
                          <button type="button" class="tool-btn ${local.tool === "pin" ? "active" : ""}" data-tool="pin">${icon("pin")} Pin Koreksi</button>
                          ${
                            showAyatBlurTools
                              ? `<button type="button" class="tool-btn ${local.tool === "blur" ? "active" : ""}" data-tool="blur">${icon("eyeOff")} Blok Blur Ayat</button>`
                              : ""
                          }
                          <button type="button" class="tool-btn ${local.tool === "pen" ? "active" : ""}" data-tool="pen">${icon("pen")} Pena</button>
                          <button type="button" class="tool-btn ${local.tool === "highlighter" ? "active" : ""}" data-tool="highlighter">${icon("highlighter")} Stabilo</button>
                        </div>
                        <div class="row" style="gap:5px;">
                          <button type="button" class="color-swatch ${local.color === "#dc2626" ? "active" : ""}" data-color="#dc2626" style="background:#dc2626;" title="Merah (Lahn Jali)"></button>
                          <button type="button" class="color-swatch ${local.color === "#d97706" ? "active" : ""}" data-color="#d97706" style="background:#d97706;" title="Oranye (Lahn Khafi)"></button>
                          <button type="button" class="color-swatch ${local.color === "#2563eb" ? "active" : ""}" data-color="#2563eb" style="background:#2563eb;" title="Biru (Lazim / Tahfidz)"></button>
                        </div>
                        <button type="button" class="btn btn-ghost btn-sm" id="reader-undo-stroke" ${strokes.length === 0 ? "disabled" : ""}>${icon("undo")} Undo</button>`
                     : `<span class="badge badge-primary">${icon("bookOpen")} Mode Review PDF</span>`
                 }

                 <!-- Hide / Show Pins Toggle -->
                 <button type="button" class="btn ${local.hidePins ? "btn-gold" : "btn-secondary"} btn-sm" id="reader-toggle-pins" title="Sembunyikan atau tampilkan seluruh pin pada halaman PDF">
                   ${local.hidePins ? `${icon("eye")} Tampilkan Pin (${pins.length})` : `${icon("eyeOff")} Sembunyikan Pin`}
                 </button>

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
             </div>`
          : `<!-- Pure Student Follow-Teacher Header Strip -->
             <div class="reader-toolbar" style="background:var(--surface-mint); border-color:#b7dfd1;">
               <div class="row" style="gap:8px;">
                 <span class="badge badge-success">● Mengikuti Layar Guru</span>
                 <strong>${esc(book.title)}</strong>
                 <span class="badge badge-neutral">PDF Hal. ${local.page}</span>
                 ${
                   local.bookId === "book_quran"
                     ? `<span class="badge badge-gold">QS. ${esc(getSurahForPdfPage(local.page).name)}</span>`
                     : ""
                 }
               </div>
               <div class="row" style="gap:8px;">
                 ${
                   blurredCount > 0
                     ? `<span class="badge badge-gold">${icon("eyeOff")} ${blurredCount} Blok Ayat Diblur Guru (Mode Uji Hafalan)</span>`
                     : `<span style="font-size:12px; color:var(--text-secondary);">Tampilan disinkronkan langsung dari layar guru</span>`
                 }
               </div>
             </div>`
      }

      ${
        showAyatBlurTools
          ? `<!-- Row 3: Mature Teacher-Controlled Per-Ayat / 15-Line Blur Bar -->
             <div class="reader-toolbar" style="padding:9px 14px; background:var(--surface-gold); border-color:#e6d4a5;">
               <div class="row" style="gap:7px;">
                 <span class="badge badge-gold">${icon("eyeOff")} Kendali Blur Ayat Tahfidz (Guru)</span>
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-blur-15lines" title="Pasang tirai blur otomatis per baris pada 15 baris Mushaf">
                   🧱 Tirai 15 Baris Mushaf
                 </button>
                 <button type="button" class="btn btn-soft btn-sm" id="btn-blur-reveal-next" ${blurredCount === 0 ? "disabled" : ""} title="Buka 1 baris/blok blur berikutnya sebagai pancingan (talqin)">
                   ${icon("eye")} Buka Pancingan Berikutnya
                 </button>
                 <button type="button" class="btn btn-ghost btn-sm" id="btn-blur-all" ${blurRegions.length === 0 ? "disabled" : ""}>Tutup Semua</button>
                 <button type="button" class="btn btn-ghost btn-sm" id="btn-unblur-all" ${blurRegions.length === 0 ? "disabled" : ""}>Buka Semua</button>
                 <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-blur" style="color:var(--jali);" ${blurRegions.length === 0 ? "disabled" : ""}>Hapus Tirai</button>
               </div>
               <div class="row" style="gap:8px;">
                 <span style="font-size:12px; color:#6b4e16;">${blurredCount}/${blurRegions.length} tertutup</span>
                 <button type="button" class="btn ${local.studentBlurPreview ? "btn-gold" : "btn-secondary"} btn-sm" id="btn-toggle-student-preview" title="Lihat persis seperti yang dilihat siswa (blur pekat vs mode intip guru)">
                   ${local.studentBlurPreview ? "👁️ Kembali ke Mode Intip Guru" : "👁️ Pratinjau Layar Siswa"}
                 </button>
               </div>
             </div>`
          : ""
      }

      <div id="pdf-search-results-slot"></div>

      <div class="${followTeacherMode ? "" : "reader-layout"}">
        <div>
          <div class="book-stage-outer">
            <div class="book-page-frame" id="book-page-frame">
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

              <svg id="draw-svg-layer" class="draw-svg-layer" viewBox="0 0 100 100" preserveAspectRatio="none">
                ${strokesToSvgMarkup(strokes)}
                <path id="live-stroke-path" fill="none" stroke-linecap="round" stroke-linejoin="round" />
              </svg>

              <div id="interaction-layer" class="interaction-layer mode-${local.tool}">
                ${
                  editable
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
                              ${p.audioDataUrl ? `<span class="pin-audio-dot" title="Ada rekaman suara"></span>` : ""}
                            </button>`;
                        })
                        .join("")
                    : ""
                }
              </div>
            </div>
          </div>

          ${
            !followTeacherMode && selectedPin
              ? (() => {
                  const errs = getPinErrors(selectedPin);
                  return `
                    <div class="card" style="margin-top:12px; border:1.5px solid var(--primary); background:#fff;">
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
                          selectedPin.audioDataUrl
                            ? `<div class="audio-pill">
                                 <span style="font-size:12px; font-weight:700; color:var(--primary);">Contoh Bacaan Guru (Pin):</span>
                                 <audio controls preload="auto" src="${selectedPin.audioDataUrl}"></audio>
                               </div>`
                            : ""
                        }
                      </div>
                    </div>`;
                })()
              : ""
          }

          <div style="margin-top:8px; font-size:12px; color:var(--text-muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <span>
              ${
                followTeacherMode
                  ? "📖 Layar ini mengikuti secara otomatis halaman & blur ayat yang dikendalikan guru."
                  : editable
                    ? local.tool === "blur"
                      ? "🧊 Tahan & tarik kotak pada ayat yang ingin diblur untuk siswa, atau klik tirai baris untuk buka/tutup. Guru tetap bisa melihat ayat (Mode Intip)."
                      : local.tool === "pin"
                        ? "💡 Klik halaman untuk buat Pin cepat • Tap pin untuk Edit/Rekam Suara • Seret pin untuk menggeser posisi."
                        : "✏️ Tahan & geser pada halaman PDF untuk mencoret / menstabilo."
                    : "👆 Klik langsung nomor pin di atas halaman PDF untuk membaca koreksi & memutar rekaman suara guru."
              }
            </span>
            <span>Sumber: <strong>${esc(book.fileName)}</strong> • Pin: <strong>${pins.length}</strong>${blurRegions.length ? ` • Blur: <strong>${blurredCount}/${blurRegions.length}</strong>` : ""}</span>
          </div>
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
                     editable && strokes.length > 0
                       ? `<button type="button" class="btn btn-ghost btn-sm" id="reader-clear-strokes" style="color:var(--jali);">Hapus Coretan</button>`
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
                                     ${p.audioDataUrl ? `<span class="badge badge-success">${icon("mic")} Suara</span>` : ""}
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
                                   p.audioDataUrl
                                     ? `<div class="audio-pill" style="margin-top:8px;"><audio controls preload="auto" src="${p.audioDataUrl}"></audio></div>`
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

    // ----- Bind Toolbar Navigation (when not in followTeacherMode) -----
    container.querySelector("#reader-book-select")?.addEventListener("change", (e) => {
      local.bookId = e.target.value;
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
    container.querySelector("#reader-zoom-out")?.addEventListener("click", () => {
      local.zoom = Math.max(0.7, Number((local.zoom - 0.15).toFixed(2)));
      readerPrefs.zoom = local.zoom;
      render();
    });
    container.querySelector("#reader-zoom-in")?.addEventListener("click", () => {
      local.zoom = Math.min(1.5, Number((local.zoom + 0.15).toFixed(2)));
      readerPrefs.zoom = local.zoom;
      render();
    });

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
        loadedPdfDocs.set(local.bookId, pdfDoc);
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
      if (editable) {
        updateStateQuiet((s) => {
          if (s.activeSession && s.activeSession.studentId === studentId) {
            s.activeSession.hidePins = local.hidePins;
          }
        });
      }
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

    // Drawing & Blur Tools
    container.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        local.tool = btn.dataset.tool;
        readerPrefs.tool = local.tool;
        render();
      });
    });
    container.querySelectorAll("[data-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        local.color = btn.dataset.color;
        readerPrefs.color = local.color;
        render();
      });
    });
    container.querySelector("#reader-undo-stroke")?.addEventListener("click", () => {
      persistPageData((p) => p.strokes.pop());
      render();
    });
    container.querySelector("#reader-clear-strokes")?.addEventListener("click", () => {
      persistPageData((p) => {
        p.strokes = [];
      });
      render();
      showToast("Semua coretan dihapus.");
    });

    // ----- Teacher-Controlled Per-Ayat / 15-Line Blur Controls -----
    container.querySelector("#btn-blur-15lines")?.addEventListener("click", () => {
      persistPageData((p) => {
        p.blurRegions = build15LineMushafCurtains();
      });
      render();
      showToast("Tirai 15 baris Mushaf aktif! Klik baris mana saja untuk buka/tutup di layar siswa.");
    });

    container.querySelector("#btn-blur-reveal-next")?.addEventListener("click", () => {
      let revealedLabel = "";
      persistPageData((p) => {
        const nextHidden = (p.blurRegions || []).find((r) => r.blurred);
        if (nextHidden) {
          nextHidden.blurred = false;
          revealedLabel = nextHidden.label || "Blok Ayat";
        }
      });
      render();
      if (revealedLabel) showToast(`Pancingan dibuka: ${revealedLabel} kini terlihat di layar siswa.`);
    });

    container.querySelector("#btn-blur-all")?.addEventListener("click", () => {
      persistPageData((p) => {
        (p.blurRegions || []).forEach((r) => {
          r.blurred = true;
        });
      });
      render();
    });

    container.querySelector("#btn-unblur-all")?.addEventListener("click", () => {
      persistPageData((p) => {
        (p.blurRegions || []).forEach((r) => {
          r.blurred = false;
        });
      });
      render();
    });

    container.querySelector("#btn-clear-blur")?.addEventListener("click", () => {
      persistPageData((p) => {
        p.blurRegions = [];
      });
      render();
      showToast("Semua tirai blur ayat dihapus.");
    });

    container.querySelector("#btn-toggle-student-preview")?.addEventListener("click", () => {
      local.studentBlurPreview = !local.studentBlurPreview;
      readerPrefs.studentBlurPreview = local.studentBlurPreview;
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
    const livePath = container.querySelector("#live-stroke-path");
    const draftBlur = container.querySelector("#live-blur-draft");

    const getRelCoords = (e) => {
      const rect = interLayer.getBoundingClientRect();
      const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
      return { x, y };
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

        const onUp = () => {
          pinBtn.removeEventListener("pointermove", onMove);
          pinBtn.removeEventListener("pointerup", onUp);
          pinBtn.removeEventListener("pointercancel", onUp);
          pinBtn.classList.remove("dragging");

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

    // Canvas pointer interaction (Add Pin / Drag Blur Block / Draw Pen-Highlighter)
    if (editable && interLayer) {
      interLayer.addEventListener("pointerdown", (e) => {
        if (e.target.closest("[data-pin-id]") || e.target.closest(".blur-ctrl-strip")) return;
        const pt = getRelCoords(e);

        if (local.tool === "pin") {
          openAddPinModal(pt.x, pt.y);
          return;
        }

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

        if (local.tool === "pen" || local.tool === "highlighter") {
          local.isDrawing = true;
          local.activePoints = [pt];
          interLayer.setPointerCapture(e.pointerId);
          if (livePath) {
            livePath.setAttribute("stroke", local.color);
            livePath.setAttribute("stroke-width", local.tool === "highlighter" ? "3.2" : "0.7");
            livePath.setAttribute("stroke-opacity", local.tool === "highlighter" ? "0.34" : "0.9");
            livePath.setAttribute("d", `M ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
          }
        }
      });

      interLayer.addEventListener("pointermove", (e) => {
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
        const last = local.activePoints[local.activePoints.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.35) {
          local.activePoints.push(pt);
          if (livePath) {
            const d = local.activePoints
              .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
              .join(" ");
            livePath.setAttribute("d", d);
          }
        }
      });

      const finishPointer = (e) => {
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
                label: `Blok Ayat ${count}`,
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
          };
          persistPageData((p) => {
            p.strokes.push(strokeObj);
          });
        }
        local.activePoints = [];
        render();
      };

      interLayer.addEventListener("pointerup", finishPointer);
      interLayer.addEventListener("pointercancel", finishPointer);
    }

    renderSearchPanel();
    renderPdfCanvas();
  }

  render();

  return {
    setContext(newBookId, newPage, newMode) {
      if (newBookId) local.bookId = newBookId;
      if (newPage) local.page = newPage;
      if (newMode) mode = newMode;
      render();
    },
    refresh() {
      render();
    },
  };
}
