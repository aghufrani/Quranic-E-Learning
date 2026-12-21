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

## Modul Tajwid dan laporan perkembangan

- **Siswa → Modul Tajwid**. Kerjakan tes awal (8 soal), pelajari 8 bab, tandai materi yang sudah dibaca, lalu kerjakan ulangan (5 soal per bab) dan ujian akhir (16 soal). Semua bab bisa dibuka kapan saja. Untuk akun yang telah mengikuti tes awal, latihan tes awal tidak mengubah nilai pertama. Ulangan dan ujian akhir menggunakan nilai terbaru. KKM 75.
- **Guru → Ruang Sesi Belajar**. Setelah materi PDF, pilih *Bahas Tajwid* pada tahap 5. Pilih bab, minta siswa menjelaskan kaidah dan membaca contoh, lalu nilai setiap jawaban. Pertanyaan yang belum dinilai tidak dihitung. Catatan dan penilaian masuk laporan saat guru menekan *Stop Sesi*. Membatalkan sesi membuang draf penilaian.
- **Siswa → Ikuti Layar Guru**. Untuk mencoba mode lokal, buka dua tab di profil peramban yang sama dan gunakan peran guru serta siswa yang saling terhubung. Kedua tab harus menggunakan alamat yang sama, termasuk port. Mode ini tidak menyinkronkan layar antarperangkat.
- **Guru, siswa, wali → Laporan Perkembangan**. Pilih siswa yang terhubung bila perlu. Gunakan *Cetak / Simpan PDF* untuk mencetak atau menyimpan salinan.

Progres disimpan di peramban. Jika Google Apps Script telah dikonfigurasi, aplikasi juga mengirim salinan progres ke lembar Tajwid_Progress. Pastikan versi backend yang diterapkan sudah mendukung aksi saveTajwidProgress. Prototipe ini memakai soal dari bank materi yang sama untuk latihan dan ujian.

## Kelas di layar ponsel

Navigasi utama tersedia di bagian bawah layar. Menu kiri atas memuat pilihan akun. Di tahap 4, pilih Tahsin atau Tahfidz. Buka **Awal simakan** untuk mengatur materi dan **Rekaman** untuk merekam bacaan. Gunakan ikon empat sudut pada pembaca untuk memperluas halaman, lalu **Keluar** untuk kembali ke sesi. Peramban yang tidak menyediakan API layar penuh tetap dapat menggunakan mode baca selebar layar.

- **Geser** untuk menggeser halaman. Cubit dengan dua jari atau gunakan tombol pembesar. Ketuk persentase untuk kembali ke lebar awal.
- **Pin** untuk koreksi, **Pena** untuk coretan, **Titik** untuk tanda cepat, dan **Stabilo** untuk sorotan. Ketuk pin untuk mengedit atau geser pin untuk memindahkannya. **Lainnya** berisi warna, penghapus satu coretan, urung dan visibilitas pin. Tombol × meringkas palet.
- **Tirai → Ayat / Kata** lalu ketuk teks mushaf. Satu ayat yang terpotong halaman dapat ditutup dan dibuka dari salah satu bagiannya. **Tutup semua** dan **Buka semua** berlaku di halaman aktif. **Buka 1** membuka bagian berikutnya sesuai urutan baca dan satuan yang dipilih. **Siswa** menampilkan pratinjau tirai pekat. **Kotak** mengatur tirai manual secara terpisah. Latihan mandiri hanya mengubah tampilan sementara siswa.
- Di **Atur buku**, masukkan nomor halaman atau rujukan seperti **2:255**. Putar halaman dari panel yang sama. Gunakan **Pakai Surat di Hal. PDF Ini** untuk mengisi batas akhir simakan, lalu sesuaikan dengan ayat terakhir yang benar-benar dibaca siswa.
- Di layar sempit, **Kunci Batas Akhir & Bahas Tajwid** berada di bawah pembaca. Hasil sesi masuk laporan setelah guru menekan **Stop Sesi**.

### Kalibrasi dan verifikasi

Indeks koordinat di `js/mushaf/` hanya untuk edisi `books/The_Holy_Quran.pdf` yang disertakan. Penomoran kata mengikuti pemisah teks cetak PDF, termasuk basmalah terpisah. Indeks dimuat per 30 halaman. PDF.js 4.10.38 (legacy) dan lisensinya tersedia di `vendor/pdfjs/`. Buku lokal dapat dirender tanpa koneksi ke CDN.

- `node tools/check-mushaf.mjs` memeriksa cakupan ayat, sambungan halaman, titik tengah kata, serta transformasi empat orientasi dengan Node.js 22 atau lebih baru.
- `node tools/check-mobile.cjs` memerlukan Chrome, modul `playwright-core` dan pratinjau lokal pada port 8890. Tes memakai profil sementara dan memblokir permintaan di luar server pratinjau.
- `python tools/calibrate_mushaf.py` membangun ulang indeks sumber jika diperlukan. Memerlukan PyMuPDF dan berkas asli yang cocok. Langkah ini tidak diperlukan untuk membuka aplikasi.

Alamat 127.0.0.1 hanya dapat dibuka di perangkat yang menjalankan server. Tampilan ponsel dapat diuji melalui emulasi perangkat di Chrome. Sinkronisasi lokal antartab tidak menghubungkan perangkat yang berbeda.
