// Authentic initial dataset referencing the REAL source PDFs from Google Drive ("Buku ajar")

export const DRIVE_CONFIG = {
  rootFolderId: "1zn85LOd4S4YQUn6uVSSxr4-z1W8nL34V",
  rootFolderName: "Quranic E-Learning",
  booksFolderId: "1bTgE4zJfXNktYNuVIG80soprRMiR6o_t",
  booksFolderName: "Buku ajar",
};

// All 8 real source PDFs synced from Google Drive "Buku ajar"
export const INITIAL_BOOKS = [
  {
    id: "book_iqro",
    driveFileId: "1m_4ud8o0rK5DOgrO1WQpAWPABz1qApMJ",
    title: "Buku Iqro' Jilid 1–6 (KH. As'ad Humam)",
    fileName: "Humam - 2000 - Buku Iqro' Cara Cepat Belajar Membaca Al-Qur'an_1-6.pdf",
    localPdfPath: "./books/iqro-1-6.pdf",
    category: "tahsin",
    size: "9.0 MB",
    pageCount: 200,
    defaultRotation: 0,
  },
  {
    id: "book_ummi_1",
    driveFileId: "1WlwIjNAYJRvwT_TOgiYEq9h_6-PvGZOJ",
    title: "Materi UMMI Jilid 1",
    fileName: "materi-ummi-jilid-1.pdf",
    localPdfPath: "./books/materi-ummi-jilid-1.pdf",
    category: "tahsin",
    size: "9.7 MB",
    pageCount: 29,
    defaultRotation: 0,
  },
  {
    id: "book_ummi_2",
    driveFileId: "1BLdKfpA4Zhelg6RXZDSUE0wvy1HFEuwW",
    title: "Materi UMMI Jilid 2",
    fileName: "materi-ummi-jilid-2.pdf",
    localPdfPath: "./books/materi-ummi-jilid-2.pdf",
    category: "tahsin",
    size: "6.1 MB",
    pageCount: 28,
    defaultRotation: 0,
  },
  {
    id: "book_ummi_3",
    driveFileId: "1Z7PZ0Ciheg96R8Am6youpkEt5m0hlg98",
    title: "Materi UMMI Jilid 3",
    fileName: "materi-ummi-jilid-3.pdf",
    localPdfPath: "./books/materi-ummi-jilid-3.pdf",
    category: "tahsin",
    size: "6.2 MB",
    pageCount: 28,
    defaultRotation: 0,
  },
  {
    id: "book_ummi_4",
    driveFileId: "1ChRpxvHyn6gRTt6mUZHfPg6ty8w0KR4Z",
    title: "Materi UMMI Jilid 4",
    fileName: "materi-ummi-jilid-4.pdf",
    localPdfPath: "./books/materi-ummi-jilid-4.pdf",
    category: "tahsin",
    size: "3.5 MB",
    pageCount: 28,
    defaultRotation: 0,
  },
  {
    id: "book_ummi_5",
    driveFileId: "1p3Q4bcbXTo57_JUFWYnROGfROI4ElT5X",
    title: "Materi UMMI Jilid 5",
    fileName: "materi-ummi-jilid-5.pdf",
    localPdfPath: "./books/materi-ummi-jilid-5.pdf",
    category: "tahsin",
    size: "6.4 MB",
    pageCount: 28,
    defaultRotation: 0,
  },
  {
    id: "book_ummi_6",
    driveFileId: "1b4ojxSlTT4Wj_VRpC55IbNmhzDSyq7ri",
    title: "Materi UMMI Jilid 6",
    fileName: "materi-ummi-jilid-6.pdf",
    localPdfPath: "./books/materi-ummi-jilid-6.pdf",
    category: "tahsin",
    size: "6.7 MB",
    pageCount: 27,
    defaultRotation: 0,
  },
  {
    id: "book_quran",
    driveFileId: "1VeIthMGNpf5NJdY3ZACna-4MJ2BNzW6g",
    title: "Mushaf Al-Qur'an (The_Holy_Quran.pdf)",
    fileName: "The_Holy_Quran.pdf",
    localPdfPath: "./books/The_Holy_Quran.pdf",
    category: "both",
    size: "4.1 MB",
    pageCount: 569,
    defaultRotation: 0,
  },
];

export const INITIAL_SOP = {
  openingChecklist: [
    "Menyapa siswa dengan salam & menanyakan kabar melalui media pembelajaran (WA / Zoom / GMeet)",
    "Memastikan adab duduk, posisi buku ajar/mushaf, dan kejernihan suara siswa",
    "Meninjau catatan koreksi & target dari pertemuan sebelumnya",
  ],
  openingPrayer: {
    title: "Doa Pembuka Belajar Al-Qur'an",
    arabic:
      "رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي وَاحْلُلْ عُقْدَةً مِنْ لِسَانِي يَفْقَهُوا قَوْلِي ، رَبِّ زِدْنِي عِلْمًا وَارْزُقْنِي فَهْمًا",
    latin:
      "Robbisyrah lii shadrii wa yassir lii amrii wahlul 'uqdatan min lisaanii yafqahuu qaulii. Robbi zidnii 'ilmaa warzuqnii fahmaa.",
    meaning:
      "Ya Rabbku, lapangkanlah dadaku, mudahkanlah urusanku, dan lepaskanlah kekakuan dari lidahku agar mereka mengerti perkataanku. Ya Rabbku, tambahkanlah kepadaku ilmu dan berilah aku kefahaman.",
  },
  khotmilPrayer: {
    title: "Doa Khotmil Qur'an (Penutup Tilawah / Hafalan)",
    arabic:
      "اللَّهُمَّ ارْحَمْنَا بِالْقُرْآنِ ، وَاجْعَلْهُ لَنَا إِمَامًا وَنُورًا وَهُدًى وَرَحْمَةً ، اللَّهُمَّ ذَكِّرْنَا مِنْهُ مَا نَسِينَا ، وَعَلِّمْنَا مِنْهُ مَا جَهِلْنَا ، وَارْزُقْنَا تِلَاوَتَهُ آنَاءَ اللَّيْلِ وَأَطْرَافَ النَّهَارِ ، وَاجْعَلْهُ لَنَا حُجَّةً يَا رَبَّ الْعَالَمِينَ",
    latin:
      "Allahummarhamnaa bil Qur'aan, waj'alhu lanaa imaaman wa nuuran wa hudan wa rahmah. Allahumma dzakkirnaa minhu maa nasiinaa, wa 'allimnaa minhu maa jahilnaa, warzuqnaa tilaawatahu aanaa'al-laili wa athraafan-nahaar, waj'alhu lanaa hujjatan yaa Rabbal 'aalamiin.",
    meaning:
      "Ya Allah, rahmatilah kami dengan Al-Qur'an, dan jadikanlah ia bagi kami sebagai pemimpin, cahaya, petunjuk, dan rahmat. Ya Allah, ingatkanlah kami apa yang terlupa darinya, ajarkanlah kami apa yang belum kami ketahui darinya, karuniakanlah kami kesempatan membacanya di waktu malam dan siang hari, dan jadikanlah ia pembela bagi kami, wahai Rabb semesta alam.",
  },
  closingPrayer: {
    title: "Doa Kafaratul Majelis",
    arabic:
      "سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ أَشْهَدُ أَنْ لَا إِلَٰهَ إِلَّا أَنْتَ أَسْتَغْفِرُكَ وَأَتُوبُ إِلَيْكَ",
    latin:
      "Subhaanakallaahumma wa bihamdika asyhadu allaa ilaaha illaa anta astaghfiruka wa atuubu ilaik.",
    meaning:
      "Mahasuci Engkau ya Allah dan dengan memuji-Mu, aku bersaksi tiada sesembahan yang berhak disembah selain Engkau, aku memohon ampun dan bertobat kepada-Mu.",
  },
};

export const INITIAL_ERROR_TEMPLATES = [
  // Lahn Jali (Merah)
  {
    id: "tpl_jali_makhraj",
    category: "jali",
    label: "Salah Makhraj / Tertukar Huruf",
    tip: "Perhatikan titik keluar huruf (misal: ح vs ه، ع vs ء، ذ vs ز، ص vs س).",
  },
  {
    id: "tpl_jali_harakat",
    category: "jali",
    label: "Salah Harakat / Syakal",
    tip: "Pastikan fathah, kasrah, dhammah, sukun, dan tasydid dibaca tepat sesuai mushaf.",
  },
  {
    id: "tpl_jali_tambah_kurang",
    category: "jali",
    label: "Menambah / Mengurangi Huruf",
    tip: "Jangan menghilangkan huruf mad/sukun atau menambah bunyi huruf baru.",
  },
  {
    id: "tpl_jali_waqaf",
    category: "jali",
    label: "Waqaf / Ibtida' Merusak Makna",
    tip: "Berhenti dan mulai kembali pada tempat waqaf yang tepat agar makna terjaga.",
  },
  // Lahn Khafi (Oranye)
  {
    id: "tpl_khafi_mad",
    category: "khafi",
    label: "Panjang-Pendek Mad Kurang Tepat",
    tip: "Jaga konsistensi harakat: Mad Thabi'i (2), Wajib/Jaiz (4–5), Lazim (6).",
  },
  {
    id: "tpl_khafi_ghunnah",
    category: "khafi",
    label: "Ghunnah / Dengung Kurang Ditahan",
    tip: "Tahan dengung di pangkal hidung (khaisyum) sekitar 2 harakat penuh.",
  },
  {
    id: "tpl_khafi_nun_mim",
    category: "khafi",
    label: "Hukum Nun / Mim Sukun (Ikhfa'/Idgham/Izhar)",
    tip: "Terapkan samar (ikhfa'), lebur (idgham), atau jelas (izhar) dengan tepat.",
  },
  {
    id: "tpl_khafi_qalqalah",
    category: "khafi",
    label: "Pantulan Qalqalah Kurang Jelas",
    tip: "Pantulkan huruf ق ط ب ج د saat sukun tanpa menambahkan bunyi vokal 'e'.",
  },
  {
    id: "tpl_khafi_tafkhim",
    category: "khafi",
    label: "Tafkhim / Tarqiq (Tebal-Tipis)",
    tip: "Tebalkan huruf isti'la (خ ص ض غ ط ق ظ) dan Ra' tebal; tipiskan saat tarqiq.",
  },
  {
    id: "tpl_khafi_sifat",
    category: "khafi",
    label: "Sifatul Huruf (Hams / Shafir / Istithalah)",
    tip: "Alirkan nafas tipis pada huruf hams (فحثه شخص سكت) saat sukun.",
  },
  // Kesalahan Lazim & Tahfidz (Biru)
  {
    id: "tpl_lazim_lupa",
    category: "lazim",
    label: "Lupa Kata / Lupa Lanjutan Ayat",
    tip: "Ulangi rangkaian 3 ayat terkait (tikrar) minimal 5x agar sambungan melekat.",
  },
  {
    id: "tpl_lazim_mutasyabihat",
    category: "lazim",
    label: "Tertukar Ayat (Mutasyabihat)",
    tip: "Bandingkan kata kunci pembeda antara dua ayat yang mirip.",
  },
  {
    id: "tpl_lazim_ragu",
    category: "lazim",
    label: "Ragu-ragu / Terhenti (Tawaqquf)",
    tip: "Perbanyak muraja'ah harian agar ritme bacaan lancar tanpa jeda ragu.",
  },
  {
    id: "tpl_lazim_tempo",
    category: "lazim",
    label: "Tempo Terlalu Cepat / Nafas Pendek",
    tip: "Baca dengan tartil tenang dan atur pengambilan nafas di tanda waqaf.",
  },
];

export const INITIAL_USERS = [
  {
    id: "u_admin_1",
    role: "admin",
    name: "Ust. Ahmad Fauzan",
    email: "admin@quranic.id",
    title: "Koordinator Kurikulum",
    avatarColor: "",
  },
  {
    id: "u_guru_1",
    role: "guru",
    name: "Ustadzah Aisyah Rahma",
    email: "aisyah@quranic.id",
    title: "Pengajar Tahsin & Tahfidz",
    avatarColor: "teal",
  },
  {
    id: "u_guru_2",
    role: "guru",
    name: "Ust. Bilal Al-Hafidz",
    email: "bilal@quranic.id",
    title: "Pengajar Tahfidz",
    avatarColor: "teal",
  },
  {
    id: "u_siswa_1",
    role: "siswa",
    name: "Zaidan Al-Farizi",
    email: "zaidan@quranic.id",
    className: "Halaqah Abu Bakar",
    teacherId: "u_guru_1",
    parentId: "u_wali_1",
    avatarColor: "blue",
    progress: {
      tahsin: {
        bookId: "book_ummi_3",
        bookPage: 5,
        page: 9, // Calibrated PDF page for UMMI Jilid 3 Hal. 5 (Left of PDF p.9)
        label: "Materi UMMI Jilid 3 — Hal. 5",
        percent: 62,
        lastGrade: "Belum Sempurna / Perlu Ulang",
        lastPassed: false,
        nextTarget: "Mengulang Materi UMMI Jilid 3 — Hal. 5 (PDF p.9)",
      },
      tahfidz: {
        bookId: "book_quran",
        page: 545,
        surah: "QS. An-Naba' (78) Ayat 1–12",
        juz: "Juz 30",
        percent: 45,
        lastGrade: "Maqbul",
        lastPassed: true,
        nextTarget: "Lanjut QS. An-Naba' (78) Ayat 13–22 (Hal. 545)",
      },
    },
  },
  {
    id: "u_siswa_2",
    role: "siswa",
    name: "Hana Humaira",
    email: "hana@quranic.id",
    className: "Halaqah Abu Bakar",
    teacherId: "u_guru_1",
    parentId: "u_wali_1",
    avatarColor: "blue",
    progress: {
      tahsin: {
        bookId: "book_iqro",
        jilid: 2,
        bookPage: 12,
        page: 50, // Calibrated PDF page for Iqro' Jilid 2 Hal. 12 (12 + 38 = 50)
        label: "Buku Iqro' Jilid 2 — Hal. 12",
        percent: 38,
        lastGrade: "Mumtaz",
        lastPassed: true,
        nextTarget: "Lanjut Buku Iqro' Jilid 2 — Hal. 13 (PDF p.51)",
      },
      tahfidz: {
        bookId: "book_quran",
        page: 569,
        surah: "QS. Al-Ikhlas (112) Ayat 1–4",
        juz: "Juz 30",
        percent: 70,
        lastGrade: "Mumtaz",
        lastPassed: true,
        nextTarget: "Lanjut QS. Al-Falaq (113) Ayat 1–5 (Hal. 569)",
      },
    },
  },
  {
    id: "u_siswa_3",
    role: "siswa",
    name: "Rayyan Pratama",
    email: "rayyan@quranic.id",
    className: "Halaqah Abu Bakar",
    teacherId: "u_guru_1",
    parentId: "u_wali_2",
    avatarColor: "blue",
    progress: {
      tahsin: {
        bookId: "book_ummi_5",
        bookPage: 4,
        page: 9, // Calibrated PDF page for UMMI Jilid 5 Hal. 4 (Right of PDF p.9)
        label: "Materi UMMI Jilid 5 — Hal. 4",
        percent: 84,
        lastGrade: "Jayyid Jiddan",
        lastPassed: true,
        nextTarget: "Lanjut Materi UMMI Jilid 5 — Hal. 5 (PDF p.9)",
      },
      tahfidz: {
        bookId: "book_quran",
        page: 524,
        surah: "QS. Al-Mulk (67) Ayat 1–10",
        juz: "Juz 29",
        percent: 52,
        lastGrade: "Jayyid",
        lastPassed: true,
        nextTarget: "Lanjut QS. Al-Mulk (67) Ayat 11–20 (Hal. 524)",
      },
    },
  },
  {
    id: "u_wali_1",
    role: "wali",
    name: "Bapak Hendra Wijaya",
    email: "hendra.wali@quranic.id",
    title: "Wali dari Zaidan & Hana",
    childrenIds: ["u_siswa_1", "u_siswa_2"],
    avatarColor: "gold",
  },
  {
    id: "u_wali_2",
    role: "wali",
    name: "Ibu Siti Maryam",
    email: "maryam.wali@quranic.id",
    title: "Wali dari Rayyan",
    childrenIds: ["u_siswa_3"],
    avatarColor: "gold",
  },
];

// Per-student isolated annotations with MULTI-ERROR support per Pin!
// key = `${studentId}::${bookId}::${page}`
export const INITIAL_ANNOTATIONS = {
  "u_siswa_1::book_ummi_3::9": {
    strokes: [
      {
        id: "str_1",
        tool: "highlighter",
        color: "#d97706",
        points: [
          { x: 68, y: 36 },
          { x: 52, y: 36 },
        ],
      },
    ],
    pins: [
      {
        id: "pin_z1",
        x: 62,
        y: 36,
        errors: [
          {
            category: "jali",
            templateId: "tpl_jali_makhraj",
            templateLabel: "Salah Makhraj / Tertukar Huruf",
            tip: "Perhatikan titik keluar huruf (misal: ح vs ه، ع vs ء، ذ vs ز، ص vs س).",
          },
          {
            category: "khafi",
            templateId: "tpl_khafi_mad",
            templateLabel: "Panjang-Pendek Mad Kurang Tepat",
            tip: "Jaga konsistensi harakat: Mad Thabi'i (2), Wajib/Jaiz (4–5), Lazim (6).",
          },
        ],
        note: "Pada kata ini sekaligus perhatikan makhraj 'ع' dari tengah tenggorokan dan tahan Mad Thabi'i 2 harakat.",
        audioDataUrl: null,
        sessionId: "sess_demo_1",
        createdAt: "2026-12-19T08:25:00+07:00",
        authorName: "Ustadzah Aisyah Rahma",
      },
      {
        id: "pin_z2",
        x: 34,
        y: 58,
        errors: [
          {
            category: "khafi",
            templateId: "tpl_khafi_ghunnah",
            templateLabel: "Ghunnah / Dengung Kurang Ditahan",
            tip: "Tahan dengung di pangkal hidung (khaisyum) sekitar 2 harakat penuh.",
          },
        ],
        note: "Tahan dengung 2 harakat penuh sebelum berpindah ke huruf berikutnya.",
        audioDataUrl: null,
        sessionId: "sess_demo_1",
        createdAt: "2026-12-19T08:30:00+07:00",
        authorName: "Ustadzah Aisyah Rahma",
      },
    ],
  },
  "u_siswa_1::book_quran::545": {
    strokes: [],
    pins: [
      {
        id: "pin_z3",
        x: 52,
        y: 48,
        errors: [
          {
            category: "lazim",
            templateId: "tpl_lazim_lupa",
            templateLabel: "Lupa Kata / Lupa Lanjutan Ayat",
            tip: "Ulangi rangkaian 3 ayat terkait (tikrar) minimal 5x agar sambungan melekat.",
          },
          {
            category: "lazim",
            templateId: "tpl_lazim_tempo",
            templateLabel: "Tempo Terlalu Cepat / Nafas Pendek",
            tip: "Baca dengan tartil tenang dan atur pengambilan nafas di tanda waqaf.",
          },
        ],
        note: "Sempat terhenti karena membaca terlalu cepat; ulangi dengan ritme tenang.",
        audioDataUrl: null,
        sessionId: "sess_demo_1",
        createdAt: "2026-12-19T08:42:00+07:00",
        authorName: "Ustadzah Aisyah Rahma",
      },
    ],
  },
  "u_siswa_2::book_iqro::50": {
    strokes: [],
    pins: [
      {
        id: "pin_h1",
        x: 68,
        y: 42,
        errors: [
          {
            category: "khafi",
            templateId: "tpl_khafi_mad",
            templateLabel: "Panjang-Pendek Mad Kurang Tepat",
            tip: "Jaga konsistensi harakat: Mad Thabi'i (2), Wajib/Jaiz (4–5), Lazim (6).",
          },
        ],
        note: "Bedakan bacaan pendek 1 harakat dan bacaan panjang mad 2 harakat.",
        audioDataUrl: null,
        sessionId: "sess_demo_2",
        createdAt: "2026-12-18T16:18:00+07:00",
        authorName: "Ustadzah Aisyah Rahma",
      },
    ],
  },
  "u_siswa_3::book_ummi_5::9": {
    strokes: [],
    pins: [
      {
        id: "pin_r1",
        x: 46,
        y: 56,
        errors: [
          {
            category: "khafi",
            templateId: "tpl_khafi_qalqalah",
            templateLabel: "Pantulan Qalqalah Kurang Jelas",
            tip: "Pantulkan huruf ق ط ب ج د saat sukun tanpa menambahkan bunyi vokal 'e'.",
          },
        ],
        note: "Pantulkan huruf qalqalah sukun dengan ringan dan bersih.",
        audioDataUrl: null,
        sessionId: "sess_demo_3",
        createdAt: "2026-12-20T09:20:00+07:00",
        authorName: "Ustadzah Aisyah Rahma",
      },
    ],
  },
};

export const INITIAL_SCHEDULES = [
  {
    id: "sch_zaidan",
    studentId: "u_siswa_1",
    teacherId: "u_guru_1",
    type: "rutin", // 'rutin' | 'fleksibel'
    days: ["Senin", "Rabu", "Jumat"],
    startTime: "08:00",
    durationMin: 30,
    toleranceMin: 5,
    sessionsPerWeek: 3,
    note: "Halaqah Pagi Rutin — toleransi 5 menit",
  },
  {
    id: "sch_hana",
    studentId: "u_siswa_2",
    teacherId: "u_guru_1",
    type: "rutin",
    days: ["Selasa", "Kamis", "Sabtu"],
    startTime: "16:00",
    durationMin: 30,
    toleranceMin: 10,
    sessionsPerWeek: 3,
    note: "Kelas Sore Iqro' & Juz 30",
  },
  {
    id: "sch_rayyan",
    studentId: "u_siswa_3",
    teacherId: "u_guru_1",
    type: "fleksibel",
    days: [],
    startTime: "09:00",
    durationMin: 35,
    toleranceMin: 10,
    sessionsPerWeek: 3,
    note: "Jadwal fleksibel 3x/pekan sesuai kesepakatan wali & guru",
  },
];

export const INITIAL_SESSIONS = [
  {
    id: "sess_demo_1",
    studentId: "u_siswa_1",
    teacherId: "u_guru_1",
    date: "2026-12-19",
    startedAt: "2026-12-19T08:10:00+07:00",
    endedAt: "2026-12-19T08:50:00+07:00",
    durationSec: 2400,
    meetingChannel: "Zoom",
    punctuality: { status: "terlambat", lateMinutes: 10, scheduledTime: "08:00", label: "Terlambat 10 mnt (Jadwal 08:00)" },
    modeType: "both",
    status: "COMPLETED",
    sopCompleted: {
      opening: true,
      openingPrayer: true,
      khotmilPrayer: true,
      closingPrayer: true,
    },
    modules: {
      tahsin: {
        bookId: "book_ummi_3",
        bookPage: 5,
        endBookPage: 5,
        page: 9,
        endPage: 9,
        rangeLabel: "Materi UMMI Jilid 3 — Hal. 5",
        grade: "Belum Sempurna / Perlu Ulang",
        passed: false,
      },
      tahfidz: {
        bookId: "book_quran",
        page: 545,
        endPage: 545,
        surahNum: 78,
        endSurahNum: 78,
        ayahStart: 1,
        ayahEnd: 12,
        rangeLabel: "QS. An-Naba' (78) Ayat 1–12",
        grade: "Maqbul",
        passed: true,
      },
    },
    errorSummary: { jali: 1, khafi: 2, lazim: 2 },
    recommendation: {
      action: "repeat",
      title: "Saran Sistem: Ulangi Halaman / Tingkat Ini",
      reason: "Masih terdapat 1 Lahn Jali (Salah Makhraj). Disarankan mantapkan 1x lagi sebelum naik.",
    },
    appreciation:
      "Alhamdulillah Zaidan sudah membaca dengan suara lantang dan penuh semangat! Tinggal mantapkan makhraj 'ع' dan dengung ghunnah pada halaman ini, insyaAllah pertemuan berikutnya langsung lancar naik tingkat.",
    teacherNote:
      "Mohon didampingi di rumah untuk membuka PDF UMMI Jilid 3 Hal. 5 dan menekan pin koreksi nomor 1 & 2.",
    nextTarget: "Mantapkan UMMI Jilid 3 Hal. 5 → Lanjut Hal. 6",
    tajwidOral: {
      chapterId: "bab_2",
      chapterTitle: "Bab 2: Makharijul Huruf",
      items: [
        {
          prompt: "Sebutkan 5 makhraj utama huruf hijaiyah secara berurutan!",
          rating: "paham",
        },
        {
          prompt: "Praktikkan pelafalan perbedaan huruf ح، هـ، خ dengan metode sukun lalu sebutkan 1 contoh ayat!",
          rating: "sebagian",
        },
        {
          prompt: "Di mana letak makhraj huruf ض (Dhad) dan bagaimana membedakannya dari د (Dal)?",
          rating: "paham",
        },
      ],
      note: "Zaidan sudah hafal 5 makhraj umum dengan baik, tinggal memantapkan pembedaan huruf tengah tenggorokan (ع dan ح) saat membaca ayat panjang.",
    },
    summaryAudioUrl: null,
  },
  {
    id: "sess_demo_2",
    studentId: "u_siswa_2",
    teacherId: "u_guru_1",
    date: "2026-12-18",
    startedAt: "2026-12-18T16:00:00+07:00",
    endedAt: "2026-12-18T16:30:00+07:00",
    durationSec: 1800,
    meetingChannel: "WhatsApp Video",
    punctuality: { status: "tepat_waktu", lateMinutes: 0, scheduledTime: "16:00", label: "Tepat Waktu (Jadwal 16:00)" },
    modeType: "tahsin",
    status: "COMPLETED",
    sopCompleted: {
      opening: true,
      openingPrayer: true,
      khotmilPrayer: true,
      closingPrayer: true,
    },
    modules: {
      tahsin: {
        bookId: "book_iqro",
        jilid: 2,
        bookPage: 12,
        endBookPage: 12,
        page: 50,
        endPage: 50,
        rangeLabel: "Buku Iqro' Jilid 2 — Hal. 12",
        grade: "Mumtaz",
        passed: true,
      },
      tahfidz: null,
    },
    errorSummary: { jali: 0, khafi: 1, lazim: 0 },
    recommendation: {
      action: "advance",
      title: "Saran Sistem: Lanjut ke Tingkat / Halaman Berikutnya",
      reason: "0 Lahn Jali dan hanya 1 catatan ringan. Sangat layak lanjut ke halaman berikutnya.",
    },
    appreciation:
      "MasyaAllah Hana! Hari ini bacaanmu sangat baik dan hampir tanpa kesalahan berarti (0 Lahn Jali). Pertahankan ketelitian panjang-pendeknya ya, siap melangkah ke halaman berikutnya!",
    teacherNote: "Hana sangat antusias dan bacaannya lancar. Siap lanjut ke Iqro' Hal. 13.",
    nextTarget: "Buku Iqro' Hal. 13",
    summaryAudioUrl: null,
  },
  {
    id: "sess_demo_3",
    studentId: "u_siswa_3",
    teacherId: "u_guru_1",
    date: "2026-12-20",
    startedAt: "2026-12-20T09:00:00+07:00",
    endedAt: "2026-12-20T09:35:00+07:00",
    durationSec: 2100,
    meetingChannel: "Google Meet",
    punctuality: { status: "fleksibel", lateMinutes: 0, scheduledTime: "09:00", label: "Tepat Waktu • Jadwal Fleksibel (09:00)" },
    modeType: "tahsin",
    status: "COMPLETED",
    sopCompleted: {
      opening: true,
      openingPrayer: true,
      khotmilPrayer: true,
      closingPrayer: true,
    },
    modules: {
      tahsin: {
        bookId: "book_ummi_5",
        bookPage: 4,
        endBookPage: 4,
        page: 9,
        endPage: 9,
        rangeLabel: "Materi UMMI Jilid 5 — Hal. 4",
        grade: "Jayyid Jiddan",
        passed: true,
      },
      tahfidz: null,
    },
    errorSummary: { jali: 0, khafi: 1, lazim: 0 },
    recommendation: {
      action: "advance",
      title: "Saran Sistem: Lanjut ke Tingkat / Halaman Berikutnya",
      reason: "0 Lahn Jali dan sangat minim kesalahan ringan.",
    },
    appreciation:
      "Barakallahu fiik Rayyan! Hari ini tidak ada kesalahan berarti (0 Lahn Jali), tinggal memperjelas pantulan qalqalah agar bacaan semakin sempurna.",
    teacherNote: "Siap lanjut ke UMMI Jilid 5 Hal. 5.",
    nextTarget: "UMMI Jilid 5 Hal. 5",
    summaryAudioUrl: null,
  },
];

// Initial self-paced Tajwid Module progress (Pretest, 8 Chapters + Ulangan, Final Exam, & Live Oral Q&A Checks)
export const INITIAL_TAJWID_PROGRESS = {
  u_siswa_1: {
    pretest: {
      score: 50,
      correct: 4,
      total: 8,
      takenAt: "2026-12-10T08:00:00+07:00",
      byChapter: {
        bab_1: true,
        bab_2: false,
        bab_3: false,
        bab_4: true,
        bab_5: true,
        bab_6: false,
        bab_7: true,
        bab_8: false,
      },
    },
    completedChapters: ["bab_1", "bab_2", "bab_3", "bab_4"],
    chapterQuizzes: {
      bab_1: { score: 100, correct: 5, total: 5, attempts: 1, lastAt: "2026-12-11T16:15:00+07:00" },
      bab_2: { score: 60, correct: 3, total: 5, attempts: 1, lastAt: "2026-12-14T16:30:00+07:00" },
      bab_3: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-16T17:00:00+07:00" },
      bab_4: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-18T17:10:00+07:00" },
    },
    finalExam: null,
    oralChecks: [
      {
        id: "oral_demo_z1",
        sessionId: "sess_demo_1",
        date: "2026-12-19",
        createdAt: "2026-12-19T08:45:00+07:00",
        teacherName: "Ustadzah Aisyah Rahma",
        chapterId: "bab_2",
        items: [
          { prompt: "Sebutkan 5 makhraj utama huruf hijaiyah secara berurutan!", rating: "paham" },
          {
            prompt: "Praktikkan pelafalan perbedaan huruf ح، هـ، خ dengan metode sukun lalu sebutkan 1 contoh ayat!",
            rating: "sebagian",
          },
          { prompt: "Di mana letak makhraj huruf ض (Dhad) dan bagaimana membedakannya dari د (Dal)?", rating: "paham" },
        ],
        note: "Zaidan sudah hafal 5 makhraj umum dengan baik, tinggal memantapkan pembedaan huruf tengah tenggorokan (ع dan ح) saat membaca ayat panjang.",
      },
    ],
  },
  u_siswa_2: {
    pretest: {
      score: 63,
      correct: 5,
      total: 8,
      takenAt: "2026-12-12T15:30:00+07:00",
      byChapter: {
        bab_1: true,
        bab_2: true,
        bab_3: false,
        bab_4: true,
        bab_5: true,
        bab_6: true,
        bab_7: false,
        bab_8: false,
      },
    },
    completedChapters: ["bab_1", "bab_2"],
    chapterQuizzes: {
      bab_1: { score: 100, correct: 5, total: 5, attempts: 1, lastAt: "2026-12-14T17:00:00+07:00" },
      bab_2: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-17T17:20:00+07:00" },
    },
    finalExam: null,
    oralChecks: [
      {
        id: "oral_demo_h1",
        sessionId: "sess_demo_2",
        date: "2026-12-18",
        createdAt: "2026-12-18T16:25:00+07:00",
        teacherName: "Ustadzah Aisyah Rahma",
        chapterId: "bab_1",
        items: [
          { prompt: "Jelaskan dengan bahasamu sendiri perbedaan antara Lahn Jali dan Lahn Khafi!", rating: "paham" },
          {
            prompt: "Berikan satu contoh kesalahan harakat yang termasuk Lahn Jali dan bacakan cara membacanya yang benar!",
            rating: "paham",
          },
          {
            prompt: "Tempo bacaan manakah yang sebaiknya digunakan saat muraja'ah cepat dan saat belajar talaqqi?",
            rating: "paham",
          },
        ],
        note: "Hana mampu menjelaskan perbedaan Lahn Jali dan Khafi dengan sangat lugas disertai contoh bacaan yang tepat.",
      },
    ],
  },
  u_siswa_3: {
    pretest: {
      score: 63,
      correct: 5,
      total: 8,
      takenAt: "2026-12-01T09:00:00+07:00",
      byChapter: {
        bab_1: true,
        bab_2: true,
        bab_3: true,
        bab_4: true,
        bab_5: false,
        bab_6: true,
        bab_7: false,
        bab_8: false,
      },
    },
    completedChapters: ["bab_1", "bab_2", "bab_3", "bab_4", "bab_5", "bab_6", "bab_7", "bab_8"],
    chapterQuizzes: {
      bab_1: { score: 100, correct: 5, total: 5, attempts: 1, lastAt: "2026-12-02T15:00:00+07:00" },
      bab_2: { score: 100, correct: 5, total: 5, attempts: 1, lastAt: "2026-12-04T15:00:00+07:00" },
      bab_3: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-06T15:00:00+07:00" },
      bab_4: { score: 100, correct: 5, total: 5, attempts: 1, lastAt: "2026-12-08T15:00:00+07:00" },
      bab_5: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-10T15:00:00+07:00" },
      bab_6: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-13T15:00:00+07:00" },
      bab_7: { score: 100, correct: 5, total: 5, attempts: 1, lastAt: "2026-12-15T15:00:00+07:00" },
      bab_8: { score: 80, correct: 4, total: 5, attempts: 1, lastAt: "2026-12-18T15:00:00+07:00" },
    },
    finalExam: {
      score: 88,
      correct: 14,
      total: 16,
      attempts: 1,
      takenAt: "2026-12-19T14:20:00+07:00",
      byChapter: {
        bab_1: 100,
        bab_2: 100,
        bab_3: 100,
        bab_4: 100,
        bab_5: 100,
        bab_6: 50,
        bab_7: 100,
        bab_8: 50,
      },
    },
    oralChecks: [
      {
        id: "oral_demo_r1",
        sessionId: "sess_demo_3",
        date: "2026-12-20",
        createdAt: "2026-12-20T09:30:00+07:00",
        teacherName: "Ustadzah Aisyah Rahma",
        chapterId: "bab_6",
        items: [
          { prompt: "Kapan Lam pada lafaz 'Allah' dibaca tebal dan kapan dibaca tipis? Berikan contoh bacaannya!", rating: "paham" },
          { prompt: "Bacakan contoh Ra' Tafkhim dan Ra' Tarqiq (misal pada kata قَدِيرٌ saat waqaf)!", rating: "paham" },
          { prompt: "Praktikkan perbedaan pantulan Qalqalah Sughra dan Qalqalah Kubra!", rating: "sebagian" },
        ],
        note: "Penguasaan teori sangat baik; pantulan Qalqalah Kubra sudah tepat, tinggal memperhalus Qalqalah Sughra agar tidak memantul berlebihan.",
      },
    ],
  },
};
