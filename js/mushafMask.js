// Indeks khusus untuk edisi lokal. Satuan sumber 1/10 pt, halaman 595 × 842 pt.
const MUSHAF_ID = "e3031417056508e0139feeae32c542d2";

export async function pageWords(doc, page) {
  if (doc.fingerprints?.[0] !== MUSHAF_ID || doc.numPages !== 569) return [];
  const { default: chunk } = await import(`./mushaf/pages-${Math.floor((page-1)/30)}.js`);
  const words = [];
  for (const [surah, ayah, first, ...coords] of chunk[(page-1)%30]) {
    for (let i=0; i<coords.length; i+=3) {
      const [left, right, baseline] = coords.slice(i,i+3);
      words.push({
        index: words.length, verse: `${surah}:${ayah}`, surah, ayah, number: first+i/3,
        x: left/59.5, w: (right-left)/59.5,
        // Sisakan ruang untuk tanda baca di atas dan di bawah garis dasar.
        y: (baseline-265)/84.2, h: 430/84.2
      });
    }
  }
  return words;
}

export function wordAt(words, {x,y}) {
  return words.find(w => x >= w.x && x <= w.x+w.w && y >= w.y && y <= w.y+w.h);
}

export function toggleGroup(words, hidden, word, byVerse, reveal = false) {
  const next = new Set(hidden);
  const group = byVerse ? words.filter(w => w.verse === word.verse) : [word];
  const open = reveal || group.every(w => next.has(w.index));
  for (const w of group) {
    if (open) next.delete(w.index);
    else next.add(w.index);
  }
  return [...next].sort((a,b) => a-b);
}

export function maskMarkup(words, hidden, opaque) {
  const selected = new Set(hidden);
  const segments = [];
  for (const w of words) {
    if (!selected.has(w.index)) continue;
    const last = segments.at(-1);
    if (last && last.y === w.y && last.verse === w.verse && last.index === w.index-1) {
      last.w += last.x-w.x;
      last.x = w.x;
      last.index = w.index;
    } else segments.push({...w});
  }
  return segments.map(w => `<div class="blur-region word-shade ${opaque ? "opaque" : "teacher-peek"}"
    style="left:${w.x}%;top:${w.y}%;width:${w.w}%;height:${w.h}%"></div>`).join("");
}

// Pin, coretan, dan tirai memakai satu sistem koordinat pada orientasi asli.
export function pagePoint(x, y, angle) {
  switch (angle) {
    case 90: return {x:y, y:100-x};
    case 180: return {x:100-x,y:100-y};
    case 270: return {x:100-y,y:x};
    default: return {x,y};
  }
}

/** Potongan lanjutan ayat yang sama di luar halaman aktif. */
export async function verseLinks(doc, page, words, rangeAt) {
  const links = new Map();
  const content = words.filter(w => w.ayah);
  if (!content.length) return links;
  for (const [step, edge] of [[-1,content[0]], [1,content.at(-1)]]) {
    for (let n = page+step; n>0 && n<=doc.numPages; n+=step) {
      const range = rangeAt(n);
      const sameVerse = step < 0
        ? range.lastSurah === edge.surah && range.lastAyah === edge.ayah
        : range.firstSurah === edge.surah && range.firstAyah === edge.ayah;
      if (!sameVerse) break;
      const ids = (await pageWords(doc,n)).filter(w => w.verse===edge.verse).map(w => w.index);
      if (!links.has(edge.verse)) links.set(edge.verse,[]);
      links.get(edge.verse).push({page:n, ids});
    }
  }
  return links;
}
