import { icon } from "./icons.js";
import { esc } from "./ui.js";

const symbols = {
  pan: '<path d="M12 3v18m-4-14 4-4 4 4M8 17l4 4 4-4M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  pointer: '<circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 2"/>',
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  full: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  more: '<path stroke-width="4" d="M5 12h.1m6.9 0h.1m6.9 0h.1"/>',
  eraser: '<path d="m4 13 10-10 7 7-11 11H7l-5-5zM8 9l7 7M9 21h12"/>',
};
const glyph = name => symbols[name]
  ? `<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" aria-hidden="true">${symbols[name]}</svg>`
  : icon(name);

export function readerHeader(local, follow, surahNavHtml = "") {
  const action = (id, symbol, title) =>
    `<button type="button" id="reader-${id}" title="${title}" aria-label="${title}">${glyph(symbol)}</button>`;
  return `<div class="reader-bar">
    ${follow ? `<strong>Hal. ${local.page}</strong>` : `
      ${action("prev-page", "chevronLeft", "Halaman sebelumnya")}
      <label><input type="number" inputmode="numeric" id="reader-page-input" aria-label="Halaman PDF" min="1" value="${local.page}">
      <span id="reader-total-pages">/ ${local.totalPages || "…"}</span></label>
      ${action("next-page", "chevronRight", "Halaman berikutnya")}
      ${surahNavHtml}`}
    <span class="reader-divider"></span>
    ${action("zoom-out", "zoomOut", "Perkecil")}
    <button type="button" id="reader-fit" title="Pas lebar halaman" aria-label="Pas lebar halaman">${Math.round(local.zoom*100)}%</button>
    ${action("zoom-in", "zoomIn", "Perbesar")}
    <button type="button" id="reader-full" aria-label="Layar penuh" title="Layar penuh">${glyph("full")}</button>
  </div>`;
}

export function readerDock(local, editable, canMask, strokes, pins, regions, sharing = null) {
  const tool = (key, symbol, label) =>
    `<button type="button" data-tool="${key}" aria-pressed="${local.tool===key}">${glyph(symbol)}<span>${label}</span></button>`;
  const mask = ["word","ayah","blur"].includes(local.tool);
  return `<div class="reader-dock" aria-label="Alat baca">
    ${sharing ? `<div class="reader-palette" data-panel="sharing" ${local.panel==="sharing" ? "" : "hidden"}>
      <div class="reader-tip">Tampilkan di layar siswa</div>
      <div class="mask-actions">
        ${[["showAnnotationsOnStudent","Pin kesalahan"],["showInkOnStudent","Pena dan stabilo"],["showMasksOnStudent","Tirai"]].map(([field,label])=>{
          const on=sharing[field]!==false && (field!=="showAnnotationsOnStudent" || !sharing.hidePins);
          return `<button type="button" data-share="${field}" aria-pressed="${on}">${icon(on?"eye":"eyeOff")}${label}</button>`;
        }).join("")}
      </div>
    </div>` : ""}
    <div class="reader-palette" data-panel="mask" ${local.panel==="mask" ? "" : "hidden"}>
      <div class="mask-actions">
        <button data-tool="ayah" data-map aria-pressed="${local.tool==="ayah"}">Ayat</button>
        <button data-tool="word" data-map aria-pressed="${local.tool==="word"}">Kata</button>
        ${editable ? `<button data-tool="blur" aria-pressed="${local.tool==="blur"}">Kotak</button>` : ""}
        <button id="btn-blur-all">Tutup semua</button>
        <button id="btn-unblur-all">Buka semua</button>
        <button id="btn-blur-reveal-next">Buka 1</button>
        ${editable ? `<button id="btn-toggle-student-preview" aria-pressed="${local.studentBlurPreview}" title="Pratinjau layar siswa">${icon("eye")} Siswa</button>` : ""}
        ${editable && regions.length ? '<button id="btn-clear-blur">Hapus kotak</button>' : ""}
      </div>
      <div class="reader-tip" aria-live="polite" data-mask-status></div>
    </div>
    ${editable ? `<div data-panel="more" class="reader-palette" ${local.panel==="more" ? "" : "hidden"}>
      <div class="ink-tools">
        ${[["#dc2626","Merah"],["#d97706","Jingga"],["#2563eb","Biru"],["#0f5c4c","Hijau"]].map(([color,label]) =>
          `<button data-color="${color}" title="${label}" aria-label="${label}" aria-pressed="${local.color===color}" style="--ink:${color}"></button>`).join("")}
        ${tool("eraser","eraser","Hapus")}
        <button id="reader-undo-stroke" ${strokes.length ? "" : "disabled"}>${icon("undo")} Urung</button>
        <button id="reader-toggle-pins">${icon(local.hidePins ? "eye" : "eyeOff")} ${local.hidePins ? "Tampilkan" : "Sembunyikan"} pin guru (${pins.length})</button>
      </div></div>` : ""}
    <div class="reader-tools">
      ${tool("pan","pan","Geser")}
      ${editable ? tool("pointer","pointer","Tunjuk")+tool("pin","pin","Pin")+tool("pen","pen","Pena")+tool("dot","dot","Titik")+tool("highlighter","highlighter","Stabilo") : ""}
      ${canMask ? `<button data-open="mask" aria-pressed="${mask}" aria-expanded="${local.panel==="mask"}">${icon("eyeOff")}<span>Tirai</span></button>` : ""}
      ${editable ? `<button data-open="more" aria-label="Alat lainnya" aria-expanded="${local.panel==="more"}">${glyph("more")}<span>Lainnya</span></button>` : ""}
      ${sharing ? `<button type="button" data-open="sharing" aria-expanded="${local.panel==="sharing"}">${icon("eye")}<span>Tampilan siswa</span></button>` : ""}
      <button type="button" id="reader-hide-tools" title="Ringkas alat" aria-label="Ringkas alat">${icon("x")}</button>
    </div>
    <button id="reader-show-tools" aria-label="Tampilkan alat">${icon("sliders")} ${esc({pointer:"Tunjuk",pen:"Pena",pin:"Pin",dot:"Titik",highlighter:"Stabilo",eraser:"Hapus",word:"Kata",ayah:"Ayat",blur:"Kotak"}[local.tool] || "Alat")}</button>
  </div>`;
}
