// Comprehensive 8-Chapter Tajwid Curriculum (Makhraj & Sifat -> Hukum Bacaan -> Waqaf & Ibtida')
// Includes: Structured lessons with Arabic examples, Pretest (8Q), Per-Chapter Ulangan (5Q x 8 = 40Q),
// Comprehensive Final Exam (16Q), and Live Oral Q&A + Example Prompts for Teachers.

export const TAJWID_CHAPTERS = [
  {
    id: "bab_1",
    number: 1,
    title: "Pengantar Ilmu Tajwid & Kaidah Lahn",
    shortTitle: "Pengantar & Lahn",
    durationMin: 15,
    expandedDiscussion: [
      {heading:"Menjaga huruf, bukan sekadar memperindah suara", paragraphs:[
        "Tajwid membimbing pembaca mengucapkan huruf dari tempat keluarnya, menjaga sifat asli huruf, lalu menerapkan hukum yang muncul karena huruf di sekitarnya. Karena itu, bacaan yang terdengar merdu tetap perlu diperiksa: apakah hurufnya tepat, panjangnya terjaga, dan tempat berhentinya sesuai?",
        "Latihan dimulai dari mendengar contoh guru, menirukan satu potongan pendek, lalu mengulang dengan tempo stabil. Guru membetulkan satu sasaran pada satu waktu—misalnya makhraj, ghunnah, atau mad—agar siswa dapat membedakan bunyi yang berubah."
      ]},
      {heading:"Tempo membantu latihan tetap tertib", paragraphs:[
        "Tahqiq memberi ruang untuk mengamati gerak lidah dan bibir. Tartil menjaga ketenangan dan kejelasan. Tadwir berada di antara tartil dan hadr. Hadr lebih cepat, tetapi tidak boleh membuat huruf, dengung, atau panjang mad hilang.",
        "Gunakan tempo yang memungkinkan setiap hukum tetap terdengar. Saat muraja'ah, jangan mempercepat bacaan sampai sifat huruf melebur; saat talaqqi, jangan memanjangkan bunyi di luar kadar yang dipelajari."
      ]},
      {heading:"Membedakan jenis kekeliruan", paragraphs:[
        "Lahn jali tampak pada perubahan huruf atau harakat dan dapat mengubah lafaz. Lahn khafi terjadi ketika hukum bacaan kurang sempurna, misalnya dengung atau mad tidak konsisten. Catat bentuk kesalahan dan contoh yang benar, lalu minta siswa mengulang pada kata dan konteks ayat yang sama."
      ]}
    ],
    summary:["Tajwid menjaga makhraj, sifat huruf, dan hukum bacaan.","Pilih tempo sesuai tujuan tanpa menghilangkan hak huruf.","Pisahkan koreksi lahn jali dan lahn khafi, lalu latih ulang pada contoh yang sama."],
    references:[{id:"tajwid",note:"Bagian pengantar, tanda huruf, dan pengucapan; gunakan bersama talaqqi guru."}],
    objectives: [
      "Memahami pengertian, tujuan, dan hukum mengamalkan ilmu tajwid.",
      "Mengenali 4 tingkatan tempo bacaan Al-Qur'an (Tahqiq, Tartil, Tadwir, Hadr).",
      "Membedakan Lahn Jali (kesalahan berat) dan Lahn Khafi (kesalahan ringan/tajwid).",
    ],
    sections: [
      {
        heading: "1. Pengertian & Hukum Ilmu Tajwid",
        body: "Secara bahasa, Tajwid (التَّجْوِيدُ) berarti membaguskan atau memperindah. Secara istilah, ilmu tajwid adalah ilmu untuk mengeluarkan setiap huruf dari makhrajnya serta memberikan hak (sifat lazimah) dan mustahaknya (sifat aridhah). Mempelajari teorinya adalah Fardhu Kifayah, sedangkan mengamalkannya saat membaca Al-Qur'an adalah Fardhu 'Ain.",
      },
      {
        heading: "2. Empat Tingkatan Tempo Membaca Al-Qur'an",
        table: [
          ["Tahqiq", "Sangat perlahan dan teliti, khusus untuk latihan/talaqqi pemula agar makhraj & sifat sempurna."],
          ["Tartil", "Perlahan, tenang, dan tadabbur dengan tetap menjaga seluruh kaidah tajwid (QS. Al-Muzzammil: 4)."],
          ["Tadwir", "Tempo sedang, antara tartil dan hadr, paling sering dipakai dalam shalat berjamaah."],
          ["Hadr", "Cepat namun tetap menjaga hukum tajwid, mad, dan ghunnah (biasa untuk muraja'ah hafalan)."],
        ],
      },
      {
        heading: "3. Lahn Jali vs Lahn Khafi",
        table: [
          ["Lahn Jali (Kesalahan Jelas/Berat)", "Salah huruf, salah harakat, menambah/mengurangi huruf yang merusak struktur bahasa/makna. Hukumnya haram jika disengaja."],
          ["Lahn Khafi (Kesalahan Tersembunyi)", "Kekeliruan pada kesempurnaan tajwid (misal kurang dengung ghunnah, mad tidak konsisten, tafkhim/tarqiq kurang tepat)."],
        ],
      },
    ],
    examples: [
      { arabic: "وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا", ref: "QS. Al-Muzzammil: 4", note: "Perintah membaca Al-Qur'an secara tartil." },
      { arabic: "أَنْعَمْتَ ≠ أَنْعَمْتُ", ref: "Contoh Lahn Jali", note: "Mengubah harakat fathah menjadi dhammah mengubah makna ('Engkau beri nikmat' menjadi 'Aku beri nikmat')." },
    ],
    oralPrompts: [
      "Jelaskan dengan bahasamu sendiri perbedaan antara Lahn Jali dan Lahn Khafi!",
      "Berikan satu contoh kesalahan harakat yang termasuk Lahn Jali dan bacakan cara membacanya yang benar!",
      "Tempo bacaan manakah yang sebaiknya digunakan saat muraja'ah cepat dan saat belajar talaqqi?",
    ],
    quiz: [
      {
        q: "Hukum mengamalkan ilmu tajwid ketika membaca Al-Qur'an bagi setiap muslim adalah...",
        options: ["Sunnah Muakkad", "Fardhu 'Ain", "Fardhu Kifayah", "Mubah"],
        answer: 1,
        explain: "Mempelajari teori tajwid hukumnya Fardhu Kifayah, sedangkan mengamalkannya saat membaca Al-Qur'an hukumnya Fardhu 'Ain.",
      },
      {
        q: "Mengubah huruf ع (ain) menjadi أ (hamzah) pada kata 'أَعُوذُ' termasuk kategori kesalahan...",
        options: ["Lahn Khafi", "Lahn Jali", "Waqaf Qabih", "Saktah"],
        answer: 1,
        explain: "Tertukar huruf atau salah harakat yang merusak lafaz/makna adalah Lahn Jali (kesalahan berat).",
      },
      {
        q: "Tingkatan tempo membaca Al-Qur'an yang sangat pelan dan digunakan khusus untuk melatih pemula dalam talaqqi disebut...",
        options: ["Hadr", "Tadwir", "Tahqiq", "Murattal"],
        answer: 2,
        explain: "Tahqiq lebih perlahan dari tartil dan ditujukan untuk latihan pengucapan huruf & tajwid secara presisi.",
      },
      {
        q: "Kurang menahan dengung ghunnah pada hukum Ikhfa' termasuk kesalahan...",
        options: ["Lahn Jali", "Lahn Khafi", "Ibtida' Qabih", "Salah Makhraj"],
        answer: 1,
        explain: "Ketidaksempurnaan penerapan ghunnah/mad yang tidak mengubah huruf maupun makna dasar termasuk Lahn Khafi.",
      },
      {
        q: "Tempo membaca cepat yang tetap menjaga hukum mad & ghunnah (sering dipakai untuk muraja'ah hafalan) disebut...",
        options: ["Tahqiq", "Tartil", "Tadwir", "Hadr"],
        answer: 3,
        explain: "Hadr adalah tempo cepat yang tetap mematuhi seluruh hukum tajwid.",
      },
    ],
  },
  {
    id: "bab_2",
    number: 2,
    title: "Makharijul Huruf (Tempat Keluar Huruf)",
    shortTitle: "Makharijul Huruf",
    durationMin: 25,
    expandedDiscussion: [
      {heading:"Lima kelompok makhraj dan titik-titiknya", paragraphs:[
        "Al-jauf adalah rongga mulut untuk huruf mad. Al-halq memiliki pangkal, tengah, dan ujung tenggorokan: hamzah-ha, 'ain-ha, serta ghain-kha. Asy-syafatan menggunakan bibir dan pertemuannya dengan gigi atas. Al-khaisyum menjadi jalur bunyi ghunnah.",
        "Al-lisan memiliki beberapa titik yang rapat: bagian pangkal, tengah, sisi, tepi, dan ujung lidah. Karena jaraknya berdekatan, kelompok seperti qaf-kaf, dal-ta-tha, atau sin-shad perlu dilatih dengan posisi yang jelas, bukan dengan menambah vokal."
      ]},
      {heading:"Cara menguji bunyi huruf", paragraphs:[
        "Untuk menemukan titik keluarnya, ucapkan huruf bersukun setelah hamzah berharakat, seperti a-b, a-h, atau a-'ain. Dengarkan bagian yang menyentuh atau menyempit, bukan hanya bunyi akhir. Bandingkan pasangan huruf secara bergantian dengan harakat dan volume yang sama.",
        "Perhatikan batas bibir dan gigi: fa menyentuh gigi seri atas dengan bibir bawah, sementara ba, mim, dan wau melibatkan kedua bibir. Untuk huruf tebal-tipis, pertahankan titik keluar yang sama sambil mendengar perubahan ruang suara."
      ]}
    ],
    summary:["Lima makhraj umum: al-jauf, al-halq, al-lisan, asy-syafatan, dan al-khaisyum.","Tenggorokan dan lidah memiliki beberapa titik; bedakan huruf yang berdekatan dengan posisi yang tepat.","Latih huruf sukun setelah hamzah berharakat dan jaga agar tidak muncul vokal tambahan."],
    references:[{id:"makhraj",note:"Makharijul huruf dan sifatnya dijelaskan per huruf; lihat PDF hlm. 6–40."}],
    objectives: [
      "Menghafal 5 makhraj umum (Al-Jauf, Al-Halq, Al-Lisan, Asy-Syafatan, Al-Khaisyum).",
      "Membedakan makhraj huruf-huruf yang mirip bunyinya (ح-ه، ع-ء، ص-س، ذ-ز-ظ، ق-ك).",
      "Mempraktikkan uji makhraj dengan mensukunkan huruf didahului hamzah berharakat (أَبْ، أَحْ، أَعْ).",
    ],
    sections: [
      {
        heading: "1. Lima Makhraj Utama (Umum)",
        table: [
          ["Al-Jauf (Rongga Mulut & Tenggorokan)", "3 huruf Mad: ا (setelah fathah), وْ (setelah dhammah), يْ (setelah kasrah)."],
          ["Al-Halq (Tenggorokan — 3 titik)", "Pangkal: ء هـ | Tengah: ع ح | Ujung (dekat mulut): غ خ."],
          ["Al-Lisan (Lidah — 10 titik, 18 huruf)", "Pangkal lidah: ق ك | Tengah: ج ش ي | Tepi lidah: ض ل | Ujung lidah: ن ر ط د ت ص ز س ظ ذ ث."],
          ["Asy-Syafatan (Dua Bibir — 2 titik)", "Bibir bawah + ujung gigi atas: ف | Dua bibir bertemu/memonyong: ب م و."],
          ["Al-Khaisyum (Pangkal Hidung)", "Bunyi dengung (Ghunnah) pada Nun dan Mim."],
        ],
      },
      {
        heading: "2. Pasangan Huruf yang Sering Tertukar",
        body: "Latih pembedaan tegas antara: (1) ح (tengah tenggorokan, bersih) vs هـ (pangkal tenggorokan, lega) vs خ (ujung tenggorokan, mendengkur); (2) ع (tengah tenggorokan, mengalir lembut) vs ء (pangkal tenggorokan, putus tegas); (3) ذ، ث، ظ (ujung lidah menempel ujung gigi seri atas) vs ز، س، ص (ujung lidah di belakang gigi seri bawah).",
      },
    ],
    examples: [
      { arabic: "الْحَمْدُ لِلَّهِ — اهْدِنَا — خَالِدِينَ", ref: "Makhraj Tenggorokan", note: "Bedakan tegas antara ح (tengah), هـ (pangkal), dan خ (ujung tenggorokan)." },
      { arabic: "الصِّرَاطَ الْمُسْتَقِيمَ", ref: "QS. Al-Fatihah: 6", note: "Bedakan ص (tebal/ithbaq) dengan س (tipis), serta ط dengan ت." },
    ],
    oralPrompts: [
      "Sebutkan 5 makhraj utama huruf hijaiyah secara berurutan!",
      "Praktikkan pelafalan perbedaan huruf ح، هـ، خ dengan metode sukun (أَحْ، أَهْ، أَخْ) lalu sebutkan 1 contoh ayat!",
      "Di mana letak makhraj huruf ض (Dhad) dan bagaimana membedakannya dari د (Dal)?",
    ],
    quiz: [
      {
        q: "Huruf ع (Ain) dan ح (Ha') keluar dari makhraj...",
        options: ["Pangkal tenggorokan (Aqshal Halq)", "Tengah tenggorokan (Wasathul Halq)", "Ujung tenggorokan (Adnal Halq)", "Rongga mulut (Al-Jauf)"],
        answer: 1,
        explain: "Wasathul Halq (tengah tenggorokan) adalah tempat keluar huruf ع dan ح.",
      },
      {
        q: "Manakah pasangan huruf yang keluar dari makhraj Asy-Syafatan (bibir)?",
        options: ["ق، ك، ج", "ف، ب، م، و", "ع، ح، غ، خ", "ط، د، ت"],
        answer: 1,
        explain: "Huruf bibir ada 4: ف (bibir bawah & gigi seri atas) serta ب، م، و (dua bibir).",
      },
      {
        q: "Makhraj Al-Khaisyum (pangkal hidung) khusus menghasilkan bunyi...",
        options: ["Qalqalah", "Mad Thabi'i", "Ghunnah (dengung)", "Hams"],
        answer: 2,
        explain: "Al-Khaisyum adalah tempat keluarnya bunyi dengung (ghunnah) pada Nun dan Mim.",
      },
      {
        q: "Huruf ظ، ذ، ث memiliki makhraj yang sama, yaitu ujung lidah menempel pada...",
        options: ["Langit-langit atas", "Ujung gigi seri atas", "Gusi gigi bawah", "Bibir bawah bagian dalam"],
        answer: 1,
        explain: "Huruf Litsawiyah (ظ، ذ، ث) diucapkan dengan meletakkan ujung lidah pada ujung gigi seri atas.",
      },
      {
        q: "Menurut jumhur ulama (Imam Ibnul Jazari), jumlah keseluruhan makhraj rinci dari 5 makhraj utama adalah...",
        options: ["14 makhraj", "16 makhraj", "17 makhraj", "28 makhraj"],
        answer: 2,
        explain: "Imam Ibnul Jazari menetapkan 17 makhraj khusus yang terhimpun dalam 5 makhraj umum.",
      },
    ],
  },
  {
    id: "bab_3",
    number: 3,
    title: "Sifatul Huruf (Karakteristik Bunyi Huruf)",
    shortTitle: "Sifatul Huruf",
    durationMin: 25,
    expandedDiscussion: [
      {heading:"Sifat yang berpasangan", paragraphs:[
        "Setelah makhraj tepat, periksa sifat yang membedakan kualitas bunyi. Hams mengalirkan napas, sedangkan jahr menahan alirannya. Syiddah menahan suara, rakhawah membiarkannya mengalir, dan tawassuth berada di antara keduanya.",
        "Isti'la mengangkat bagian belakang lidah dan memberi kesan tebal; istifal membuat lidah lebih rendah. Ithbaq dan infitah menggambarkan rapat atau terbukanya ruang lidah terhadap langit-langit. Sifat pasangan ini membantu membedakan bunyi tanpa memindahkan makhraj."
      ]},
      {heading:"Sifat khusus dan dampaknya", paragraphs:[
        "Beberapa huruf membawa sifat khusus, misalnya shafir pada sin-shad-zay, qalqalah pada qaf-tha-ba-jim-dal ketika sukun, lin pada wau atau ya sukun setelah fathah, dan tafasysyi pada syin. Ra memiliki takrir yang perlu dikendalikan agar getarannya tidak berlebihan.",
        "Saat berlatih, gunakan satu sifat sebagai fokus. Rekam atau dengarkan ulang kata pendek, lalu cek apakah napas, pantulan, atau ketebalan bunyi muncul tanpa menambah harakat."
      ]}
    ],
    summary:["Sifat huruf melengkapi makhraj dan membedakan kualitas bunyi.","Kenali pasangan hams-jahr, syiddah-rakhawah, isti'la-istifal, serta ithbaq-infitah.","Sifat khusus seperti shafir, qalqalah, lin, dan tafasysyi dipraktikkan sesuai hurufnya."],
    references:[{id:"makhraj",note:"Rujukan utama sifat tiap huruf dan ilustrasi titik artikulasi."},{id:"tajwid",note:"Bagian qalqalah dan tafkhim-tarqiq sebagai latihan penerapan sifat."}],
    objectives: [
      "Memahami sifat-sifat huruf yang berlawanan (Hams/Jahr, Syiddah/Tawassuth/Rakhawah, Isti'la/Istifal, Ithbaq/Infitah).",
      "Memahami sifat huruf tunggal (Shafir, Qalqalah, Lin, Tafasysyi, Istithalah, Takrir, Inhiraf).",
      "Menerapkan aliran nafas (Hams) dan pantulan (Qalqalah) tanpa menambah bunyi vokal.",
    ],
    sections: [
      {
        heading: "1. Sifat Berlawanan (Wajib Dimiliki Setiap Huruf)",
        table: [
          ["Hams (Nafas mengalir)", "10 huruf: فَحَثَّهُ شَخْصٌ سَكَتْ. Lawannya Jahr (nafas tertahan, 19 huruf)."],
          ["Syiddah (Suara tertahan)", "8 huruf: أَجِدْ قَطٍ بَكَتْ | Tawassuth (pertengahan): لِنْ عُمَرْ | Rakhawah (suara mengalir): sisa 16 huruf."],
          ["Isti'la (Pangkal lidah terangkat/tebal)", "7 huruf: خُصَّ ضَغْطٍ قِظْ. Lawannya Istifal (tipis, 22 huruf)."],
          ["Ithbaq (Lidah melengkung menempel langit-langit)", "4 huruf paling tebal: ص ض ط ظ. Lawannya Infitah."],
        ],
      },
      {
        heading: "2. Sifat Tidak Berlawanan (Sifat Khusus)",
        table: [
          ["Shafir (Desis tajam)", "ص، ز، س"],
          ["Qalqalah (Pantulan saat sukun)", "قُطْبُ جَدٍّ (ق ط ب ج د)"],
          ["Tafasysyi (Angin menyebar di mulut)", "ش (Syin)"],
          ["Istithalah (Suara memanjang dari tepi lidah)", "ض (Dhad)"],
          ["Lin (Lembut & mudah)", "وْ dan يْ sukun setelah huruf berharakat fathah (خَوْفٍ، بَيْتِ)."],
        ],
      },
    ],
    examples: [
      { arabic: "إِيَّاكَ نَعْبُدُ — وَأَقِيمُوا الصَّلَاةَ", ref: "Sifat Hams & Isti'la", note: "Jaga tipisnya ك/ت dan tebalnya ص saat dibaca." },
      { arabic: "وَلَا الضَّالِّينَ", ref: "QS. Al-Fatihah: 7", note: "Huruf ض memiliki sifat Istithalah & Rakhawah (tidak boleh dipantulkan seperti qalqalah!)." },
    ],
    oralPrompts: [
      "Sebutkan 7 huruf Isti'la dan contohkan perbedaan tebal-tipis antara ط dan ت!",
      "Bacakan contoh huruf Hams saat sukun (misal pada ك atau ت) agar aliran nafasnya terdengar lembut!",
      "Mengapa huruf ض tidak boleh dipantulkan seperti huruf Qalqalah?",
    ],
    quiz: [
      {
        q: "Huruf-huruf yang memiliki sifat Hams (aliran nafas) terhimpun dalam kalimat...",
        options: ["قُطْبُ جَدٍّ", "فَحَثَّهُ شَخْصٌ سَكَتْ", "خُصَّ ضَغْطٍ قِظْ", "لِنْ عُمَرْ"],
        answer: 1,
        explain: "10 huruf Hams dihimpun dalam 'فَحَثَّهُ شَخْصٌ سَكَتْ'.",
      },
      {
        q: "Sifat Tawassuth (suara mengalir sedang, antara syiddah dan rakhawah) dimiliki oleh 5 huruf...",
        options: ["لِنْ عُمَرْ (ل ن ع م ر)", "أَجِدْ قَطٍ بَكَتْ", "ص ض ط ظ", "ق ط ب ج د"],
        answer: 0,
        explain: "Huruf Tawassuth/Bainiyyah ada 5: ل، ن، ع، م، ر ('لِنْ عُمَرْ').",
      },
      {
        q: "Sifat khusus Tafasysyi (menyebarnya udara di rongga mulut) hanya dimiliki oleh huruf...",
        options: ["س", "ص", "ش", "ض"],
        answer: 2,
        explain: "Tafasysyi adalah sifat khas huruf Syin (ش).",
      },
      {
        q: "Huruf Isti'la (yang selalu dibaca tebal karena pangkal lidah terangkat) berjumlah...",
        options: ["4 huruf", "5 huruf", "7 huruf", "10 huruf"],
        answer: 2,
        explain: "Huruf Isti'la ada 7: خ ص ض غ ط ق ظ ('خُصَّ ضَغْطٍ قِظْ').",
      },
      {
        q: "Manakah huruf yang memiliki sifat Shafir (suara desis tajam)?",
        options: ["ث، ذ، ظ", "ص، ز، س", "ح، خ، هـ", "ب، م، و"],
        answer: 1,
        explain: "Shafir dimiliki oleh 3 huruf: ص، ز، س.",
      },
    ],
  },
  {
    id: "bab_4",
    number: 4,
    title: "Hukum Nun Sukun (نْ) & Tanwin (ً ٍ ٌ)",
    shortTitle: "Nun Sukun & Tanwin",
    durationMin: 25,
    expandedDiscussion: [
      {heading:"Tentukan hukum dari huruf sesudahnya", paragraphs:[
        "Nun sukun atau tanwin dibaca dengan melihat huruf berikutnya. Enam huruf tenggorokan menghasilkan izhar halqi. Empat huruf ya, nun, mim, wau menyebabkan idgham bighunnah; lam dan ra menyebabkan idgham bilaghunnah. Idgham umumnya terjadi saat nun sukun dan huruf pemicu berada pada dua kata.",
        "Ba menghasilkan iqlab: bunyi nun/tanwin diarahkan menjadi mim samar dengan ghunnah. Lima belas huruf lainnya masuk ikhfa haqiqi; bunyi nun disamarkan di antara izhar dan idgham. Jangan mengunci lidah pada makhraj nun saat ikhfa."
      ]},
      {heading:"Dengung dan pengecualian satu kata", paragraphs:[
        "Pada bacaan yang berdengung, tahan ghunnah dengan ukuran dua harakat yang wajar dan stabil. Ikhfa menyesuaikan ketebalan bunyi dengan huruf setelahnya; iqlab memakai penutupan bibir ringan karena perubahan ke bunyi mim.",
        "Empat kata yang dikenal sebagai izhar mutlaq—الدنيا, بنيان, قنوان, dan صنوان—dibaca jelas karena nun sukun bertemu wau atau ya dalam satu kata. Tandai kata-kata ini agar aturan idgham tidak diterapkan secara otomatis."
      ]}
    ],
    summary:["Baca nun sukun/tanwin berdasarkan huruf pemicu: izhar, idgham, iqlab, atau ikhfa.","Jaga ghunnah dua harakat pada hukum yang berdengung.","Kenali empat kata izhar mutlaq ketika wau atau ya berada dalam satu kata."],
    references:[{id:"tajwid",note:"Bagian 2.4 membahas izhar, idgham, iqlab, ikhfa, dan pengecualian izhar mutlaq."}],
    objectives: [
      "Menguasai 5 hukum Nun Sukun & Tanwin: Izhar Halqi, Idgham Bighunnah, Idgham Bilaghunnah, Iqlab, dan Ikhfa' Haqiqi.",
      "Memahami pengecualian Izhar Muthlaq (الدُّنْيَا، بُنْيَانٌ، قِنْوَانٌ، صِنْوَانٌ).",
      "Menerapkan kadar dengung 2 harakat penuh secara konsisten.",
    ],
    sections: [
      {
        heading: "Ringkasan 5 Hukum Nun Sukun & Tanwin",
        table: [
          ["Izhar Halqi (Jelas tanpa dengung)", "6 huruf tenggorokan: ء هـ ع ح غ خ. Contoh: مِنْ خَوْفٍ، عَلِيمٌ حَكِيمٌ."],
          ["Idgham Bighunnah (Lebur + dengung 2 harakat)", "4 huruf: ي ن م و (يَنْمُو). Syarat: di 2 kata terpisah. Contoh: مَنْ يَعْمَلْ."],
          ["Idgham Bilaghunnah (Lebur tanpa dengung)", "2 huruf: ل ر. Contoh: مِنْ رَبِّهِمْ، هُدًى لِلْمُتَّقِينَ."],
          ["Iqlab (Berubah jadi Mim samar + dengung)", "1 huruf: ب. Contoh: مِنْ بَعْدِ، سَمِيعٌ بَصِيرٌ."],
          ["Ikhfa' Haqiqi (Samar + dengung 2 harakat)", "15 huruf sisanya (ت ث ج د ذ ز س ش ص ض ط ظ ف ق ك). Dengung mengikuti tebal/tipis huruf setelahnya."],
        ],
      },
      {
        heading: "Catatan Penting: Izhar Muthlaq",
        body: "Apabila Nun Sukun bertemu و atau ي dalam SATU kata (hanya ada 4 kata di Al-Qur'an: الدُّنْيَا، بُنْيَانٌ، قِنْوَانٌ، صِنْوَانٌ), maka TIDAK diidghamkan melainkan dibaca jelas (Izhar Muthlaq).",
      },
    ],
    examples: [
      { arabic: "مَنْ يَعْمَلْ مِثْقَالَ ذَرَّةٍ خَيْرًا يَرَهُ", ref: "QS. Az-Zalzalah: 7", note: "Idgham Bighunnah (مَنْ يَعْمَلْ & خَيْرًا يَرَهُ) + Izhar Halqi (ذَرَّةٍ خَيْرًا)." },
      { arabic: "كَلَّا لَيُنْبَذَنَّ فِي الْحُطَمَةِ", ref: "QS. Al-Humazah: 4", note: "Iqlab pada لَيُنْبَذَنَّ — Nun sukun bertemu Ba'." },
    ],
    oralPrompts: [
      "Sebutkan 5 hukum Nun Sukun & Tanwin beserta jumlah huruf masing-masing!",
      "Bacakan contoh Ikhfa' Haqiqi yang dengungnya tebal (misal مِنْ قَبْلِ) dan yang tipis (misal مِنْ شَرِّ)!",
      "Mengapa kata الدُّنْيَا tidak dibaca Idgham Bighunnah padahal ada نْ bertemu ي?",
    ],
    quiz: [
      {
        q: "Lafaz 'عَلِيمٌ حَكِيمٌ' mengandung hukum bacaan...",
        options: ["Idgham Bighunnah", "Ikhfa' Haqiqi", "Izhar Halqi", "Iqlab"],
        answer: 2,
        explain: "Dhammatain bertemu huruf ح (tenggorokan) dibaca jelas tanpa dengung (Izhar Halqi).",
      },
      {
        q: "Pada kata 'مِنْ رَبِّهِمْ' hukum Nun Sukun yang berlaku adalah...",
        options: ["Idgham Bighunnah", "Idgham Bilaghunnah", "Ikhfa' Haqiqi", "Izhar Halqi"],
        answer: 1,
        explain: "Nun sukun bertemu ر dibaca lebur tanpa dengung (Idgham Bilaghunnah).",
      },
      {
        q: "Hukum bacaan pada kata 'الدُّنْيَا' disebut...",
        options: ["Idgham Bighunnah", "Izhar Muthlaq", "Ikhfa' Haqiqi", "Idgham Mimi"],
        answer: 1,
        explain: "Nun sukun bertemu Ya' dalam satu kata dibaca jelas (Izhar Muthlaq).",
      },
      {
        q: "Apabila Nun Sukun atau Tanwin bertemu huruf ب (Ba'), hukum bacaannya adalah...",
        options: ["Iqlab", "Ikhfa' Syafawi", "Idgham Bighunnah", "Izhar Syafawi"],
        answer: 0,
        explain: "Nun sukun/tanwin bertemu Ba' adalah Iqlab (suara Nun berubah menjadi Mim disertai dengung).",
      },
      {
        q: "Jumlah huruf Ikhfa' Haqiqi adalah...",
        options: ["6 huruf", "10 huruf", "15 huruf", "26 huruf"],
        answer: 2,
        explain: "Ikhfa' Haqiqi memiliki 15 huruf hijaiyah selain huruf Izhar, Idgham, dan Iqlab.",
      },
    ],
  },
  {
    id: "bab_5",
    number: 5,
    title: "Hukum Mim Sukun (مْ), Ghunnah & Idgham",
    shortTitle: "Mim Sukun & Ghunnah",
    durationMin: 20,
    expandedDiscussion: [
      {heading:"Tiga hukum mim sukun", paragraphs:[
        "Mim sukun bertemu ba dibaca ikhfa syafawi: bibir dirapatkan ringan sambil menjaga dengung. Jika mim sukun bertemu mim, keduanya melebur sebagai idgham mimi dengan ghunnah. Bila bertemu huruf lain, baca izhar syafawi dengan mim yang jelas.",
        "Ketika izhar syafawi bertemu wau atau fa, awasi posisi bibir agar mim tidak tersamar. Jangan menekan kedua bibir terlalu keras pada ikhfa; dengung terdengar, tetapi bunyi mim tetap terukur."
      ]},
      {heading:"Ghunnah dan pertemuan huruf", paragraphs:[
        "Nun dan mim bertasydid memerlukan ghunnah yang jelas. Dengung bersumber dari rongga hidung, sementara posisi lidah atau bibir tetap mengikuti hurufnya. Jaga ukuran dua harakat dan hindari menambah bunyi vokal setelah dengung.",
        "Idgham mutamatsilayn mempertemukan dua huruf yang sama; mutajanisayn mempertemukan huruf dengan makhraj sama tetapi sifat berbeda; mutaqaribayn mempertemukan dua huruf yang makhraj atau sifatnya berdekatan. Dengarkan apakah bunyi tetap jelas atau melebur sesuai kaidah dan contoh talaqqi."
      ]}
    ],
    summary:["Mim sukun memiliki ikhfa syafawi, idgham mimi, dan izhar syafawi.","Nun dan mim bertasydid dibaca dengan ghunnah yang terukur.","Idgham huruf dapat terjadi karena kesamaan atau kedekatan huruf; ikuti contoh bacaan guru."],
    references:[{id:"tajwid",note:"Bagian 2.2, 2.5, dan 2.6 membahas ghunnah, mim sukun, dan idgham."}],
    objectives: [
      "Menguasai 3 hukum Mim Sukun: Ikhfa' Syafawi, Idgham Mimi, dan Izhar Syafawi.",
      "Menerapkan Ghunnah Musyaddadah (نّ dan مّ) secara sempurna.",
      "Mengenali Idgham Mutamatsilain, Mutajanisain, dan Mutaqaribain.",
    ],
    sections: [
      {
        heading: "1. Tiga Hukum Mim Sukun (مْ)",
        table: [
          ["Ikhfa' Syafawi", "مْ bertemu ب. Dibaca samar di bibir disertai dengung 2 harakat. Contoh: تَرْمِيهِمْ بِحِجَارَةٍ."],
          ["Idgham Mimi (Mutamatsilain)", "مْ bertemu م. Dilebur menjadi satu Mim bertasydid dengan dengung 2 harakat. Contoh: لَهُمْ مَغْفِرَةٌ."],
          ["Izhar Syafawi", "مْ bertemu 26 huruf selain ب dan م. Dibaca jelas tanpa dengung (lebih diperjelas lagi saat bertemu و dan ف). Contoh: هُمْ فِيهَا."],
        ],
      },
      {
        heading: "2. Ghunnah Musyaddadah (نّ & مّ)",
        body: "Setiap huruf Nun bertasydid (نّ) dan Mim bertasydid (مّ) wajib dibaca berdengung sempurna (Akmalu ma takun) sekitar 2 harakat, baik saat washal maupun waqaf. Contoh: إِنَّ، ثُمَّ، عَمَّ.",
      },
    ],
    examples: [
      { arabic: "تَرْمِيهِمْ بِحِجَارَةٍ مِنْ سِجِّيلٍ", ref: "QS. Al-Fil: 4", note: "Ikhfa' Syafawi pada تَرْمِيهِمْ بِحِجَارَةٍ." },
      { arabic: "الَّذِي أَطْعَمَهُمْ مِنْ جُوعٍ", ref: "QS. Quraisy: 4", note: "Idgham Mimi pada أَطْعَمَهُمْ مِنْ." },
    ],
    oralPrompts: [
      "Apa perbedaan antara Ikhfa' Syafawi dan Izhar Syafawi? Berikan masing-masing 1 contoh bacaan!",
      "Mengapa Izhar Syafawi harus lebih hati-hati diperjelas saat مْ bertemu huruf و atau ف?",
      "Bacakan QS. An-Naba' ayat 1 ('عَمَّ يَتَسَاءَلُونَ') dengan menahan Ghunnah Musyaddadah yang pas!",
    ],
    quiz: [
      {
        q: "Lafaz 'أَطْعَمَهُمْ مِنْ جُوعٍ' pada pertemuan مْ dan م adalah hukum...",
        options: ["Ikhfa' Syafawi", "Idgham Mimi", "Izhar Syafawi", "Iqlab"],
        answer: 1,
        explain: "Mim sukun bertemu Mim disebut Idgham Mimi / Idgham Mitslain Shaghir.",
      },
      {
        q: "Pada lafaz 'وَهُمْ فِيهَا خَالِدُونَ', hukum Mim Sukun bertemu Fa' adalah...",
        options: ["Ikhfa' Syafawi", "Idgham Mimi", "Izhar Syafawi", "Ghunnah"],
        answer: 2,
        explain: "Mim sukun bertemu Fa' dibaca Izhar Syafawi (sangat jelas, jangan sampai tersamarkan).",
      },
      {
        q: "Huruf yang menyebabkan hukum Ikhfa' Syafawi apabila didahului Mim Sukun adalah...",
        options: ["م", "ب", "ف", "و"],
        answer: 1,
        explain: "Ikhfa' Syafawi terjadi hanya apabila Mim Sukun bertemu huruf Ba' (ب).",
      },
      {
        q: "Kadar dengung pada Mim bertasydid (ثُمَّ) dan Nun bertasydid (إِنَّ) adalah...",
        options: ["Tanpa dengung", "1 harakat", "2 harakat sempurna", "6 harakat"],
        answer: 2,
        explain: "Ghunnah Musyaddadah ditahan penuh sekitar 2 harakat.",
      },
      {
        q: "Pertemuan dua huruf yang sama makhraj dan sifatnya (misal قَدْ دَخَلُوا) disebut...",
        options: ["Idgham Mutamatsilain", "Idgham Mutajanisain", "Idgham Mutaqaribain", "Izhar Halqi"],
        answer: 0,
        explain: "Dua huruf identik (دْ bertemu د) disebut Mutamatsilain.",
      },
    ],
  },
  {
    id: "bab_6",
    number: 6,
    title: "Tafkhim, Tarqiq (Ra' & Lafzul Jalalah) & Qalqalah",
    shortTitle: "Tafkhim, Ra' & Qalqalah",
    durationMin: 20,
    expandedDiscussion: [
      {heading:"Tebal-tipis harus dibentuk tanpa mengubah huruf", paragraphs:[
        "Tafkhim memberi kesan tebal dengan ruang suara yang lebih penuh; tarqiq mempertahankan bunyi tipis. Huruf isti'la memiliki kecenderungan tebal, sementara huruf lain umumnya tipis kecuali ada aturan khusus. Jangan mendorong suara ke tenggorokan sampai makhraj berubah.",
        "Lam pada lafaz Allah dibaca tebal setelah fathah atau dhammah dan tipis setelah kasrah. Untuk ra, lihat harakatnya terlebih dahulu; bila ra sukun, periksa harakat sebelumnya dan kondisi waqaf. Pada kasus pertemuan aturan, cocokkan contoh mushaf dan talaqqi guru."
      ]},
      {heading:"Qalqalah bukan tambahan harakat", paragraphs:[
        "Qalqalah berlaku pada ق ط ب ج د ketika sukun. Sughra terjadi ketika huruf qalqalah bersukun di tengah bacaan; kubra muncul saat berhenti pada huruf qalqalah di akhir kata dan pantulannya terdengar lebih kuat.",
        "Buat pantulan singkat dari huruf itu sendiri, tanpa menambahkan bunyi a, i, atau u. Pada huruf yang bertasydid di akhir kata, jaga tekanan huruf dan pantulan tanpa memutus sifat tasydid."
      ]}
    ],
    summary:["Tafkhim dan tarqiq mengubah ketebalan suara, bukan titik makhraj.","Lam pada lafaz Allah dan ra mengikuti konteks harakat serta waqaf.","Qalqalah hanya pada ق ط ب ج د yang sukun dan tidak boleh berubah menjadi vokal tambahan."],
    references:[{id:"tajwid",note:"Bagian 1.2–1.3 menjelaskan qalqalah, huruf isti'la, lam jalalah, dan ra."},{id:"makhraj",note:"Gunakan ilustrasi tiap huruf untuk mempertahankan titik keluar ketika menebalkan atau menipiskan suara."}],
    objectives: [
      "Membedakan cara baca Lam pada lafaz 'الله' (Tafkhim vs Tarqiq).",
      "Menguasai kaidah pokok Tafkhim dan Tarqiq pada huruf Ra' (ر).",
      "Mempraktikkan Qalqalah Sughra dan Kubra secara jernih.",
    ],
    sections: [
      {
        heading: "1. Hukum Lam Lafzul Jalalah (الله)",
        table: [
          ["Tafkhim (Tebal)", "Didahului huruf berharakat Fathah atau Dhammah. Contoh: قُلْ هُوَ اللَّهُ، نَصْرُ اللَّهِ."],
          ["Tarqiq (Tipis)", "Didahului huruf berharakat Kasrah. Contoh: بِسْمِ اللَّهِ، دِينِ اللَّهِ."],
        ],
      },
      {
        heading: "2. Kaidah Pokok Huruf Ra' (ر)",
        table: [
          ["Ra' Tafkhim (Tebal)", "Ra' berharakat fathah/dhammah; Ra' sukun didahului fathah/dhammah; Ra' sukun karena kasrah aridhah (ارْجِعِي)."],
          ["Ra' Tarqiq (Tipis)", "Ra' berharakat kasrah; Ra' sukun didahului kasrah asli & bukan sebelum huruf isti'la; Ra' waqaf didahului Ya' sukun (خَيْرٌ، قَدِيرٌ)."],
        ],
      },
      {
        heading: "3. Qalqalah Sughra & Kubra",
        body: "Huruf Qalqalah: ق ط ب ج د. Jika sukun asli di tengah kata/kalimat disebut Qalqalah Sughra (pantulan ringan, contoh: يَدْخُلُونَ). Jika sukun karena berhenti (waqaf) di akhir ayat disebut Qalqalah Kubra (pantulan lebih kuat, contoh: قُلْ هُوَ اللَّهُ أَحَدٌ).",
      },
    ],
    examples: [
      { arabic: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", ref: "Tarqiq Lam & Tafkhim Ra'", note: "Lam 'Allah' tipis (didahului kasrah), sedangkan Ra' berfathah dibaca tebal." },
      { arabic: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ", ref: "QS. Al-Falaq: 1", note: "Qalqalah Kubra pada huruf ق saat waqaf di akhir ayat." },
    ],
    oralPrompts: [
      "Kapan Lam pada lafaz 'Allah' dibaca tebal dan kapan dibaca tipis? Berikan contoh bacaannya!",
      "Bacakan contoh Ra' Tafkhim dan Ra' Tarqiq (misal pada kata قَدِيرٌ saat waqaf)!",
      "Praktikkan perbedaan pantulan Qalqalah Sughra dan Qalqalah Kubra!",
    ],
    quiz: [
      {
        q: "Lam pada lafaz 'بِسْمِ اللَّهِ' dibaca Tarqiq (tipis) karena...",
        options: ["Didahului fathah", "Didahului kasrah", "Didahului dhammah", "Berada di akhir ayat"],
        answer: 1,
        explain: "Lafzul Jalalah yang didahului kasrah wajib dibaca tipis (Tarqiq).",
      },
      {
        q: "Jika berhenti (waqaf) pada kata 'قَدِيرٌ', huruf Ra' dibaca...",
        options: ["Tafkhim (tebal)", "Tarqiq (tipis)", "Qalqalah", "Ikhfa'"],
        answer: 1,
        explain: "Ra' yang disukunkan karena waqaf dan didahului Ya' sukun dibaca Tarqiq (tipis).",
      },
      {
        q: "Pada lafaz 'لَمْ يَلِدْ وَلَمْ يُولَدْ', huruf دْ pada 'يَلِدْ' (jika diteruskan) termasuk...",
        options: ["Qalqalah Kubra", "Qalqalah Sughra", "Izhar Halqi", "Mad Lin"],
        answer: 1,
        explain: "Huruf Qalqalah yang bersukun asli di tengah bacaan adalah Qalqalah Sughra.",
      },
      {
        q: "Manakah contoh Lam Lafzul Jalalah yang dibaca Tafkhim (tebal)?",
        options: ["فِي دِينِ اللَّهِ", "بِإِذْنِ اللَّهِ", "رَسُولُ اللَّهِ", "لِلَّهِ"],
        answer: 2,
        explain: "رَسُولُ اللَّهِ didahului dhammah sehingga Lam dibaca tebal (Tafkhim).",
      },
      {
        q: "Huruf-huruf Qalqalah terhimpun dalam rumusan...",
        options: ["يَرْمَلُونَ", "قُطْبُ جَدٍّ", "لِنْ عُمَرْ", "خُصَّ ضَغْطٍ قِظْ"],
        answer: 1,
        explain: "5 huruf Qalqalah adalah ق ط ب ج د ('قُطْبُ جَدٍّ').",
      },
    ],
  },
  {
    id: "bab_7",
    number: 7,
    title: "Hukum Mad (Mad Thabi'i & Mad Far'i)",
    shortTitle: "Hukum Mad",
    durationMin: 25,
    expandedDiscussion: [
      {heading:"Mengenali huruf dan sebab mad", paragraphs:[
        "Mad thabi'i muncul pada alif setelah fathah, wau sukun setelah dhammah, atau ya sukun setelah kasrah; ukuran dasarnya dua harakat. Mad far'i memiliki sebab tambahan, terutama hamzah atau sukun, sehingga panjang bacaan mengikuti jenisnya.",
        "Mad wajib muttashil memiliki hamzah dalam satu kata, sedangkan mad jaiz munfashil memiliki hamzah di kata berikutnya. Mad aridh lissukun muncul ketika akhir kata dimatikan karena waqaf. Mad lazim bertemu sukun asli atau tasydid dan dibaca enam harakat; mad iwadh terjadi saat berhenti pada tanwin fathah, kecuali ta marbuthah."
      ]},
      {heading:"Mengukur dengan konsisten", paragraphs:[
        "Hitungan harakat mengikuti kecepatan dasar bacaan dan jalur qiraat yang diajarkan. Sebagian jenis mad memiliki variasi panjang menurut jalur; guru menetapkan cara yang dipakai dalam kelas. Jangan mengubah panjang di tengah satu rangkaian tanpa alasan kaidah.",
        "Latih dengan pasangan contoh: satu kata untuk muttashil, dua kata untuk munfashil, lalu ulangi contoh yang sama ketika disambung dan ketika waqaf. Pada aridh lissukun, pilihan dua, empat, atau enam harakat harus konsisten dalam konteks bacaan yang dipilih."
      ]}
    ],
    summary:["Mad thabi'i berukuran dua harakat; mad far'i memiliki sebab hamzah atau sukun.","Bedakan muttashil satu kata, munfashil dua kata, aridh saat waqaf, dan lazim karena sukun asli/tasydid.","Panjang bacaan mengikuti jalur qiraat dan arahan guru secara konsisten."],
    references:[{id:"tajwid",note:"Bagian 3 merangkum mad thabi'i dan mad far'i, termasuk mad karena hamzah, sukun, dan waqaf."}],
    objectives: [
      "Menjaga panjang Mad Thabi'i tepat 2 harakat (1 alif).",
      "Membedakan Mad Wajib Muttashil, Mad Jaiz Munfashil, Mad Aridh Lissukun, Mad Iwadh, Mad Badal, dan Mad Lazim.",
      "Menyeragamkan panjang harakat dalam satu bacaan (tidak campur aduk).",
    ],
    sections: [
      {
        heading: "Klasifikasi Hukum Mad & Panjang Harakatnya",
        table: [
          ["Mad Thabi'i (Asli)", "2 harakat — ا setelah fathah, يْ setelah kasrah, وْ setelah dhammah. Contoh: قَالَ، قِيلَ، يَقُولُ."],
          ["Mad Wajib Muttashil", "4–5 harakat — Mad bertemu Hamzah (ء) dalam SATU kata. Contoh: جَاءَ، السَّمَاءُ."],
          ["Mad Jaiz Munfashil", "4–5 harakat (riwayat Hafsh jalur Syathibiyah) — Mad bertemu Hamzah di kata berikutnya. Contoh: إِنَّا أَعْطَيْنَاكَ."],
          ["Mad Aridh Lissukun", "2, 4, atau 6 harakat — Mad sebelum huruf terakhir yang disukunkan karena waqaf. Contoh: الْعَالَمِينَ."],
          ["Mad Iwadh & Mad Badal", "2 harakat — Iwadh: waqaf pada fathatain (عَلِيمًا → عَلِيمَا); Badal: Hamzah mendahului huruf mad (آمَنُوا)."],
          ["Mad Lazim (Kilmi / Harfi)", "6 harakat penuh — Mad bertemu sukun asli atau tasydid. Contoh: وَلَا الضَّالِّينَ، الٓمٓ."],
        ],
      },
    ],
    examples: [
      { arabic: "إِذَا جَاءَ نَصْرُ اللَّهِ وَالْفَتْحُ", ref: "QS. An-Nasr: 1", note: "Mad Wajib Muttashil pada جَاءَ (4–5 harakat)." },
      { arabic: "وَلَا الضَّالِّينَ", ref: "QS. Al-Fatihah: 7", note: "Mad Lazim Mutsaqqal Kilmi (6 harakat) + Mad Aridh Lissukun." },
    ],
    oralPrompts: [
      "Apa perbedaan Mad Wajib Muttashil dan Mad Jaiz Munfashil? Berikan contoh lafaznya!",
      "Bacakan ayat terakhir QS. Al-Fatihah dengan panjang Mad Lazim 6 harakat penuh pada الضَّالِّينَ!",
      "Bagaimana cara membaca waqaf Mad Iwadh pada kata حَكِيمًا (fathatain)?",
    ],
    quiz: [
      {
        q: "Panjang bacaan Mad Lazim Mutsaqqal Kilmi seperti pada kata 'الضَّالِّينَ' adalah...",
        options: ["2 harakat", "4 harakat", "5 harakat", "6 harakat"],
        answer: 3,
        explain: "Seluruh jenis Mad Lazim wajib dibaca panjang 6 harakat (3 alif).",
      },
      {
        q: "Lafaz 'إِنَّا أَعْطَيْنَاكَ' mengandung hukum mad...",
        options: ["Mad Wajib Muttashil", "Mad Jaiz Munfashil", "Mad Badal", "Mad Lazim"],
        answer: 1,
        explain: "Huruf mad pada akhir kata إِنَّا bertemu hamzah di awal kata berikutnya (أَعْطَيْنَاكَ) adalah Mad Jaiz Munfashil.",
      },
      {
        q: "Berhenti pada fathatain (misal: 'عَلِيمًا حَكِيمًا' → dibaca 'حَكِيمَا' 2 harakat) disebut...",
        options: ["Mad Badal", "Mad Iwadh", "Mad Lin", "Mad Shilah"],
        answer: 1,
        explain: "Mad Iwadh adalah penggantian tanwin fathah menjadi mad 2 harakat saat waqaf (selain ta' marbuthah).",
      },
      {
        q: "Mad Wajib Muttashil terjadi apabila huruf mad bertemu hamzah di dalam...",
        options: ["Satu kata", "Dua kata terpisah", "Akhir ayat saja", "Awal surah saja"],
        answer: 0,
        explain: "Muttashil artinya bersambung dalam satu kata (contoh: السَّمَاءِ، جَاءَ).",
      },
      {
        q: "Panjang bacaan Mad Thabi'i yang benar dan konsisten adalah...",
        options: ["1 harakat", "2 harakat", "4 harakat", "6 harakat"],
        answer: 1,
        explain: "Mad Thabi'i (mad asli) selalu dibaca tepat 2 harakat.",
      },
    ],
  },
  {
    id: "bab_8",
    number: 8,
    title: "Waqaf, Ibtida', Saktah & Bacaan Gharib",
    shortTitle: "Waqaf & Ibtida'",
    durationMin: 20,
    expandedDiscussion: [
      {heading:"Waqaf menjaga hubungan makna", paragraphs:[
        "Waqaf berarti menghentikan bacaan pada tempat tertentu; ibtida adalah memulai kembali. Selain melihat simbol pada mushaf, perhatikan hubungan kata dan kalimat. Waqaf tamm menyelesaikan makna, kafi cukup lengkap meski masih berkaitan, hasan dapat diterima tetapi hubungannya kuat, dan qabih sebaiknya dihindari karena memutus makna.",
        "Jika berhenti karena napas, jangan memulai dari kata yang membuat makna menggantung atau berubah. Ulangi dari bagian yang memberi susunan makna utuh. Tanda waqaf membantu, tetapi pemahaman rangkaian ayat tetap diperlukan."
      ]},
      {heading:"Membaca tanda dan bacaan khusus", paragraphs:[
        "Tanda seperti م, لا, ج, صلى, dan قلى memberi petunjuk kewajiban, larangan, atau pilihan berhenti dan menyambung. Bentuk tanda dapat berbeda antar cetakan mushaf, maka gunakan legenda pada mushaf yang sedang dibaca.",
        "Saktah adalah berhenti sejenak tanpa mengambil napas pada tempat yang diajarkan. Imalah, isymam, tashil, dan bacaan gharib lain memerlukan contoh talaqqi karena tidak cukup dipelajari dari tulisan saja."
      ]}
    ],
    summary:["Pilih waqaf yang menjaga makna dan ibtida yang membentuk kalimat utuh.","Kenali fungsi tanda waqaf pada edisi mushaf yang digunakan.","Saktah dan bacaan gharib dipelajari lewat contoh guru, bukan perkiraan sendiri."],
    references:[{id:"tajwid",note:"Bagian 4 membahas waqaf dan ibtida; bagian 5 memuat hamzah dan bacaan lanjutan."}],
    objectives: [
      "Mengenal 4 jenis Waqaf Ikhtiyari (Tamm, Kafi, Hasan, Qabih) dan cara Ibtida' yang tepat.",
      "Memahami seluruh tanda waqaf pada mushaf (م، لا، ج، صلى، قلى، ۛ ۛ).",
      "Mengenali bacaan Gharib utama (Saktah, Imalah, Isymam, Tashil).",
    ],
    sections: [
      {
        heading: "1. Tanda-Tanda Waqaf di Mushaf",
        table: [
          ["م (Waqaf Lazim)", "Harus berhenti agar makna tidak berubah atau keliru."],
          ["لا (Laa Waqfa)", "Dilarang berhenti di sini (kecuali darurat/kehabisan nafas, lalu ulangi dari kata sebelumnya)."],
          ["قلى (Al-Waqfu Aula)", "Lebih utama berhenti daripada meneruskan."],
          ["صلى (Al-Washlu Aula)", "Lebih utama diteruskan (washal) daripada berhenti."],
          ["ج (Waqaf Jaiz)", "Boleh berhenti dan boleh diteruskan secara seimbang."],
          ["ۛ  ۛ (Waqaf Mu'anaqah)", "Berhenti di SALAH SATU titik tiga saja, tidak boleh di keduanya (contoh: QS. Al-Baqarah: 2)."],
        ],
      },
      {
        heading: "2. Waqaf Ikhtiyari & Kaidah Ibtida'",
        body: "Waqaf Tamm & Kafi (makna sempurna → langsung lanjut ayat berikutnya). Waqaf Hasan (makna baik tapi lafaz masih terkait → boleh berhenti, namun saat memulai lagi/Ibtida' sebaiknya mengulang dari kata sebelumnya kecuali di akhir ayat). Waqaf Qabih (merusak makna → wajib dihindari!).",
      },
      {
        heading: "3. Sekilas Bacaan Gharib (Riwayat Hafsh 'an 'Ashim)",
        body: "Saktah (berhenti sejenak ~2 harakat tanpa mengambil nafas, misal di QS. Al-Kahf: 1–2 عِوَجَا ۜ قَيِّمًا dan QS. Al-Qiyamah: 27 مَنْ ۜ رَاقٍ), Imalah (QS. Hud: 41 مَجْر۪ىهَا dibaca 'majreeha'), Isymam (QS. Yusuf: 11 لَا تَأْمَنَّا), dan Tashil (QS. Fussilat: 44 ءَاَعْجَمِيٌّ).",
      },
    ],
    examples: [
      { arabic: "ذَٰلِكَ الْكِتَابُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِلْمُتَّقِينَ", ref: "QS. Al-Baqarah: 2", note: "Waqaf Mu'anaqah — berhenti di salah satu tanda titik tiga saja." },
      { arabic: "وَقِيلَ مَنْ ۜ رَاقٍ", ref: "QS. Al-Qiyamah: 27", note: "Saktah: jeda singkat tanpa bernafas antara مَنْ dan رَاقٍ (tidak diidghamkan)." },
    ],
    oralPrompts: [
      "Apa arti tanda waqaf م، قلى، صلى، dan ۛ ۛ di mushaf Al-Qur'an?",
      "Jika nafasmu tidak kuat dan terpaksa berhenti di tengah ayat (bukan tempat waqaf), bagaimana cara Ibtida' (memulai kembali) yang benar?",
      "Jelaskan apa yang dimaksud Saktah dan berikan 1 contohnya di Al-Qur'an!",
    ],
    quiz: [
      {
        q: "Tanda waqaf 'ۛ  ۛ' (Mu'anaqah) seperti pada QS. Al-Baqarah ayat 2 berarti...",
        options: ["Wajib berhenti di kedua tanda", "Dilarang berhenti di kedua tanda", "Berhenti di salah satu tanda saja", "Harus dibaca saktah"],
        answer: 2,
        explain: "Waqaf Mu'anaqah mewajibkan memilih berhenti di salah satu tanda titik tiga saja.",
      },
      {
        q: "Tanda waqaf 'م' (Mim kecil) di mushaf menunjukkan...",
        options: ["Waqaf Lazim (harus berhenti)", "Lebih utama washal", "Dilarang berhenti", "Boleh berhenti atau terus"],
        answer: 0,
        explain: "Waqaf Lazim (م) menandakan wajib berhenti agar makna ayat tidak bercampur/rusak.",
      },
      {
        q: "Berhenti sejenak sekitar 2 harakat TANPA mengambil nafas lalu melanjutkan bacaan disebut...",
        options: ["Qalqalah", "Imalah", "Saktah", "Iqlab"],
        answer: 2,
        explain: "Saktah adalah memutus suara sejenak tanpa bernafas, lalu langsung melanjutkan bacaan.",
      },
      {
        q: "Tanda waqaf 'قلى' pada mushaf artinya...",
        options: ["Lebih utama terus (washal)", "Lebih utama berhenti (waqaf)", "Dilarang berhenti", "Wajib mengulang ayat"],
        answer: 1,
        explain: "قلى adalah singkatan dari Al-Waqfu Aula (berhenti lebih utama).",
      },
      {
        q: "Apabila seseorang terpaksa berhenti di tengah ayat karena kehabisan nafas (Waqaf Idhthirari), maka cara Ibtida' yang tepat adalah...",
        options: [
          "Langsung menyambung kata berikutnya meski makna terpotong",
          "Mengulang dari 1–2 kata sebelumnya yang maknanya utuh & tepat",
          "Mengulang dari awal surah",
          "Melompat ke ayat berikutnya",
        ],
        answer: 1,
        explain: "Ibtida' yang baik setelah berhenti darurat adalah mengulang sedikit dari kata sebelumnya agar struktur dan makna kalimat tetap utuh.",
      },
    ],
  },
];

// Diagnostic Pretest (8 questions — 1 per chapter to map initial strengths & weaknesses!)
export const TAJWID_PRETEST = TAJWID_CHAPTERS.map((ch) => ({
  chapterId: ch.id,
  chapterTitle: ch.shortTitle,
  ...ch.quiz[0],
}));

// Comprehensive Final Exam (16 questions — 2 distinct questions per chapter across all 8 chapters!)
export const TAJWID_FINAL_EXAM = TAJWID_CHAPTERS.flatMap((ch) => [
  { chapterId: ch.id, chapterTitle: ch.shortTitle, ...ch.quiz[1] },
  { chapterId: ch.id, chapterTitle: ch.shortTitle, ...ch.quiz[2] },
]);

export function getTajwidChapterById(id) {
  return TAJWID_CHAPTERS.find((c) => c.id === id) || TAJWID_CHAPTERS[0];
}
