// Settings Modal: Connect Google Apps Script (Drive Serverless Backend), Reset Demo, Export JSON
import { icon } from "../icons.js";
import { getState, resetDemoData, updateState } from "../store.js";
import { testGasConnection } from "../api.js";
import { esc, openModal, showToast } from "../ui.js";

export function openSettingsModal() {
  const s = getState();
  openModal({
    title: `${icon("cloud")} Koneksi Google Drive & Pengaturan`,
    bodyHtml: `
      <div style="background:var(--surface-mint); border:1px solid #cce7de; border-radius:12px; padding:12px 14px; margin-bottom:16px; font-size:12.5px;">
        <strong>Base Backend Google Drive Anda:</strong><br/>
        • Folder Utama: <code>Quranic E-Learning</code> (<code>${esc(s.driveConfig.rootFolderId)}</code>)<br/>
        • Folder Buku Ajar: <code>Buku ajar</code> (<code>${esc(s.driveConfig.booksFolderId)}</code>)
      </div>

      <div class="form-group">
        <label class="form-label" for="gas-url-input">Google Apps Script Web App URL (Opsional)</label>
        <input
          type="url"
          id="gas-url-input"
          class="input"
          placeholder="https://script.google.com/macros/s/AKfycb.../exec"
          value="${esc(s.gasUrl || "")}"
        />
        <span style="font-size:12px; color:var(--text-muted);">
          Kosongkan untuk tetap menjalankan <strong>Mode Prototipe Lokal</strong> (otomatis tersimpan di browser & sinkron live antar tab). Jika sudah deploy <code>gas-backend/Code.gs</code>, tempel URL-nya di sini.
        </span>
      </div>

      <div class="row" style="margin-bottom:16px;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-test-gas">${icon("radio")} Uji Koneksi GAS</button>
        <span id="gas-test-status" style="font-size:12.5px;"></span>
      </div>

      <div class="divider"></div>
      <div class="row-between">
        <div>
          <div style="font-weight:700; font-size:13.5px;">Reset Data Demo</div>
          <div style="font-size:12px; color:var(--text-muted);">Kembalikan contoh siswa, sesi, dan anotasi awal prototipe.</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-demo" style="color:var(--jali);">Reset Data</button>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="settings-cancel">Batal</button>
      <button type="button" class="btn btn-primary" id="settings-save">${icon("check")} Simpan Pengaturan</button>
    `,
    onMount: (root, close) => {
      root.querySelector("#settings-cancel")?.addEventListener("click", close);

      root.querySelector("#btn-test-gas")?.addEventListener("click", async () => {
        const val = root.querySelector("#gas-url-input").value.trim();
        const statusEl = root.querySelector("#gas-test-status");
        if (!val) {
          statusEl.innerHTML = `<span style="color:var(--khafi);">Masukkan URL Web App GAS terlebih dahulu.</span>`;
          return;
        }
        statusEl.textContent = "Menghubungi Apps Script...";
        try {
          const res = await testGasConnection(val);
          statusEl.innerHTML = res.ok
            ? `<span style="color:var(--success); font-weight:600;">Terhubung! Folder: ${esc(res.rootFolder || "OK")}</span>`
            : `<span style="color:var(--jali);">Respon tidak valid.</span>`;
        } catch (err) {
          statusEl.innerHTML = `<span style="color:var(--jali);">Gagal terhubung: ${esc(err.message)}</span>`;
        }
      });

      root.querySelector("#btn-reset-demo")?.addEventListener("click", () => {
        resetDemoData();
        close();
        showToast("Data demo dikembalikan ke kondisi awal.");
      });

      root.querySelector("#settings-save")?.addEventListener("click", () => {
        const val = root.querySelector("#gas-url-input").value.trim();
        updateState((st) => {
          st.gasUrl = val;
        });
        close();
        showToast(val ? "URL Google Apps Script disimpan." : "Berjalan dalam Mode Prototipe Lokal.");
      });
    },
  });
}
