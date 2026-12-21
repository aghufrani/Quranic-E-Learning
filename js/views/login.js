import { icon } from "../icons.js";
import { getState } from "../store.js";
import { loginToGas } from "../api.js";
import { esc } from "../ui.js";

export function renderLogin(container) {
  const { gasUrl } = getState();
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
            Masuk menggunakan akun yang telah didaftarkan oleh pengelola.
          </div>
        </section>
        <section class="login-body">
          <h2>Masuk ke akun</h2>
          <p style="margin:0 0 18px; font-size:13px; color:var(--text-secondary);">Gunakan email dan kata sandi akun Anda.</p>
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
          <div style="margin-top:18px; color:var(--text-muted); font-size:11px; overflow-wrap:anywhere;">Backend: ${esc(new URL(gasUrl).host)}</div>
        </section>
      </div>
    </div>
  `;

  const form = container.querySelector("#login-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = container.querySelector("#btn-login");
    const error = container.querySelector("#login-error");
    const email = container.querySelector("#login-email").value.trim();
    const password = container.querySelector("#login-password").value;
    button.disabled = true;
    button.textContent = "Memeriksa akun…";
    error.style.display = "none";
    try {
      await loginToGas(email, password);
    } catch (err) {
      error.textContent = err.message || "Login gagal. Periksa koneksi dan kredensial Anda.";
      error.style.display = "block";
      button.disabled = false;
      button.textContent = "Masuk";
    }
  });
}
