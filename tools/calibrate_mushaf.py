"""Bangun ulang indeks mushaf lokal dengan Python 3 dan PyMuPDF."""
import hashlib
import json
import re
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "books/The_Holy_Quran.pdf"
TARGET = ROOT / "js/mushaf"


def rows(page):
    # Dokumen ini memakai font Type 1 khusus. Huruf dan harakat terpisah.
    result = []
    for span in page.get_texttrace():
        if not span["font"].startswith("MSTT31c29b"):
            continue
        for code, glyph, (x, y), rect in span["chars"]:
            if not (90 < y < 780 and 75 <= x <= 520):
                continue
            if not result or abs(y - result[-1][0]) > 9:
                result.append((y, []))
            result[-1][1].append((code, glyph, x, rect[2], span["font"].endswith("01")))
    return result


def groups(chars):
    # Aliran PDF dari kiri ke kanan. Balik urutan kelompok, bukan digit nomor ayat.
    out = []
    text = []
    digits = ""
    for c in chars:
        code, glyph, _, _, alt = c
        digit = alt and 35 <= code <= 44
        marker = code == 48 and glyph == 11
        if digit or marker or code == 3:
            if text:
                out.append(text)
                text = []
            if digit:
                digits += str(code - 35)
            if marker:
                out.append(int(digits))
                digits = ""
        else:
            text.append(c)
    assert not digits
    if text:
        out.append(text)
    return reversed(out)


def generate():
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == "5116a186d81860f3daf4d0e5fc46bc6acf07ec1f9393c2a67c505855a51cac50"
    counts = [int(n) for n in re.findall(r"ayahCount: (\d+)", (ROOT / "js/quranData.js").read_text("utf8"))]
    expected = [(s, a) for s, count in enumerate(counts, 1) for a in range(1, count + 1)]
    starts = [[] for _ in counts]
    pages = []
    index = word = total = basmalas = 0
    for page in pymupdf.open(SOURCE):
        n = page.number + 1
        parts = []
        for y, chars in rows(page):
            # Basmalah di luar nomor ayat diberi indeks 0, kecuali Al-Fatihah.
            basmala = 26 < len(chars) < 42 and [c[0] for c in chars[:3]] == [214, 945, 186]
            if basmala:
                basmalas += 1
            boxes = []
            for group in groups(chars):
                if isinstance(group, int):
                    assert group == expected[index][1], (n, index, group)
                    index += 1
                    word = 0
                    continue
                if len(group) == 1 and group[0][0] in (52, 50):  # ornamen rubu dan sajdah
                    continue
                s, a = expected[index]
                if basmala:
                    a = 0
                if not word and a:
                    assert len(starts[s-1]) == a-1
                    starts[s-1].append(n)
                word += 1
                ink = [c for c in group if c[3] > c[2]]
                boxes.append((s, a, word, min(c[2] for c in ink), max(c[3] for c in ink)))
            if basmala:
                word = 0
            for i, (s, a, w, left, right) in enumerate(boxes):
                # Hindari menutup kata tetangga saat jarak antarkata rapat.
                x0 = max(left-2.2, (boxes[i+1][4]+left)/2 if i+1 < len(boxes) else 0)
                x1 = min(right+2.2, (boxes[i-1][3]+right)/2 if i else 595)
                assert 0 < x0 < x1 < 595
                if not parts or parts[-1][:2] != [s, a]:
                    parts.append([s, a, w])
                parts[-1].extend([round(x0*10), round(x1*10), round(y*10)])
                total += 1
        assert parts
        pages.append(parts)
    assert len(pages) == 569 and index == 6236 and basmalas == 112
    assert list(map(len, starts)) == counts
    TARGET.mkdir(exist_ok=True)
    def write(name, values):
        data = ",\n".join(json.dumps(row, separators=(",", ":")) for row in values)
        (TARGET / name).write_text("export default [\n" + data + "\n];\n", encoding="utf8")
    write("starts.js", starts)
    write("ranges.js", [[*next(g[:2] for g in page if g[1]), *next(g[:2] for g in reversed(page) if g[1])] for page in pages])
    for i in range(0, len(pages), 30):
        write(f"pages-{i//30}.js", pages[i:i+30])
    print(len(pages), "halaman,", index, "ayat,", total, "kotak kata termasuk basmalah")


if __name__ == "__main__":
    generate()
