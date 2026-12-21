// Exact 100%-verified page calibration for Buku Iqro' Jilid 1–6 (iqro-1-6.pdf)
// and Materi UMMI Jilid 1–6 (materi-ummi-jilid-1..6.pdf, 40 printed pages per jilid on 2-up RTL spreads).

export const IQRO_JILIDS = [
  { jilid: 1, label: "Iqro' Jilid 1", coverPdfPage: 3, firstBookPage: 5, lastBookPage: 36, offset: 2 },
  { jilid: 2, label: "Iqro' Jilid 2", coverPdfPage: 39, firstBookPage: 3, lastBookPage: 32, offset: 38 },
  { jilid: 3, label: "Iqro' Jilid 3", coverPdfPage: 71, firstBookPage: 3, lastBookPage: 32, offset: 70 },
  { jilid: 4, label: "Iqro' Jilid 4", coverPdfPage: 103, firstBookPage: 3, lastBookPage: 32, offset: 102 },
  { jilid: 5, label: "Iqro' Jilid 5", coverPdfPage: 135, firstBookPage: 3, lastBookPage: 32, offset: 134 },
  { jilid: 6, label: "Iqro' Jilid 6", coverPdfPage: 167, firstBookPage: 3, lastBookPage: 32, offset: 166 },
];

export const UMMI_CALIBRATION = {
  book_ummi_1: { jilid: 1, startPdfPage: 8, totalBookPages: 40, nextBookId: "book_ummi_2" },
  book_ummi_2: { jilid: 2, startPdfPage: 7, totalBookPages: 40, nextBookId: "book_ummi_3" },
  book_ummi_3: { jilid: 3, startPdfPage: 7, totalBookPages: 40, nextBookId: "book_ummi_4" },
  book_ummi_4: { jilid: 4, startPdfPage: 7, totalBookPages: 40, nextBookId: "book_ummi_5" },
  book_ummi_5: { jilid: 5, startPdfPage: 7, totalBookPages: 40, nextBookId: "book_ummi_6" },
  book_ummi_6: { jilid: 6, startPdfPage: 6, totalBookPages: 40, nextBookId: "book_quran" },
};

export function isIqroBook(bookId) {
  return bookId === "book_iqro";
}

export function isUmmiBook(bookId) {
  return Boolean(UMMI_CALIBRATION[bookId]);
}

export function getIqroJilidInfo(jilidNum) {
  return IQRO_JILIDS.find((j) => j.jilid === Number(jilidNum)) || IQRO_JILIDS[0];
}

/**
 * Converts printed Book Page (and optional Iqro' Jilid) -> exact 1-based PDF page number.
 */
export function getCalibratedBookPdfPage(bookId, bookPage, jilid = 1) {
  if (isIqroBook(bookId)) {
    const info = getIqroJilidInfo(jilid);
    const bp = Math.min(Math.max(info.firstBookPage, Number(bookPage) || info.firstBookPage), info.lastBookPage);
    return bp + info.offset;
  }

  const ummi = UMMI_CALIBRATION[bookId];
  if (ummi) {
    const bp = Math.min(Math.max(1, Number(bookPage) || 1), ummi.totalBookPages);
    // UMMI spreads: Hal. 1 = startPdfPage (Left), Hal. 2-3 = startPdfPage+1, ..., Hal. 40 = startPdfPage+20 (Right)
    return ummi.startPdfPage + Math.floor(bp / 2);
  }

  return Math.max(1, Number(bookPage) || 1);
}

/**
 * Reverse lookup: converts a 1-based PDF page back to the printed Book Page / Iqro' Jilid.
 */
export function getBookLocationFromPdfPage(bookId, pdfPage) {
  const pg = Math.max(1, Number(pdfPage) || 1);

  if (isIqroBook(bookId)) {
    // Find which Jilid covers this PDF page
    let matched = IQRO_JILIDS[0];
    for (const j of IQRO_JILIDS) {
      if (pg >= j.coverPdfPage) matched = j;
    }
    const rawBookPage = pg - matched.offset;
    const isFrontMatter = rawBookPage < matched.firstBookPage;
    const isBackMatter = rawBookPage > matched.lastBookPage;
    const clampedBookPage = Math.min(
      Math.max(matched.firstBookPage, rawBookPage),
      matched.lastBookPage
    );
    return {
      isIqro: true,
      jilid: matched.jilid,
      bookPage: clampedBookPage,
      isFrontMatter,
      isBackMatter,
      display: isFrontMatter
        ? `${matched.label} (Sampul / Petunjuk • PDF p.${pg})`
        : isBackMatter
          ? `Sampul Belakang (PDF p.${pg})`
          : `${matched.label} — Hal. ${clampedBookPage}`,
    };
  }

  const ummi = UMMI_CALIBRATION[bookId];
  if (ummi) {
    const delta = pg - ummi.startPdfPage;
    if (delta < 0) {
      return {
        isUmmi: true,
        jilid: ummi.jilid,
        bookPage: 1,
        spreadPages: [],
        isFrontMatter: true,
        display: `Pengantar / Pokok Bahasan (PDF p.${pg})`,
      };
    }
    if (delta === 0) {
      return {
        isUmmi: true,
        jilid: ummi.jilid,
        bookPage: 1,
        spreadPages: [1],
        isFrontMatter: false,
        display: `Hal. 1 (Kiri • PDF p.${pg})`,
      };
    }
    const rightPg = delta * 2;
    const leftPg = rightPg + 1;
    if (rightPg > ummi.totalBookPages) {
      return {
        isUmmi: true,
        jilid: ummi.jilid,
        bookPage: ummi.totalBookPages,
        spreadPages: [],
        isBackMatter: true,
        display: `Penutup / Sampul Jilid Berikutnya (PDF p.${pg})`,
      };
    }
    if (leftPg > ummi.totalBookPages) {
      return {
        isUmmi: true,
        jilid: ummi.jilid,
        bookPage: ummi.totalBookPages,
        spreadPages: [ummi.totalBookPages],
        display: `Hal. ${ummi.totalBookPages} (Kanan • PDF p.${pg})`,
      };
    }
    return {
      isUmmi: true,
      jilid: ummi.jilid,
      bookPage: rightPg,
      spreadPages: [rightPg, leftPg],
      display: `Hal. ${rightPg}–${leftPg} (PDF p.${pg})`,
    };
  }

  return {
    bookPage: pg,
    display: `Hal. ${pg}`,
  };
}

export function getBookPageBounds(bookId, jilid = 1) {
  if (isIqroBook(bookId)) {
    const info = getIqroJilidInfo(jilid);
    return { min: info.firstBookPage, max: info.lastBookPage };
  }
  const ummi = UMMI_CALIBRATION[bookId];
  if (ummi) {
    return { min: 1, max: ummi.totalBookPages };
  }
  return { min: 1, max: 30 };
}

/**
 * Computes the exact next Book/Jilid/Page to continue from after passing at (bookId, endBookPage, endJilid).
 */
export function getNextBookPosition(bookId, endBookPage, endJilid = 1) {
  if (isIqroBook(bookId)) {
    const info = getIqroJilidInfo(endJilid);
    const cur = Math.min(Math.max(info.firstBookPage, Number(endBookPage) || info.firstBookPage), info.lastBookPage);
    if (cur < info.lastBookPage) {
      const nxtPg = cur + 1;
      return {
        bookId: "book_iqro",
        jilid: info.jilid,
        bookPage: nxtPg,
        pdfPage: getCalibratedBookPdfPage("book_iqro", nxtPg, info.jilid),
        label: `${info.label} — Hal. ${nxtPg}`,
      };
    }
    if (info.jilid < 6) {
      const nextJ = getIqroJilidInfo(info.jilid + 1);
      return {
        bookId: "book_iqro",
        jilid: nextJ.jilid,
        bookPage: nextJ.firstBookPage,
        pdfPage: getCalibratedBookPdfPage("book_iqro", nextJ.firstBookPage, nextJ.jilid),
        label: `Naik ke ${nextJ.label} — Hal. ${nextJ.firstBookPage}`,
      };
    }
    return {
      bookId: "book_quran",
      jilid: 1,
      bookPage: 1,
      pdfPage: 1,
      label: "Lulus Iqro' 6 → Lanjut Mushaf Al-Qur'an (Hal. 1)",
    };
  }

  const ummi = UMMI_CALIBRATION[bookId];
  if (ummi) {
    const cur = Math.min(Math.max(1, Number(endBookPage) || 1), ummi.totalBookPages);
    if (cur < ummi.totalBookPages) {
      const nxtPg = cur + 1;
      return {
        bookId,
        jilid: ummi.jilid,
        bookPage: nxtPg,
        pdfPage: getCalibratedBookPdfPage(bookId, nxtPg),
        label: `Materi UMMI Jilid ${ummi.jilid} — Hal. ${nxtPg}`,
      };
    }
    if (ummi.jilid < 6) {
      const nextId = ummi.nextBookId;
      return {
        bookId: nextId,
        jilid: ummi.jilid + 1,
        bookPage: 1,
        pdfPage: getCalibratedBookPdfPage(nextId, 1),
        label: `Naik ke Materi UMMI Jilid ${ummi.jilid + 1} — Hal. 1`,
      };
    }
    return {
      bookId: "book_quran",
      jilid: 1,
      bookPage: 1,
      pdfPage: 1,
      label: "Lulus UMMI Jilid 6 → Lanjut Mushaf Al-Qur'an (Hal. 1)",
    };
  }

  const nxt = (Number(endBookPage) || 1) + 1;
  return { bookId, jilid: 1, bookPage: nxt, pdfPage: nxt, label: `Hal. ${nxt}` };
}

export function formatCalibratedBookRange({ bookId, bookTitle, jilid = 1, startBookPage, endBookPage }) {
  const p1 = Number(startBookPage) || 1;
  const p2 = Math.max(p1, Number(endBookPage) || p1);
  if (isIqroBook(bookId)) {
    const info = getIqroJilidInfo(jilid);
    return p2 > p1 ? `Buku ${info.label} — Hal. ${p1}–${p2}` : `Buku ${info.label} — Hal. ${p1}`;
  }
  return p2 > p1 ? `${bookTitle} — Hal. ${p1}–${p2}` : `${bookTitle} — Hal. ${p1}`;
}

export function buildIqroJilidOptionsHtml(selectedJilid) {
  const sel = Number(selectedJilid) || 1;
  return IQRO_JILIDS.map(
    (j) =>
      `<option value="${j.jilid}" ${j.jilid === sel ? "selected" : ""}>${j.label} (Hal. ${j.firstBookPage}–${j.lastBookPage})</option>`
  ).join("");
}

export function buildCalibratedBookPageOptionsHtml(bookId, selectedBookPage, { jilid = 1, minBookPage = null } = {}) {
  const bounds = getBookPageBounds(bookId, jilid);
  const start = minBookPage !== null ? Math.max(bounds.min, Number(minBookPage)) : bounds.min;
  const max = bounds.max;
  const sel = Math.min(Math.max(start, Number(selectedBookPage) || start), max);

  let html = "";
  for (let bp = start; bp <= max; bp++) {
    const pdfPg = getCalibratedBookPdfPage(bookId, bp, jilid);
    let hint = `PDF ${pdfPg}`;
    if (isUmmiBook(bookId)) {
      const side = bp % 2 === 1 ? "Kiri" : "Kanan";
      hint = `PDF ${pdfPg} • ${side}`;
    }
    html += `<option value="${bp}" ${bp === sel ? "selected" : ""}>Hal. ${bp} (${hint})</option>`;
  }
  return html;
}
