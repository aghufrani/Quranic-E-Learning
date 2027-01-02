// Shared UI helpers: HTML escaping, badges, toasts, modals, and voice-note widget
import { icon } from "./icons.js";
import { createDemoAudioSample, listAudioInputDevices, VoiceRecorder } from "./audio.js";

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function initials(name) {
  return String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join("");
}

export function categoryMeta(cat) {
  if (cat === "jali") {
    return { label: "Lahn Jali", badgeClass: "badge-jali", color: "#dc2626" };
  }
  if (cat === "khafi") {
    return { label: "Lahn Khafi", badgeClass: "badge-khafi", color: "#d97706" };
  }
  return { label: "Lazim / Tahfidz", badgeClass: "badge-lazim", color: "#2563eb" };
}

export function gradeBadge(grade) {
  if (!grade) return `<span class="badge badge-neutral">Belum dinilai</span>`;
  const g = grade.toLowerCase();
  if (g.includes("mumtaz")) return `<span class="badge badge-success">${esc(grade)}</span>`;
  if (g.includes("jiddan")) return `<span class="badge badge-primary">${esc(grade)}</span>`;
  if (g.includes("jayyid")) return `<span class="badge badge-gold">${esc(grade)}</span>`;
  if (g.includes("maqbul")) return `<span class="badge badge-lazim">${esc(grade)}</span>`;
  return `<span class="badge badge-jali">${esc(grade)}</span>`;
}

export function modeBadge(modeType) {
  const modules = String(modeType || "tahsin").split("+");
  if (modules.includes("tajwid")) {
    const labels = modules.map((key) => ({tahsin:"Tahsin",tahfidz:"Tahfidz",tajwid:"Tajwid"}[key])).filter(Boolean);
    return `<span class="badge badge-primary">${labels.join(" + ")}</span>`;
  }
  if (modeType === "both") {
    return `<span class="badge badge-primary">Tahsin + Tahfidz</span>`;
  }
  if (modeType === "tahfidz") {
    return `<span class="badge badge-gold">Tahfidz</span>`;
  }
  return `<span class="badge badge-success">Tahsin</span>`;
}

export function showToast(message, type = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  const isError = type === "error";
  el.className = `toast${isError ? " toast-error" : ""}`;
  el.setAttribute("role", isError ? "alert" : "status");
  el.innerHTML = `${icon(isError ? "x" : "checkCircle")} <span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, isError ? 4200 : 2800);
}

export function openModal({ title, bodyHtml, footerHtml = "", wide = false, onMount = null, onClose = null }) {
  const root = document.getElementById("modal-root");
  if (!root) return () => {};
  root.innerHTML = `
    <div class="modal-backdrop" id="active-modal-backdrop">
      <div class="modal-panel ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3 class="card-title" style="margin:0;">${title}</h3>
          <button type="button" class="btn btn-ghost btn-icon" id="modal-close-btn" aria-label="Tutup">
            ${icon("x")}
          </button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ""}
      </div>
    </div>
  `;

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.innerHTML = "";
    try { onClose?.(); } catch { /* ignore */ }
  };

  root.querySelector("#modal-close-btn")?.addEventListener("click", close);
  root.querySelector("#active-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "active-modal-backdrop") close();
  });

  if (onMount) onMount(root, close);
  return close;
}

/**
 * Mounts a reliable Voice-Note recorder widget with live mic level bar,
 * selectable microphone input, WAV encoding (100% playable in Chrome/Edge/WebView),
 * silence detection, and demo audio fallback.
 */
export function mountVoiceRecorder(
  container,
  { initialUrl = null, label = "Rekaman Suara (Opsional)", sampleRate = 16000, onChange }
) {
  let audioDataUrl = initialUrl || null;
  let playbackSrc = initialUrl || null;
  let metaText = audioDataUrl ? "Rekaman tersimpan" : "";
  let warningText = "";
  let devices = [];
  let selectedDeviceId = "";

  const recorder = new VoiceRecorder();
  // Termasuk dialog yang ditutup dengan tombol X atau sentuhan di luar panel.
  const watch = new MutationObserver(() => {
    if (!container.isConnected) dispose();
  });
  function dispose() {
    watch.disconnect();
    clearInterval(timerId);
    recorder.cleanup();
  }
  let timerId = null;
  let elapsed = 0;

  async function refreshDevices() {
    devices = await listAudioInputDevices();
    if (devices.length && !selectedDeviceId) {
      selectedDeviceId = devices[0].deviceId;
    }
    const sel = container.querySelector('[data-act="mic-select"]');
    if (sel && devices.length) {
      sel.innerHTML = devices
        .map(
          (d) =>
            `<option value="${esc(d.deviceId)}" ${d.deviceId === selectedDeviceId ? "selected" : ""}>${esc(
              d.label
            )}</option>`
        )
        .join("");
    }
  }

  function render() {
    container.innerHTML = `
      <div class="voice-box ${recorder.isRecording ? "recording" : ""}">
        <div class="row-between">
          <span class="form-label" style="margin:0; display:flex; align-items:center; gap:6px;">
            ${icon("mic")} ${esc(label)}
          </span>
          ${
            recorder.isRecording
              ? `<span class="badge badge-live"><span class="live-dot"></span> Merekam ${elapsed} dtk</span>`
              : metaText
                ? `<span class="badge badge-success">${esc(metaText)}</span>`
                : `<span style="font-size:11.5px; color:var(--text-muted);">Audio WAV ${Math.round(sampleRate / 1000)}kHz (Jernih &amp; Ringan)</span>`
          }
        </div>

        ${
          devices.length > 1 && !recorder.isRecording
            ? `<div class="row" style="gap:6px;">
                 <span style="font-size:11.5px; color:var(--text-muted);">Mikrofon:</span>
                 <select class="select" data-act="mic-select" style="width:auto; max-width:300px; padding:4px 8px; font-size:12px;">
                   ${devices
                     .map(
                       (d) =>
                         `<option value="${esc(d.deviceId)}" ${d.deviceId === selectedDeviceId ? "selected" : ""}>${esc(
                           d.label
                         )}</option>`
                     )
                     .join("")}
                 </select>
               </div>`
            : ""
        }

        ${
          recorder.isRecording
            ? `<div class="vu-meter-wrap">
                 <span style="font-size:11.5px; font-weight:600; color:var(--text-secondary);">Level Suara:</span>
                 <div class="vu-meter-track">
                   <div class="vu-meter-fill" id="vu-meter-fill" style="width:4%;"></div>
                 </div>
                 <span id="vu-meter-hint" style="font-size:11px; color:var(--text-muted);">Bicara ke mikrofon...</span>
               </div>`
            : ""
        }

        <div class="row">
          ${
            recorder.isRecording
              ? `<button type="button" class="btn btn-danger btn-sm" data-act="stop-rec">${icon("stop")} Hentikan &amp; Simpan Rekaman</button>`
              : `<button type="button" class="btn btn-secondary btn-sm" data-act="start-rec">${icon("mic")} Rekam Suara</button>
                 <button type="button" class="btn btn-soft btn-sm" data-act="demo-rec" title="Gunakan sampel suara jika perangkat tanpa mikrofon">Sampel Demo</button>`
          }
          ${
            audioDataUrl && !recorder.isRecording
              ? `<button type="button" class="btn btn-ghost btn-sm" data-act="clear-rec" style="color:var(--jali);">${icon("trash")} Hapus</button>`
              : ""
          }
        </div>

        ${
          warningText && !recorder.isRecording
            ? `<div style="font-size:12px; color:#b45309; background:#fffbeb; border:1px solid #fde68a; padding:7px 10px; border-radius:8px;">
                 ⚠️ ${esc(warningText)}
               </div>`
            : ""
        }

        ${
          playbackSrc && !recorder.isRecording
            ? `<div class="audio-pill">
                 <audio controls preload="auto" src="${playbackSrc}"></audio>
               </div>`
            : ""
        }
      </div>
    `;

    // Ensure full playback volume on rendered <audio>
    const audioEl = container.querySelector("audio");
    if (audioEl) {
      audioEl.volume = 1.0;
      audioEl.muted = false;
    }

    container.querySelector('[data-act="mic-select"]')?.addEventListener("change", (e) => {
      selectedDeviceId = e.target.value;
    });

    container.querySelector('[data-act="start-rec"]')?.addEventListener("click", async () => {
      warningText = "";
      try {
        await recorder.start({
          deviceId: selectedDeviceId,
          onLevel: (pct) => {
            const fill = container.querySelector("#vu-meter-fill");
            const hint = container.querySelector("#vu-meter-hint");
            if (fill) fill.style.width = `${Math.max(4, pct)}%`;
            if (hint) {
              hint.textContent = pct > 12 ? "Suara terdeteksi ✓" : "Belum ada suara...";
              hint.style.color = pct > 12 ? "var(--success)" : "var(--text-muted)";
            }
          },
        });
        await refreshDevices();
        if (!container.isConnected) return dispose();
        watch.observe(document.body, {childList:true,subtree:true});
        elapsed = 0;
        timerId = setInterval(() => {
          elapsed += 1;
          const badge = container.querySelector(".badge-live");
          if (badge) badge.innerHTML = `<span class="live-dot"></span> Merekam ${elapsed} dtk`;
        }, 1000);
        render();
      } catch (err) {
        warningText = `Mikrofon tidak dapat diakses (${err.message}). Cek izin mikrofon browser atau gunakan tombol 'Sampel Demo'.`;
        render();
        showToast("Izin mikrofon belum aktif / mikrofon tidak terdeteksi.");
      }
    });

    container.querySelector('[data-act="stop-rec"]')?.addEventListener("click", async () => {
      watch.disconnect();
      clearInterval(timerId);
      const res = await recorder.stop({ targetSampleRate: sampleRate });
      await refreshDevices();
      if (res && res.dataUrl) {
        audioDataUrl = res.dataUrl;
        playbackSrc = res.blobUrl || res.dataUrl;
        metaText = `${res.durationSec} dtk • ~${res.sizeKb} KB (WAV)`;
        if (res.isSilent) {
          warningText =
            "Rekaman tersimpan namun suara mikrofon terdeteksi hening (0%). Pastikan mikrofon Windows tidak di-mute atau pilih perangkat mikrofon lain di atas lalu rekam ulang.";
        } else {
          warningText = "";
        }
        onChange?.(audioDataUrl);
      } else {
        warningText = "Tidak ada data suara yang terekam. Coba rekam minimal 1–2 detik.";
      }
      render();
    });

    container.querySelector('[data-act="demo-rec"]')?.addEventListener("click", () => {
      warningText = "";
      const sample = createDemoAudioSample();
      audioDataUrl = sample.dataUrl;
      playbackSrc = sample.blobUrl || sample.dataUrl;
      metaText = `Audio demo • ${sample.durationSec} dtk (${sample.sizeKb} KB)`;
      onChange?.(audioDataUrl);
      render();
      showToast("Sampel rekaman suara terpasang — klik tombol Play untuk mendengar.");
    });

    container.querySelector('[data-act="clear-rec"]')?.addEventListener("click", () => {
      audioDataUrl = null;
      playbackSrc = null;
      metaText = "";
      warningText = "";
      onChange?.(null);
      render();
    });
  }

  render();
  refreshDevices();

  return dispose;
}

// Compresses an uploaded/pasted image file or video frame to a lightweight JPEG (~50-120 KB)
function compressImageSourceToDataUrl(imgOrVideo, srcWidth, srcHeight, maxW = 960, quality = 0.75) {
  const scale = srcWidth > maxW ? maxW / srcWidth : 1;
  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(imgOrVideo, 0, 0, w, h);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const sizeKb = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
  return { dataUrl, sizeKb, width: w, height: h };
}

function compressFileBlob(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const res = compressImageSourceToDataUrl(img, img.naturalWidth, img.naturalHeight);
        URL.revokeObjectURL(url);
        resolve(res);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("File gambar tidak valid."));
    };
    img.src = url;
  });
}

// Generates a realistic demo video-call screenshot card on canvas for quick prototype testing
function createDemoCallScreenshot(channel = "Zoom") {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 450;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#162420";
  ctx.fillRect(0, 0, 800, 450);

  // Two video call tiles
  ctx.fillStyle = "#203832";
  ctx.fillRect(28, 56, 360, 310);
  ctx.fillStyle = "#26433b";
  ctx.fillRect(412, 56, 360, 310);

  // Avatars
  ctx.fillStyle = "#0f5c4c";
  ctx.beginPath();
  ctx.arc(208, 190, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  ctx.arc(592, 190, 56, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("GURU", 208, 200);
  ctx.fillText("SISWA", 592, 200);

  ctx.font = "600 16px sans-serif";
  ctx.fillStyle = "#d1fae5";
  ctx.fillText("Pengajar Tahsin & Tahfidz", 208, 286);
  ctx.fillText("Santri / Siswa Aktif", 592, 286);

  // Header & Footer strip
  ctx.textAlign = "left";
  ctx.fillStyle = "#a7f3d0";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(`● Bukti Sesi Video Call — ${channel}`, 28, 34);

  ctx.textAlign = "right";
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "14px sans-serif";
  ctx.fillText(new Date().toLocaleString("id-ID"), 772, 34);

  ctx.textAlign = "center";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "13px sans-serif";
  ctx.fillText("Dokumentasi Kehadiran & Pembelajaran — Quranic E-Learning", 400, 412);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
  const sizeKb = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
  return { dataUrl, sizeKb };
}

export function openImageLightbox(src, title = "Bukti Dokumentasi Sesi Video Call") {
  if (!src) return;
  openModal({
    title: `${icon("image")} ${esc(title)}`,
    wide: true,
    bodyHtml: `
      <div style="text-align:center;">
        <img src="${src}" alt="${esc(title)}" class="proof-lightbox-img" />
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" id="lb-close">Tutup</button>`,
    onMount: (root, close) => {
      root.querySelector("#lb-close")?.addEventListener("click", close);
    },
  });
}

/**
 * Mounts a lightweight Screenshot / Video-Call Proof uploader widget.
 * Supports: File Upload, Clipboard Paste (Ctrl+V), 1-Click Screen Capture, and Demo Screenshot.
 */
export function mountProofUploader(
  container,
  { initialUrl = null, channel = "Zoom", label = "Bukti Screenshot Video Call / Pembelajaran", onChange }
) {
  let imageUrl = initialUrl || null;
  let metaText = imageUrl ? "Bukti tersimpan" : "";

  const handlePaste = async (e) => {
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          try {
            const res = await compressFileBlob(file);
            imageUrl = res.dataUrl;
            metaText = `Tempel Clipboard • ~${res.sizeKb} KB`;
            onChange?.(imageUrl);
            render();
            showToast("Screenshot berhasil ditempel dari clipboard!");
          } catch (err) {
            showToast(`Gagal memproses gambar: ${err.message}`);
          }
          return;
        }
      }
    }
  };

  window.addEventListener("paste", handlePaste);
  let detached = false;
  let watch = null;
  const cleanup = () => {
    if (detached) return;
    detached = true;
    watch?.disconnect();
    window.removeEventListener("paste", handlePaste);
  };
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    watch = new MutationObserver(() => {
      if (!container.isConnected) cleanup();
    });
    watch.observe(document.body, { childList: true, subtree: true });
  }

  function render() {
    container.innerHTML = `
      <div class="proof-box">
        <div class="row-between" style="margin-bottom:8px;">
          <span class="form-label" style="margin:0; display:flex; align-items:center; gap:6px;">
            ${icon("camera")} ${esc(label)}
          </span>
          ${
            metaText
              ? `<span class="badge badge-success">${esc(metaText)}</span>`
              : `<span style="font-size:11.5px; color:var(--text-muted);">Kompresi otomatis (~60 KB) • Bisa Ctrl+V langsung</span>`
          }
        </div>

        <div class="row" style="gap:8px; margin-bottom:${imageUrl ? "12px" : "4px"};">
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            ${icon("upload")} Unggah Gambar / Screenshot
            <input type="file" accept="image/*" data-act="upload-proof" style="display:none;" />
          </label>
          <button type="button" class="btn btn-secondary btn-sm" data-act="capture-screen" title="Tangkap langsung jendela WA / Zoom / Google Meet">
            ${icon("camera")} Tangkap Layar
          </button>
          <button type="button" class="btn btn-soft btn-sm" data-act="demo-proof" title="Buat contoh bukti screenshot video call">
            Sampel Screenshot
          </button>
          ${
            imageUrl
              ? `<button type="button" class="btn btn-ghost btn-sm" data-act="clear-proof" style="color:var(--jali);">${icon("trash")} Hapus</button>`
              : ""
          }
        </div>

        ${
          imageUrl
            ? `<div class="proof-preview-row">
                 <img src="${imageUrl}" alt="Bukti screenshot video call" class="proof-thumb" data-act="zoom-proof" title="Klik untuk perbesar" />
                 <div style="font-size:12px; color:var(--text-secondary);">
                   <div style="font-weight:700; color:var(--text); margin-bottom:2px;">Bukti dokumentasi siap dilampirkan</div>
                   <div>Akan tampil pada Laporan Rinci Orang Tua &amp; Riwayat Sesi Guru. Klik gambar untuk memperbesar.</div>
                 </div>
               </div>`
            : `<div style="font-size:12px; color:var(--text-muted);">
                 💡 Tips cepat di Windows: tekan <strong>Win + Shift + S</strong> pada jendela ${esc(channel)}, lalu tekan <strong>Ctrl + V</strong> di halaman ini.
               </div>`
        }
      </div>
    `;

    container.querySelector('[data-act="upload-proof"]')?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const res = await compressFileBlob(file);
        imageUrl = res.dataUrl;
        metaText = `${file.name} • ~${res.sizeKb} KB`;
        onChange?.(imageUrl);
        render();
        showToast("Bukti screenshot berhasil diunggah & dikompresi.");
      } catch (err) {
        showToast(`Gagal mengunggah gambar: ${err.message}`);
      }
    });

    container.querySelector('[data-act="capture-screen"]')?.addEventListener("click", async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        showToast("Tangkapan layar otomatis tidak didukung di browser ini — gunakan Unggah Gambar atau Ctrl+V.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const video = document.createElement("video");
        video.srcObject = stream;
        await video.play();
        await new Promise((r) => setTimeout(r, 150));
        const res = compressImageSourceToDataUrl(video, video.videoWidth || 1280, video.videoHeight || 720);
        stream.getTracks().forEach((t) => t.stop());
        imageUrl = res.dataUrl;
        metaText = `Tangkapan Layar • ~${res.sizeKb} KB`;
        onChange?.(imageUrl);
        render();
        showToast("Tangkapan layar video call berhasil diambil!");
      } catch {
        showToast("Tangkapan layar dibatalkan atau tidak diizinkan — gunakan Unggah Gambar / Ctrl+V.");
      }
    });

    container.querySelector('[data-act="demo-proof"]')?.addEventListener("click", () => {
      const sample = createDemoCallScreenshot(channel);
      imageUrl = sample.dataUrl;
      metaText = `Sampel Bukti ${channel} • ~${sample.sizeKb} KB`;
      onChange?.(imageUrl);
      render();
      showToast("Sampel bukti screenshot video call terpasang.");
    });

    container.querySelector('[data-act="clear-proof"]')?.addEventListener("click", () => {
      imageUrl = null;
      metaText = "";
      onChange?.(null);
      render();
    });

    container.querySelector('[data-act="zoom-proof"]')?.addEventListener("click", () => {
      openImageLightbox(imageUrl, `Bukti Sesi Video Call (${channel})`);
    });
  }

  render();

  return cleanup;
}
