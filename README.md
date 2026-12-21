# Quranic E-Learning — Tahsin & Tahfidz (Prototype)

Aplikasi web e-learning Tahsin & Tahfidz berbasis **Google Drive + Serverless (Google Apps Script)** yang dirancang zero-build agar langsung siap dijalankan lokal maupun di-push ke **GitHub Pages**.

## Fitur Utama Prototipe
- **4 Peran Pengguna**: **Admin**, **Guru**, **Siswa**, dan **Orang Tua / Wali**.
- **Buku PDF Sumber Asli (`books/`)**: Langsung merender 8 file PDF asli dari folder Google Drive `Buku ajar` (*Buku Iqro' 1–6*, *Materi UMMI Jilid 1–6*, dan *The_Holy_Quran.pdf*) via `PDF.js`, dilengkapi:
  - **Putar Halaman** (`↺ -90°` / `↻ +90°`), **Zoom**, **Loncat Halaman langsung**, **Pencarian Teks/Halaman PDF**, dan pintasan **Halaman Ber-Anotasi**.
- **Multi-Kesalahan dalam 1 Pin + Voice Note Opsional**: Dalam 1 titik/kata, guru bisa memilih beberapa kesalahan sekaligus lintas kategori (*Lahn Jali*, *Lahn Khafi*, *Lazim/Tahfidz*) beserta contoh rekaman suara ringan.
- **Alur Pembelajaran Runtut (6 Tahap SOP Kurikulum)**: Pembukaan (catat media WA/Zoom/GMeet) → Doa Pembuka → Pilih Mode (*Tahsin*, *Tahfidz*, atau *Keduanya*) → Materi PDF → **Evaluasi, Saran Lanjut Sistem & Apresiasi Otomatis Siswa** → **Doa Khotmil Qur'an & Kafaratul Majelis** → Stop Sesi.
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
5. Tempelkan URL Web App ke tombol **Mode Prototipe Lokal** di pojok kanan atas aplikasi.
