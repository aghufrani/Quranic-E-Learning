// Clean Login & Role-Picker View for effortless prototype walkthrough
import { icon } from "../icons.js";
import { getState, updateState } from "../store.js";
import { esc } from "../ui.js";

export function renderLogin(container) {
  const s = getState();
  const pickByRole = (role) => s.users.find((u) => u.role === role);

  const cards = [
    {
      role: "guru",
      user: pickByRole("guru"),
      badge: "Pengajar",
      badgeClass: "badge-primary",
      title: "Masuk sebagai Guru",
      desc: "Kelola siswa ampuan, buka PDF asli (putar & cari hal.), tandai multi-kesalahan + suara, terima saran lanjut & tutup dengan Doa Khotmil.",
    },
    {
      role: "wali",
      user: pickByRole("wali"),
      badge: "Orang Tua",
      badgeClass: "badge-gold",
      title: "Masuk sebagai Wali",
      desc: "Pantau progres pasca-sesi yang ringan, analitik kesalahan dominan, apresiasi guru, buka PDF ber-anotasi & cetak rapor PDF.",
    },
    {
      role: "siswa",
      user: pickByRole("siswa"),
      badge: "Santri / Siswa",
      badgeClass: "badge-lazim",
      title: "Masuk sebagai Siswa",
      desc: "Lihat apresiasi guru, progres Tahsin & Tahfidz, lalu buka langsung file PDF buku ajar dan klik pin koreksi untuk belajar ulang.",
    },
    {
      role: "admin",
      user: pickByRole("admin"),
      badge: "Pengelola",
      badgeClass: "badge-neutral",
      title: "Masuk sebagai Admin",
      desc: "Atur akun & relasi, katalog 8 PDF Google Drive, SOP Doa Pembuka–Khotmil–Penutup, dan Template Tajwid.",
    },
  ];

  container.innerHTML = `
    <div class="login-shell">
      <div class="login-card">
        <section class="login-hero">
          <div>
            <div class="row" style="gap:10px;">
              <div class="brand-mark" style="background:rgba(255,255,255,0.16); border:1px solid rgba(255,255,255,0.28);">
                ${icon("bookOpen")}
              </div>
              <div>
                <div style="font-weight:800; font-size:15px;">Quranic E-Learning</div>
                <div style="font-size:11.5px; opacity:0.8;">Tahsin &amp; Tahfidz Platform</div>
              </div>
            </div>

            <h1>Pembelajaran Al-Qur'an Terstruktur &amp; Ringan</h1>
            <p>
              Platform Tahsin &amp; Tahfidz berbasis <strong>Google Drive</strong> &amp; serverless yang mendampingi
              kelas daring (WA / Zoom / GMeet) dengan <strong>buku PDF sumber asli</strong> dan evaluasi otomatis.
            </p>

            <ul class="hero-points">
              <li>${icon("checkCircle")} Buku PDF asli langsung dari Drive (putar, zoom &amp; cari halaman)</li>
              <li>${icon("checkCircle")} 1 Pin mendukung multi-kesalahan tajwid/hafalan + voice note</li>
              <li>${icon("checkCircle")} Saran otomatis lanjut/ulang &amp; apresiasi kontekstual siswa</li>
              <li>${icon("checkCircle")} SOP runtut: Pembukaan, Doa, Evaluasi hingga Doa Khotmil Qur'an</li>
            </ul>
          </div>

          <div style="margin-top:26px; padding-top:16px; border-top:1px solid rgba(255,255,255,0.18); font-size:12px; opacity:0.86;">
            Memuat langsung 8 file PDF dari <strong>Quranic E-Learning / Buku ajar</strong> (Iqro' 1–6, UMMI 1–6, The_Holy_Quran.pdf).
          </div>
        </section>

        <section class="login-body">
          <h2>Pilih Peran untuk Masuk</h2>
          <p style="margin:0; font-size:13px; color:var(--text-secondary);">
            Klik salah satu peran di bawah untuk mencoba prototipe. Anda juga dapat berganti peran kapan saja dari sidebar kiri.
          </p>

          <div class="role-cards">
            ${cards
              .map(
                (c) => `
                <button type="button" class="role-card-btn" data-login-user="${esc(c.user?.id || "")}">
                  <span class="badge ${c.badgeClass}">${esc(c.badge)}</span>
                  <div class="role-card-title">${esc(c.title)}</div>
                  <div style="font-size:12px; font-weight:600; color:var(--primary);">${esc(c.user?.name || "")}</div>
                  <div class="role-card-desc">${esc(c.desc)}</div>
                </button>`
              )
              .join("")}
          </div>

          <div class="divider"></div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="login-specific-user">Atau masuk sebagai akun demo spesifik:</label>
            <div class="row" style="flex-wrap:nowrap;">
              <select id="login-specific-user" class="select">
                ${s.users
                  .map(
                    (u) =>
                      `<option value="${esc(u.id)}">[${u.role.toUpperCase()}] ${esc(u.name)} — ${esc(
                        u.className || u.title || u.email
                      )}</option>`
                  )
                  .join("")}
              </select>
              <button type="button" class="btn btn-primary" id="btn-login-specific">Masuk</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  const loginAs = (userId) => {
    if (!userId) return;
    updateState((st) => {
      st.currentUserId = userId;
      st.activeRoute = "dashboard";
    });
  };

  container.querySelectorAll("[data-login-user]").forEach((btn) => {
    btn.addEventListener("click", () => loginAs(btn.dataset.loginUser));
  });

  container.querySelector("#btn-login-specific")?.addEventListener("click", () => {
    const val = container.querySelector("#login-specific-user").value;
    loginAs(val);
  });
}
