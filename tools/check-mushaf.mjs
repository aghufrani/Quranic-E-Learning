// Jalankan dari direktori proyek dengan Node.js 22+: node tools/check-mushaf.mjs
import assert from "node:assert/strict";
import { pageWords, verseLinks, wordAt, toggleGroup, maskMarkup, pagePoint } from "../js/mushafMask.js";
import { QURAN_SURAHS, pageRange, getCalibratedQuranPdfPage } from "../js/quranData.js";

const source = {numPages:569, fingerprints:["e3031417056508e0139feeae32c542d2"]};
const counts = new Map();
let boxes = 0;
let splits = 0;
for (let page=1; page<=source.numPages; page++) {
  const words = await pageWords(source,page);
  const content = words.filter(w=>w.ayah);
  const links = await verseLinks(source,page,words,pageRange);
  const prev = page > 1 ? pageRange(page-1) : {};
  if (content[0].verse === `${prev.lastSurah}:${prev.lastAyah}`) {
    assert.ok(links.get(content[0].verse).some(part=>part.page===page-1 && part.ids.length));
    splits++;
  }
  for (const [verse, parts] of links) {
    for (const part of parts) {
      const nearby = await pageWords(source,part.page);
      assert.deepEqual(part.ids,nearby.filter(w=>w.verse===verse).map(w=>w.index));
    }
  }
  const {firstSurah,firstAyah,lastSurah,lastAyah} = pageRange(page);
  assert.equal(content[0].verse, `${firstSurah}:${firstAyah}`);
  assert.equal(content.at(-1).verse, `${lastSurah}:${lastAyah}`);
  for (const w of words) {
    boxes++;
    assert.ok(w.x>=0 && w.y>=0 && w.x+w.w<=100 && w.y+w.h<=100 && w.w>0 && w.h>0);
    const x=w.x+w.w/2, y=w.y+w.h/2;
    for (const [angle,u,v] of [[0,x,y],[90,100-y,x],[180,100-x,100-y],[270,y,100-x]]) {
      assert.equal(wordAt(words,pagePoint(u,v,angle)),w);
    }
    assert.deepEqual(toggleGroup(words,[],w,false),[w.index]);
    if (!w.ayah) continue;
    const previous = counts.get(w.verse)||0;
    if (!previous) {
      assert.equal(getCalibratedQuranPdfPage(w.surah,w.ayah),page);
    }
    assert.equal(w.number,previous+1);
    counts.set(w.verse,w.number);
  }
  const verse = toggleGroup(words,[],content[0],true);
  assert.deepEqual(verse,content.filter(w=>w.verse===content[0].verse).map(w=>w.index));
  assert.match(maskMarkup(words,verse,true),/opaque/);
  assert.deepEqual(toggleGroup(words,verse,content[0],true,true),[]);
}
for (const s of QURAN_SURAHS) {
  for(let ayah=1; ayah<=s.ayahCount; ayah++) assert.ok(counts.has(`${s.num}:${ayah}`));
}
assert.equal(counts.size,6236);
assert.deepEqual(await pageWords({...source,fingerprints:["lain"]},1),[]);
console.log(`Lulus: ${source.numPages} halaman, ${counts.size} ayat, ${boxes} kotak kata, ${splits} sambungan halaman, 4 orientasi.`);
