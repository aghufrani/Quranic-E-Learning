# Quranic E-Learning — Tahsin & Tahfidz

Aplikasi web e-learning Tahsin & Tahfidz berbasis **Google Drive + Serverless (Google Apps Script)** yang dirancang zero-build agar langsung siap dijalankan lokal maupun di-push ke **GitHub Pages**.

## Fitur Utama
- **4 Peran Pengguna**: **Admin**, **Guru**, **Siswa**, dan **Orang Tua / Wali**.
- **Buku PDF Sumber Asli (`books/`)**: Merender PDF Iqro', UMMI, mushaf Al-Qur'an, serta dua rujukan lokal Makhraj dan Tajwid melalui `PDF.js`. Admin mengatur buku yang terlihat siswa dan wali. Buku UMMI tersedia sebagai opsi pengelola, tetapi disembunyikan secara default sampai izin lembaga diperoleh. Fitur pembaca meliputi:
  - **Putar Halaman** (`↺ -90°` / `↻ +90°`), **Zoom**, **Loncat Halaman langsung**, **Pencarian Teks/Halaman PDF**, dan pintasan **Halaman Ber-Anotasi**.
- **Multi-Kesalahan dalam 1 Pin + Voice Note Opsional**: Dalam 1 titik/kata, guru bisa memilih beberapa kesalahan sekaligus lintas kategori (*Lahn Jali*, *Lahn Khafi*, *Lazim/Tahfidz*) beserta contoh rekaman suara ringan.
- **Alur Pembelajaran (8 tahap SOP)**: Salam dan overview pertemuan sebelumnya -> Doa -> Apersepsi dan pilihan satu/beberapa mode -> Tahsin -> Tahfidz -> Materi Tajwid -> Evaluasi dan Apresiasi -> Penutupan.
- **Saran Otomatis & Apresiasi Kontekstual**: Sistem memberi saran *Lanjut / Ulangi* berdasarkan total kesalahan & evaluasi, serta merangkai apresiasi personal bagi siswa yang membandingkan perbaikan terhadap pertemuan sebelumnya.
- **Mode Ringan Pasca-Sesi untuk Orang Tua**: Tanpa live streaming berat (karena tatap muka memakai WA/Zoom/GMeet). Siswa dan Orang Tua memantau hasil langsung dengan membuka file PDF dan mengklik pin anotasi guru serta mencetak laporan PDF.

## Cara Menjalankan Lokal
```powershell
cd C:\Users\Azzam\.gemini\antigravity\scratch\quranic-elearning
python -m http.server 8890 --bind 127.0.0.1
```
Lalu buka `http://127.0.0.1:8890` di browser.

## Cara Menghubungkan ke Google Drive (`Quranic E-Learning`)
1. Buka [script.google.com](https://script.google.com) dengan akun pemilik folder `Quranic E-Learning`.
2. Buat proyek baru lalu salin isi [`gas-backend/Code.gs`](./gas-backend/Code.gs).
3. Jalankan fungsi `setupWorkspace()` satu kali untuk membuat folder `Database`, `Anotasi_Siswa`, `Rekaman_Audio`, dan Google Sheet `DB_Quranic_ELearning`.
4. Klik **Deploy → New deployment → Web app** (*Execute as: Me*, *Who has access: Anyone*).
5. Salin URL Web App ke konfigurasi `js/config.js`.

## Akun dan akses

Login memakai email dan kata sandi. Akun nyata dibuat pada sheet `Users`; kata sandi awal dibuat lewat `setUserPassword(email, password)` di editor Apps Script atau saat admin menambahkan siswa dari aplikasi. Kata sandi minimal 12 karakter. Backend hanya menyimpan hash bersalt.

Setelah mengubah `gas-backend/Code.gs`, jalankan `setupWorkspace()` jika ada perubahan skema, lalu terbitkan versi baru di Deploy -> Manage deployments -> Edit -> New version. Notifikasi keluar fullscreen memerlukan versi Code.gs yang memuat aksi `reportFullscreenExit`. Operasi akun dan data memerlukan token sesi; `ping`, daftar buku, dan PDF dapat diakses tanpa login.

Di halaman Admin → Buku, sakelar **Akses siswa** mengatur ketersediaan buku untuk seluruh akun siswa dan wali. Pengaturan ini disimpan di Script Properties Apps Script dan dimuat saat akun masuk. Backend harus memuat aksi `getStudentBookAccess` dan `setStudentBookAccess` dari `gas-backend/Code.gs`, lalu diterbitkan sebagai versi baru. UMMI tetap dapat dipilih di halaman Admin setelah izin lembaga diperoleh.

## Modul Tajwid dan laporan perkembangan

- **Siswa → Modul Tajwid**. Kerjakan tes awal (8 soal), pelajari delapan bab dengan uraian tambahan, contoh, latihan bersama guru, ringkasan akhir, dan rujukan tiap bab, lalu kerjakan ulangan (5 soal per bab) serta ujian akhir (16 soal). Materi merujuk `books/Makhraj.pdf` untuk makhraj dan sifat huruf serta `books/Tajwid.pdf` untuk hukum bacaan, mad, dan waqaf. Semua bab bisa dibuka kapan saja. Untuk akun yang telah mengikuti tes awal, latihan tes awal tidak mengubah nilai pertama. Ulangan dan ujian akhir menggunakan nilai terbaru. KKM 75.
- **Halaman masuk → Sumber utama & rujukan**. Menampilkan mushaf, buku Iqro', PDF Makhraj dan Tajwid, serta karya yang dikutip dalam kedua PDF tersebut. Buku UMMI tidak dicantumkan sebagai rujukan pembelajaran sebelum izin lembaga diperoleh.
- **Guru -> Ruang Sesi Belajar**. Jalankan SOP delapan tahap. Di Apersepsi, pilih Tahsin, Tahfidz, dan/atau Materi Tajwid. Pada tahap PDF guru dapat memilih apakah anotasi ditampilkan di layar siswa. Pilihan Tahsin dan Tahfidz diproses berurutan; Tahap Tajwid memuat pembahasan dan praktik lisan.
- **Siswa -> Ikuti Layar Guru**. Sesi tersinkron antarperangkat melalui Apps Script. Ketuk tombol Masuk Fullscreen saat bergabung; navigasi aplikasi dikunci ke sesi guru. Jika siswa keluar dari fullscreen, guru menerima notifikasi.
- **Guru, siswa, wali → Laporan Perkembangan**. Pilih siswa yang terhubung bila perlu. Gunakan *Cetak / Simpan PDF* untuk mencetak atau menyimpan salinan.

Data akun, sesi, anotasi, audio, dan jadwal menggunakan backend Google Apps Script. Soal modul Tajwid memakai bank materi yang sama untuk latihan dan ujian.

## Kelas di layar ponsel

Saat guru memulai sesi, perangkat siswa mengikuti tahap SOP yang aktif. Siswa masuk fullscreen dengan satu ketukan dan tetap berada pada layar guru selama sesi. Tahsin dan Tahfidz ditampilkan berurutan sesuai pilihan guru; kontrol anotasi dari guru menentukan apakah pin, masking, dan coretan terlihat oleh siswa.

- **Geser** untuk menggeser halaman. Cubit dengan dua jari atau gunakan tombol pembesar. Ketuk persentase untuk kembali ke lebar awal.
- **Pin** untuk koreksi, **Pena** untuk coretan, **Titik** untuk tanda cepat, dan **Stabilo** untuk sorotan. Ketuk pin untuk mengedit atau geser pin untuk memindahkannya. **Lainnya** berisi warna, penghapus satu coretan, urung dan visibilitas pin. Tombol × meringkas palet.
- **Tirai → Ayat / Kata** lalu ketuk teks mushaf. Satu ayat yang terpotong halaman dapat ditutup dan dibuka dari salah satu bagiannya. **Tutup semua** dan **Buka semua** berlaku di halaman aktif. **Buka 1** membuka bagian berikutnya sesuai urutan baca dan satuan yang dipilih. **Siswa** menampilkan pratinjau tirai pekat. **Kotak** mengatur tirai manual secara terpisah. Latihan mandiri hanya mengubah tampilan sementara siswa.
- Di **Atur buku**, masukkan nomor halaman atau rujukan seperti **2:255**. Putar halaman dari panel yang sama. Gunakan **Pakai Surat di Hal. PDF Ini** untuk mengisi batas akhir simakan, lalu sesuaikan dengan ayat terakhir yang benar-benar dibaca siswa.
- Di layar sempit, batas akhir simakan tersedia di bawah pembaca. Guru dapat mengaktifkan atau menyembunyikan anotasi siswa dari toolbar sesi. Browser meminta satu ketukan untuk masuk fullscreen; kontrol sistem masih dapat mengakhiri fullscreen.

### Kalibrasi dan verifikasi

Indeks koordinat di `js/mushaf/` hanya untuk edisi `books/The_Holy_Quran.pdf` yang disertakan. Penomoran kata mengikuti pemisah teks cetak PDF, termasuk basmalah terpisah. Indeks dimuat per 30 halaman. PDF.js 4.10.38 (legacy) dan lisensinya tersedia di `vendor/pdfjs/`. Buku lokal dapat dirender tanpa koneksi ke CDN.

- `node tools/check-mushaf.mjs` memeriksa cakupan ayat, sambungan halaman, titik tengah kata, serta transformasi empat orientasi dengan Node.js 22 atau lebih baru.
- `node tools/check-mobile.cjs` memerlukan Chrome, modul `playwright-core` dan pratinjau lokal pada port 8890. Tes memakai profil sementara dan memblokir permintaan di luar server pratinjau.
- `python tools/calibrate_mushaf.py` membangun ulang indeks sumber jika diperlukan. Memerlukan PyMuPDF dan berkas asli yang cocok. Langkah ini tidak diperlukan untuk membuka aplikasi.

Alamat 127.0.0.1 hanya dapat dibuka di perangkat yang menjalankan server. Tampilan ponsel dapat diuji melalui emulasi perangkat di Chrome. Sinkronisasi lokal antartab tidak menghubungkan perangkat yang berbeda.
