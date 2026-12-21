import { icon } from "../icons.js";
import { getState, updateState } from "../store.js";
import { logoutFromGas, testGasConnection } from "../api.js";
import { esc, openModal, showToast } from "../ui.js";

export function openSettingsModal() {
  const state = getState();
  openModal({
    title: `${icon("cloud")} Koneksi Backend`,
    bodyHtml: `
      <div style="background:var(--surface-mint); border:1px solid #cce7de; border-radius:12px; padding:12px 14px; margin-bottom:16px; font-size:12.5px;">
        <strong>Google Drive</strong><br/>
        Folder utama: <code>${esc(state.driveConfig.rootFolderId)}</code><br/>
        Folder buku ajar: <code>${esc(state.driveConfig.booksFolderId)}</code>
      </div>
      <div class="form-group">
        <label class="form-label" for="gas-url-input">Google Apps Script Web App URL</label>
        <input type="url" id="gas-url-input" class="input" value="${esc(state.gasUrl)}" required />
      </div>
      <div class="row">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-test-gas">${icon("radio")} Uji Koneksi</button>
        <span id="gas-test-status" style="font-size:12.5px;"></span>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="settings-cancel">Batal</button>
      <button type="button" class="btn btn-primary" id="settings-save">${icon("check")} Simpan</button>
    `,
    onMount: (root, close) => {
      root.querySelector("#settings-cancel")?.addEventListener("click", close);
      root.querySelector("#btn-test-gas")?.addEventListener("click", async () => {
        const value = root.querySelector("#gas-url-input").value.trim();
        const status = root.querySelector("#gas-test-status");
        status.textContent = "Menghubungi Apps Script…";
        try {
          const result = await testGasConnection(value);
          status.textContent = result.ok ? `Terhubung · ${result.rootFolder || "OK"}` : "Respons backend tidak valid.";
        } catch (error) {
          status.textContent = `Gagal terhubung: ${error.message}`;
        }
      });
      root.querySelector("#settings-save")?.addEventListener("click", async () => {
        const value = root.querySelector("#gas-url-input").value.trim();
        if (!/^https:\/\//i.test(value)) {
          showToast("Masukkan URL HTTPS Apps Script yang valid.");
          return;
        }
        if (value !== getState().gasUrl && getState().authToken) await logoutFromGas();
        updateState((current) => { current.gasUrl = value; });
        close();
        showToast("Koneksi backend disimpan. Silakan masuk kembali.");
      });
    },
  });
}
