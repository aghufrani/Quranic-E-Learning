import { huruf } from "./huruf.js";
import { esc } from "./ui.js";

const topics = {
  1: [
    ["Huruf dan bentuk khusus", 7, 8, "Lam-alif adalah gabungan ل dan ا. Hamzah dapat berdiri sendiri atau ditulis pada penyangga. Perhatikan ة di akhir kata. Saat disambung ia berbunyi ta, saat berhenti ia berbunyi ha sukun. Bedakan pula ى (alif maqshurah) dari ي."],
    ["Harakat dan tanda baca", 9, 9, "Baca بَ بِ بُ dengan satu ketukan tiap bunyi. Tanwin menambahkan bunyi n saat disambung. Sukun meniadakan vokal, sedangkan tasydid menyatukan dua huruf yang sama, yang pertama sukun dan yang kedua berharakat."]
  ],
  4: [
    ["Nun sukun dan tanwin", 17, 17, "Temukan نْ atau tanwin, lalu lihat huruf sesudahnya saat bacaan bersambung. Bandingkan bunyi n yang jelas, disamarkan, dilebur, dan berubah menjadi mim."],
    ["Iqlab dan izhar halqi", 18, 19, "Di depan ب, ubah bunyi nun menjadi mim yang samar disertai dengung dua harakat, seperti مِنۢ بَعْدِ. Di depan ء ه ع ح غ خ, keluarkan nun dengan jelas tanpa menambah panjang dengung."],
    ["Idgham dan pengecualiannya", 20, 21, "Pada pertemuan dua kata, leburkan nun atau tanwin ke ي ن م و dengan dengung atau ke ل ر tanpa dengung. Dalam satu kata seperti دُنْيَا dan بُنْيَان, nun tetap jelas."],
    ["Ikhfa hakiki", 22, 23, "Di depan ت ث ج د ذ ز س ش ص ض ط ظ ف ق ك, siapkan mulut untuk huruf berikutnya sambil mendengung dua harakat. Coba أَنْتُمْ tanpa menekan ujung lidah ke makhraj nun."]
  ],
  5: [
    ["Ghunnah dan alif lam", 16, 17, "Tahan dengung نّ dan مّ selama dua harakat. Bandingkan الْقَمَرُ dengan الشَّمْسُ. Lam terdengar di depan huruf qamariyah dan melebur ke huruf syamsiyah yang bertasydid."],
    ["Tiga cara membaca mim sukun", 23, 24, "Pada لَكُمْ مَا, leburkan mim pertama ke mim kedua dengan dengung. Di depan ba, samarkan mim dengan dengung. Di depan huruf lain, perjelas mim, terutama sebelum fa atau wau."],
    ["Pertemuan dua huruf", 25, 28, "Bandingkan dua huruf yang sama (mutamatsilain), sama makhraj tetapi berbeda sifat (mutajanisain), dan berdekatan (mutaqaribain). Pada قَدْ تَبَيَّنَ dal melebur ke ta. Cocokkan setiap pasangan dengan contoh sebelum menerapkan idgham."]
  ],
  6: [
    ["Qalqalah", 10, 10, "Pantulkan bunyi ق ط ب ج د ketika sukun, termasuk sukun karena berhenti. Bandingkan dal di akhir أَحَدْ dengan dal saat disambung. Hindari menambah bunyi a, i, atau u setelah pantulan."],
    ["Isti‘la dan lafaz Allah", 11, 11, "Pangkal lidah terangkat ketika membaca خ ص ض غ ط ق ظ. Pada lafaz Allah, baca lam tebal sesudah fathah atau dammah dan tipis sesudah kasrah. Bandingkan قَالَ اللَّهُ dan بِسْمِ اللَّهِ."],
    ["Ra tebal dan tipis", 12, 14, "Ra berfathah atau berdammah dibaca tebal, ra berkasrah tipis. Untuk ra sukun, periksa harakat sebelumnya. Kasrah asli biasanya menipiskan ra. Perhatikan pengecualian ketika sesudah ra ada huruf isti‘la dalam kata yang sama, seperti مِرْصَادًا."]
  ],
  7: [
    ["Mad thabi‘i", 29, 31, "Alif sesudah fathah, wau sukun sesudah dammah, dan ya sukun sesudah kasrah memanjangkan suara dua harakat jika tidak ada sebab tambahan. Jaga ketukan yang sama saat membaca قَالَ، يَقُولُ، قِيلَ."],
    ["Mad karena hamzah", 32, 33, "Pada جَاءَ huruf mad dan hamzah berada dalam satu kata (muttashil). Pada إِنَّا أَعْطَيْنَاكَ keduanya terpisah (munfashil). Ikuti panjang bacaan yang diajarkan guru secara konsisten."],
    ["Mad ‘aridh dan lazim kilmi", 34, 35, "Saat berhenti pada الْعَالَمِينَ, nun menjadi sukun sehingga mad dapat dibaca dua, empat, atau enam harakat. Pada الضَّالِّينَ, sukun dalam tasydid bersifat tetap. Panjangkan alif enam harakat."],
    ["Mad pada pembuka surah", 36, 38, "Uraikan الم menjadi alif, lam, mim. Alif tidak dipanjangkan. Pada ejaan lam dan mim terdapat mad yang diikuti sukun asli. Baca masing-masing enam harakat dan perhatikan peleburan mim di batas kedua ejaan."]
  ],
  8: [
    ["Berhenti pada akhir kata", 15, 16, "Saat waqaf, matikan harakat terakhir. Fathatain umumnya berubah menjadi mad ‘iwadh dua harakat, sedangkan ta marbutah menjadi ha sukun."],
    ["Memilih tempat berhenti dan memulai", 39, 42, "Jaga hubungan makna antarkata. Tanda م menunjukkan waqaf lazim, ج membolehkan kedua pilihan, dan لا mengingatkan agar bacaan diteruskan. Jika kehabisan napas, mulai kembali dari bagian yang memulihkan makna."],
    ["Saktah dan bacaan gharib", 43, 46, "Pada saktah hentikan suara sebentar tanpa mengambil napas. Dengarkan contoh guru untuk imalah pada Hud 41, isymam pada Yusuf 11 naql pada Al-Hujurat 11, dan tashil pada Fussilat 44. Amati perubahan suara serta gerak bibir."],
    ["Hamzah qatha‘ dan washal", 47, 50, "Hamzah qatha‘ tetap dibaca saat memulai maupun menyambung. Hamzah washal hanya dibunyikan saat memulai. Pada ال mulailah dengan fathah. Pada kata kerja periksa dammah huruf ketiga, apakah asli atau sementara."],
    ["Tanwin bertemu hamzah washal", 51, 52, "Ketika menyambung, hamzah washal gugur. Untuk menghindari dua sukun berurutan, bunyikan nun tanwin dengan kasrah. Perhatikan perpindahan bunyi pada contoh di bawah."]
  ]
};

function picture(book, page, title) {
  return `<img loading="lazy" decoding="async" src="./books/modul/${book}${page}.webp"
    alt="${esc(title)} · ${book === "M" ? "Makhraj" : "Tajwid"}, halaman sumber ${page}">`;
}

export function material(number) {
  const letters = number === 2 || number === 3;
  const rows = letters ? Object.entries(huruf).map(([key, [name, place, traits]], i) => {
    const n = Number(key);
    const title = "ءبتثجحخدذرزسشصضطظعغفقكلمنهواي"[i] + " · " + name;
    const parts = [esc(place), "Sifat huruf · " + traits.map(esc).join(", ")];
    if (number === 3) parts.reverse();
    const extra = {15:[16,17],22:[23],31:[32,33],38:[39]};
    return [title, parts.join("<br>"), [n,...(extra[n] || [])]];
  }) : topics[number].map(([title,start,end,body]) =>
    [title, esc(body), Array.from({length:end-start+1}, (_,i) => start+i)]);
  return `<section class="tj-material card"><div class="card-body">
    <h3>${letters ? (number === 2 ? "Letak makhraj" : "Sifat setiap huruf") : "Materi utama"}</h3>
    <p>${letters ? "Pilih huruf dan cocokkan posisi alat ucap dengan ilustrasi. Sumber Qothrunnadaa Learning Centre, ilustrasi Ayman Rusydi Suwaid. Untuk penggunaan nonkomersial." : "Diadaptasi dari Catatan Tajwid Sederhana nan Praktis karya Imam Fachruddin."}</p>
    ${rows.map(([title,body,pages],i) => `<details ${i ? "" : "open"}>
      <summary>${esc(title)}</summary><p>${body}</p>
      ${pages.map(n => picture(letters ? "M" : "T", n, title)).join("")}
    </details>`).join("")}</div></section>`;
}
