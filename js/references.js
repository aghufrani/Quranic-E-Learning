export const LEARNING_REFERENCES = [
  {
    id: "quran",
    title: "Mushaf Al-Qur'an",
    credit: "The_Holy_Quran.pdf — sumber utama ayat dan bahan baca.",
    href: "./books/The_Holy_Quran.pdf",
    scope: "Sumber utama",
  },
  {
    id: "makhraj",
    title: "Makharijul Huruf dan Sifat-Sifatnya",
    credit: "Qothrunnadaa Learning Centre; kata pengantar Heri Suheri (2023). Ilustrasi merujuk Ayman Rusydi Suwaid, At-Tajwid Al-Mushawwar (2009).",
    href: "./books/Makhraj.pdf",
    scope: "Makhraj & sifat huruf",
  },
  {
    id: "tajwid-mushawwar",
    title: "At-Tajwid Al-Mushawwar",
    credit: "Ayman Rusydi Suwaid, Dar Al-Ghautsany (2009); disebut sebagai rujukan ilustrasi dalam buku Makharijul Huruf dan Sifat-Sifatnya.",
    href: "./books/Makhraj.pdf",
    scope: "Rujukan ilustrasi makhraj",
  },
  {
    id: "tajwid",
    title: "Catatan Tajwid Sederhana nan Praktis",
    credit: "Imam Fachruddin (2004). Mencantumkan acuan Drs. H. A. Nawawi Ali, Pedoman Membaca Al-Quran (Ilmu Tajwid), Mutiara Sumber Widya (2002), dan Holy Quran 6.2, Sakhr Software.",
    href: "./books/Tajwid.pdf",
    scope: "Hukum bacaan, mad, waqaf",
  },
  {
    id: "nawawi-ali",
    title: "Pedoman Membaca Al-Quran (Ilmu Tajwid)",
    credit: "Drs. H. A. Nawawi Ali, Mutiara Sumber Widya (2002); dicantumkan sebagai acuan dalam Catatan Tajwid Sederhana nan Praktis.",
    href: "./books/Tajwid.pdf",
    scope: "Rujukan dalam buku Tajwid",
  },
  {
    id: "sakhr-quran",
    title: "Holy Quran 6.2",
    credit: "Sakhr Software; sumber digital yang dicantumkan dalam Catatan Tajwid Sederhana nan Praktis.",
    href: "./books/Tajwid.pdf",
    scope: "Rujukan teks dalam buku Tajwid",
  },
  {
    id: "iqro",
    title: "Buku Iqro' Jilid 1–6",
    credit: "KH. As'ad Humam — panduan belajar membaca Al-Qur'an.",
    href: "./books/iqro-1-6.pdf",
    scope: "Buku ajar Tahsin",
  },
];

export const TAJWID_SOURCE_DETAILS = {
  makhraj: LEARNING_REFERENCES.find((source) => source.id === "makhraj"),
  tajwid: LEARNING_REFERENCES.find((source) => source.id === "tajwid"),
};
