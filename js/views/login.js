import { icon } from "../icons.js";
import { getState } from "../store.js";
import { loginToGas, loginWithGoogleToGas } from "../api.js";
import { consumeGoogleRedirectResult, signInWithGoogleAccount } from "../firebaseAuth.js";
import { esc } from "../ui.js";
import { LEARNING_REFERENCES } from "../references.js";

const GOOGLE_G_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

function formatGoogleLoginError(err) {
  const msg = String(err?.message || err || "");
  if (/tidak dikenal/i.test(msg)) {
    return "Backend Apps Script belum diperbarui untuk login Gmail. Perbarui gas-backend/Code.gs lalu Deploy → Manage deployments → Edit → New version.";
  }
  if (/popup-closed-by-user/i.test(msg)) {
    return "Jendela pilih akun Google ditutup sebelum selesai.";
  }
  if (/unauthorized-domain/i.test(msg)) {
    return "Domain belum diizinkan di Firebase Authentication. Hubungi pengelola sistem.";
  }
  return msg || "Login Google gagal. Periksa koneksi dan coba lagi.";
}

export function renderLogin(container) {
  const { gasUrl } = getState();
  let backendHost = "";
  try { backendHost = new URL(gasUrl).host; } catch { backendHost = gasUrl || "-"; }

  container.innerHTML = `
    <div class="login-shell">
      <div class="login-card">
        <section class="login-hero">
          <div>
            <div class="row" style="gap:10px;">
              <div class="brand-mark" style="background:rgba(255,255,255,0.16); border:1px solid rgba(255,255,255,0.28);">${icon("bookOpen")}</div>
              <div><div style="font-weight:800; font-size:15px;">Quranic E-Learning</div><div style="font-size:11.5px; opacity:0.8;">Tahsin dan Tahfidz</div></div>
            </div>
            <h1>Belajar membaca dan menghafal Al-Qur'an</h1>
            <p>Ruang belajar Tahsin dan Tahfidz dengan materi Al-Qur'an, anotasi guru, dan laporan perkembangan.</p>
            <ul class="hero-points">
              <li>${icon("checkCircle")} Materi PDF dan mushaf Al-Qur'an</li>
              <li>${icon("checkCircle")} Anotasi bacaan dan evaluasi sesi</li>
              <li>${icon("checkCircle")} Akses sesuai akun siswa, guru, wali, atau admin</li>
            </ul>
          </div>
          <div style="margin-top:26px; padding-top:16px; border-top:1px solid rgba(255,255,255,0.18); font-size:12px; opacity:0.86;">
            Masuk menggunakan Gmail utama Admin atau akun yang telah didaftarkan oleh pengelola.
          </div>
        </section>
        <section class="login-body">
          <h2>Masuk ke akun</h2>
          <p style="margin:0 0 14px; font-size:13px; color:var(--text-secondary);">Masuk cepat dengan akun Google (Gmail) atau gunakan email dan kata sandi Anda.</p>

          <button type="button" class="btn btn-secondary" id="btn-google-login" style="width:100%; justify-content:center; gap:10px; font-weight:700; min-height:44px; margin-bottom:14px;">
            ${GOOGLE_G_SVG}
            <span>Masuk dengan Google (Gmail)</span>
          </button>

          <div style="display:flex; align-items:center; gap:10px; margin-bottom:14px; font-size:12px; color:var(--text-muted);">
            <span style="flex:1; height:1px; background:var(--border);"></span>
            <span>atau masuk dengan email &amp; kata sandi</span>
            <span style="flex:1; height:1px; background:var(--border);"></span>
          </div>

          <form id="login-form" autocomplete="on">
            <div class="form-group">
              <label class="form-label" for="login-email">Email</label>
              <input class="input" id="login-email" name="username" type="email" autocomplete="username" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="login-password">Kata sandi</label>
              <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" minlength="12" required />
            </div>
            <div id="login-error" role="alert" style="display:none; color:var(--jali); font-size:13px; margin:8px 0 14px;"></div>
            <button type="submit" class="btn btn-primary" id="btn-login" style="width:100%; justify-content:center;">Masuk</button>
          </form>
          <section class="login-references" aria-labelledby="login-references-title">
            <div class="row-between" style="gap:10px; align-items:flex-start;">
              <div>
                <h3 id="login-references-title">Sumber utama &amp; rujukan</h3>
                <p>Buku yang dapat dibuka siswa dikelola oleh Admin.</p>
              </div>
              <span class="badge badge-primary">${LEARNING_REFERENCES.length} sumber</span>
            </div>
            <ul class="login-reference-list">
              ${LEARNING_REFERENCES.map((source) => `
                <li>
                  <span class="login-reference-scope">${esc(source.scope)}</span>
                  ${source.href ? `<a href="${esc(source.href)}" target="_blank" rel="noopener noreferrer">${esc(source.title)} ↗</a>` : `<strong>${esc(source.title)}</strong>`}
                  <span>${esc(source.credit)}</span>
                </li>`).join("")}
            </ul>
          </section>
          <div style="margin-top:18px; color:var(--text-muted); font-size:11px; overflow-wrap:anywhere;">Backend: ${esc(backendHost)}</div>
        </section>
      </div>
    </div>
  `;

  const errorBox = container.querySelector("#login-error");
  const googleBtn = container.querySelector("#btn-google-login");
  const form = container.querySelector("#login-form");

  const showError = (msg) => {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.style.display = "block";
  };

  const completeGoogleSignIn = async (idToken) => {
    if (googleBtn) {
      googleBtn.disabled = true;
      googleBtn.querySelector("span").textContent = "Memverifikasi akun Google…";
    }
    if (errorBox) errorBox.style.display = "none";
    try {
      await loginWithGoogleToGas(idToken);
    } catch (err) {
      showError(formatGoogleLoginError(err));
      if (googleBtn) {
        googleBtn.disabled = false;
        googleBtn.querySelector("span").textContent = "Masuk dengan Google (Gmail)";
      }
    }
  };

  googleBtn?.addEventListener("click", async () => {
    googleBtn.disabled = true;
    googleBtn.querySelector("span").textContent = "Membuka login Google…";
    if (errorBox) errorBox.style.display = "none";
    try {
      const res = await signInWithGoogleAccount();
      if (res?.redirecting) return;
      if (!res?.idToken) throw new Error("Token Google tidak diterima.");
      await completeGoogleSignIn(res.idToken);
    } catch (err) {
      showError(formatGoogleLoginError(err));
      googleBtn.disabled = false;
      googleBtn.querySelector("span").textContent = "Masuk dengan Google (Gmail)";
    }
  });

  // Auto-complete mobile redirect login if returning from Google OAuth
  consumeGoogleRedirectResult().then((res) => {
    if (res?.idToken && container.isConnected && !getState().authToken) {
      void completeGoogleSignIn(res.idToken);
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = container.querySelector("#btn-login");
    const email = container.querySelector("#login-email").value.trim();
    const password = container.querySelector("#login-password").value;
    button.disabled = true;
    button.textContent = "Memeriksa akun…";
    errorBox.style.display = "none";
    try {
      await loginToGas(email, password);
    } catch (err) {
      showError(err.message || "Login gagal. Periksa koneksi dan kredensial Anda.");
      button.disabled = false;
      button.textContent = "Masuk";
    }
  });
}
