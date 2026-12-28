import { material } from "../material.js";
import { TAJWID_CHAPTERS as chapters, TAJWID_PRETEST, TAJWID_FINAL_EXAM, getTajwidChapterById as chapter } from "../tajwidCurriculum.js";
import { computeStudentPerformanceSummary as summary, getStudentTajwidProgress, TAJWID_KKM, updateStateQuiet, formatDateId } from "../store.js";
import { saveTajwidProgressToDrive } from "../api.js";
import { esc, showToast } from "../ui.js";
import { TAJWID_SOURCE_DETAILS } from "../references.js";

const list = lines => `<ul>${lines.map(line => `<li>${esc(line)}</li>`).join("")}</ul>`;
const score = value => value ?? "—";
const card = (title, body) => `<section class="card"><div class="card-body"><h3>${esc(title)}</h3>${body}</div></section>`;
const examples = ch => ch.examples.map(ex => `<figure><div lang="ar" dir="rtl">${esc(ex.arabic)}</div>
  <figcaption><strong>${esc(ex.ref)}</strong> · ${esc(ex.note)}</figcaption></figure>`).join("");
const ratings = {paham: "Paham", sebagian: "Sebagian", ulang: "Perlu latihan"};
const metrics = t => `<div class="tj-metrics">
  <span>Tes awal <b>${score(t.pretestScore)}</b></span><span>Bab dibaca <b>${t.completedCount}/${t.totalChapters}</b></span>
  <span>Ulangan tuntas <b>${t.passedQuizCount}/${t.totalChapters}</b></span><span>Ujian akhir <b>${score(t.finalExamScore)}</b></span></div>`;

export function syncTajwid(id) {
  saveTajwidProgressToDrive(id, getStudentTajwidProgress(id)).then(result => {
    if (!result?.ok) showToast("Sinkronisasi Tajwid ke Drive gagal. Periksa koneksi dan konfigurasi.");
  });
}

function changeProgress(id, change) {
  const progress = getStudentTajwidProgress(id);
  change(progress);
  updateStateQuiet(s => {
    s.tajwidProgress ??= {};
    s.tajwidProgress[id] = progress;
  });
  syncTajwid(id);
}

function grade(questions, answers, diagnostic) {
  let correct = 0;
  const counts = {};
  questions.forEach((q, i) => {
    const ok = answers[i] === q.answer;
    if (ok) correct++;
    if (!q.chapterId) return;
    const item = counts[q.chapterId] ??= {right: 0, total: 0};
    item.total++;
    if (ok) item.right++;
  });
  const byChapter = Object.fromEntries(Object.entries(counts).map(([id, c]) =>
    [id, diagnostic ? !!c.right : Math.round(100 * c.right / c.total)]));
  return {correct, total: questions.length, score: Math.round(correct * 100 / questions.length), byChapter};
}

export function renderModule(root, student) {
  const id = student.id;
  function show(html) {
    root.innerHTML = `<div class="tj">${html}</div>`;
    root.dataset.moduleStudent = id;
    root.scrollIntoView({block: "start"});
    root.querySelector("[data-home]")?.addEventListener("click", home);
  }
  const back = '<button class="btn btn-secondary" data-home>← Daftar bab</button>';
  function home() {
    const {tajwid: t, recommendedChapterId} = summary(id);
    show(`<div class="tj-intro"><h2>Belajar Tajwid</h2>
      <p>Pelajari materi sesuai ritmemu. Nilai ketuntasan minimal ${TAJWID_KKM}.</p>${metrics(t)}
      <div class="tj-actions">
      <button class="btn btn-primary" data-test>${t.pretest ? "Latihan tes awal" : "Tes awal"} · 8 soal</button>
      <button class="btn btn-secondary" data-final>${t.finalExam ? "Ulangi ujian akhir" : "Ujian akhir"} · 16 soal</button></div></div>
      <div class="tj-grid">${t.chapterRows.map(({chapter: c, status, statusClass, quiz, pretestOk}) =>
        `<button class="tj-chapter" data-ch="${c.id}">
          <span class="row-between"><strong>Bab ${c.number} · ${c.durationMin} menit</strong><span class="badge ${statusClass}">${status}</span></span>
          <b>${esc(c.title)}</b><span>${quiz ? `Ulangan ${quiz.score}/100 · ${quiz.attempts} kali` : pretestOk === false ? "Pelajari kembali dari tes awal" : "Buka materi →"}
          ${t.passedQuizCount < chapters.length && c.id === recommendedChapterId ? " · Disarankan" : ""}</span></button>`).join("")}</div>`);
    root.querySelectorAll("[data-ch]").forEach(btn => btn.onclick = () => lesson(chapter(btn.dataset.ch)));
    const test = root.querySelector("[data-test]");
    test.onclick = () => exam(t.pretest ? "Latihan tes awal" : "Tes awal", TAJWID_PRETEST);
    root.querySelector("[data-final]").onclick = () => exam("Ujian akhir", TAJWID_FINAL_EXAM);
  }
  function lesson(c) {
    const read = getStudentTajwidProgress(id).completedChapters.includes(c.id);
    const discussion = (c.expandedDiscussion || []).map(section => card(section.heading,
      `<div class="tj-discussion">${section.paragraphs.map(paragraph => `<p>${esc(paragraph)}</p>`).join("")}</div>`)).join("");
    const referenceCards = (c.references || []).map(reference => {
      const source = TAJWID_SOURCE_DETAILS[reference.id];
      if (!source) return "";
      return `<div class="tj-reference"><strong>${esc(source.title)}</strong>
        <span>${esc(source.credit)}</span><span>${esc(reference.note)}</span></div>`;
    }).join("");
    show(`${back}<div class="tj-intro">Bab ${c.number} · ${c.durationMin} menit<h2>${esc(c.title)}</h2>${list(c.objectives)}</div>
      ${material(c.number)}
      <details class="tj-review"><summary>Ringkasan Bab ${c.number}</summary>
      ${c.sections.map(s => card(s.heading, `${s.body ? `<p>${esc(s.body)}</p>` : ""}
        ${s.table ? `<div class="tj-scroll"><table><tbody>${s.table.map(row =>
          `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}`)).join("")}
      ${discussion}
      ${card("Contoh bacaan", examples(c))}
      ${list(c.summary || [])}</details>
      ${card("Latihan bersama guru", list(c.oralPrompts))}
      ${referenceCards ? `<section class="tj-summary"><h3>Sumber bacaan bab ini</h3><div class="tj-reference-list">${referenceCards}</div></section>` : ""}
      <div class="tj-actions"><button class="btn btn-secondary" data-read ${read ? "disabled" : ""}>${read ? "✓ Sudah dibaca" : "Tandai sudah dibaca"}</button>
      <button class="btn btn-primary" data-quiz>Ulangan bab · ${c.quiz.length} soal</button></div>`);
    root.querySelector("[data-read]").onclick = e => {
      changeProgress(id, p => { if (!p.completedChapters.includes(c.id)) p.completedChapters.push(c.id); });
      e.target.disabled = true;
      e.target.textContent = "✓ Sudah dibaca";
    };
    root.querySelector("[data-quiz]").onclick = () => exam(`Ulangan Bab ${c.number}`, c.quiz, c);
  }
  function exam(title, questions, c) {
    const diagnostic = questions === TAJWID_PRETEST;
    const practice = diagnostic && !!getStudentTajwidProgress(id).pretest;
    show(`${back}<h2>${title}</h2><form class="tj">
      <p>Jawab semua soal. ${practice ? "Latihan ini tidak mengubah nilai tes awal." : diagnostic ? "Tes awal hanya diambil sekali." : "Nilai terbaru akan digunakan dalam laporan."}</p>
      ${questions.map((q,i) => card(`${i+1}. ${q.q}`, q.options.map((o,j) =>
        `<label class="tj-option"><input type="radio" required name="q${i}" value="${j}"> ${esc(o)}</label>`).join(""))).join("")}
      <button class="btn btn-primary">Kirim jawaban</button></form>`);
    root.querySelector("form").onsubmit = e => {
      e.preventDefault();
      const data = new FormData(e.target);
      const answers = questions.map((q,i) => Number(data.get("q"+i)));
      const result = grade(questions, answers, diagnostic);
      const now = new Date().toISOString();
      if (!practice) changeProgress(id, p => {
        if (c) p.chapterQuizzes[c.id] = {...result, lastAt: now, attempts: (p.chapterQuizzes[c.id]?.attempts || 0)+1};
        else if (diagnostic) p.pretest ??= {...result, takenAt: now};
        else p.finalExam = {...result, attempts: (p.finalExam?.attempts || 0)+1, takenAt: now};
      });
      show(`${back}<div class="tj-intro"><h2>${title} · ${result.score}/100</h2>
        ${result.correct} dari ${result.total} benar · ${practice ? "Latihan selesai · nilai awal tetap" : diagnostic ? "Hasil pemetaan awal" : result.score >= TAJWID_KKM ? "Tuntas" : "Perlu latihan"}</div>
        ${questions.map((q,i) => card(`${i+1}. ${q.q}`, `<strong>${q.answer === answers[i] ? "✓ Benar" : "Belum tepat"}</strong>
          · Jawabanmu: ${esc(q.options[answers[i]])}<p>Jawaban benar: ${esc(q.options[q.answer])}</p>${esc(q.explain)}`)).join("")}
        <button class="btn btn-primary" data-next>${c ? "Pelajari kembali" : "Kembali ke modul"}</button>`);
      root.querySelector("[data-next]").onclick = () => c ? lesson(c) : home();
    };
  }
  home();
}

export function renderPerformance(root, students) {
  if (!students.length) {
    root.innerHTML = card("Laporan perkembangan", "Belum ada siswa yang terhubung.");
    return;
  }
  root.innerHTML = `<div class="tj"><div class="tj-actions no-print">
    <label>Siswa <select class="select">${students.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label>
    <button class="btn btn-primary">Cetak / Simpan PDF</button></div><article class="tj"></article></div>`;
  root.querySelector("button").onclick = () => window.print();
  const select = root.querySelector("select");
  function report() {
    const r = summary(select.value);
    const {student, tajwid: t, oral, discipline: d} = r;
    root.querySelector("article").innerHTML = `<div class="tj-intro"><h2>${esc(student.name)} · Laporan perkembangan</h2>
      ${esc(student.className || "")} · Guru ${esc(r.teacher?.name || "—")} · ${formatDateId(r.generatedAt)}
      ${metrics(t)}<strong>Rata-rata ulangan ${score(t.avgQuizScore)} · KKM ${TAJWID_KKM}</strong></div>
      ${t.avgQuizScore != null && oral.totalItems && d.totalSessions ? card("Ringkasan penilaian", `
        <strong>${r.compositeScore}/100 · ${esc(r.predicate.label)}</strong>
        <p>Bobot nilai: Tahsin 30%, Tahfidz 25%, Tajwid 25%, praktik lisan 10% dan ketepatan waktu 10%.</p>`) : ""}
      ${card("Tahsin, Tahfidz dan kehadiran", `<p>Tahsin · ${esc(r.tahsin.label)} · ${esc(r.tahsin.lastGrade)}<br>Target: ${esc(r.tahsin.nextTarget)}</p>
        <p>Tahfidz · ${esc(r.tahfidz.surah)} · ${esc(r.tahfidz.lastGrade)}<br>Target: ${esc(r.tahfidz.nextTarget)}</p>
        ${d.totalSessions} sesi · ${d.onTime} tepat waktu · ${d.late} terlambat · ${d.totalPins} pin bacaan`)}
      ${card("Perkembangan Tajwid", `<div class="tj-scroll"><table><thead><tr><th>Bab</th><th>Tes awal</th><th>Ulangan</th><th>Ujian (%)</th><th>Lisan (paham)</th><th>Status</th></tr></thead>
        <tbody>${t.chapterRows.map(row => `<tr><td>${row.chapter.number}. ${esc(row.chapter.shortTitle)}</td>
        <td>${row.pretestOk == null ? "—" : row.pretestOk ? "Benar" : "Salah"}</td><td>${score(row.quiz?.score)}</td>
        <td>${score(row.finalChPct)}</td><td>${row.oralTotal ? row.oralPaham+"/"+row.oralTotal : "—"}</td><td>${row.status}</td></tr>`).join("")}</tbody></table></div>`)}
      ${card("Praktik lisan", oral.recentChecks.length ? oral.recentChecks.map(check =>
        `<details open><summary>${formatDateId(check.createdAt || check.date)} · ${esc(chapter(check.chapterId).shortTitle)} · ${esc(check.teacherName)}</summary>
        ${list(check.items.map(i => i.prompt+" — "+ratings[i.rating]))}<p>${esc(check.note)}</p></details>`).join("") : "Belum ada penilaian lisan.")}
      ${r.strengths.length ? card("Pencapaian", list(r.strengths)) : ""}
      ${card("Fokus latihan", list(r.focusAreas))}${card("Langkah berikutnya", list(r.recommendations))}`;
  }
  select.onchange = report;
  report();
}

export function renderOral(root, session, navigate) {
  const r = summary(session.studentId);
  const draft = session.tajwidOral;
  const ch = chapter(draft?.chapterId || r.recommendedChapterId);
  const prompts = list(ch.oralPrompts);
  const discussion = (ch.expandedDiscussion || []).map(section => card(section.heading,
    `<div class="tj-discussion">${section.paragraphs.map(paragraph => `<p>${esc(paragraph)}</p>`).join("")}</div>`)).join("");
  const referenceCards = (ch.references || []).map(reference => {
    const source = TAJWID_SOURCE_DETAILS[reference.id];
    if (!source) return "";
    const title = `<strong>${esc(source.title)}</strong>`;
    return `<div class="tj-reference">${title}<span>${esc(source.credit)}</span><span>${esc(reference.note)}</span></div>`;
  }).join("");
  const references = referenceCards
    ? `<section class="tj-summary"><h3>Sumber bacaan bab ini</h3><div class="tj-reference-list">${referenceCards}</div></section>`
    : "";
  const chapterSummary = `<section class="tj-summary"><h3>Ringkasan Bab ${ch.number}</h3>${list(ch.summary || [])}</section>`;
  if (!navigate) {
    root.innerHTML = `<div class="tj">
      <div class="tj-intro"><span class="badge badge-gold">Tahap 6: Materi Tajwid</span><h2>${esc(ch.title)}</h2>
        <p>Ikuti uraian guru, baca contoh, lalu berlatih menjelaskan kaidah dengan bahasamu sendiri.</p></div>
      ${material(ch.number)}
    <details class="tj-review"><summary>Ringkasan bab</summary>
    ${discussion}
      ${card("Contoh bacaan", examples(ch))}</details>
      ${card("Latihan bersama guru", prompts)}
      ${references}
      ${chapterSummary}
    </div>`;
    return;
  }
  root.innerHTML = `<div class="tj"><div class="tj-intro"><h2>Pembahasan Tajwid · ${esc(r.student.name)}</h2>
    ${metrics(r.tajwid)}<p>Pelajari uraian bab, bahas perkembangan siswa, lalu minta siswa memberi contoh secara lisan.</p>
    <label>Materi diskusi<select class="select" data-topic>
      ${r.tajwid.chapterRows.map(row => `<option value="${row.chapter.id}" ${row.chapter.id === ch.id ? "selected" : ""}>
      ${row.chapter.number}. ${esc(row.chapter.shortTitle)} · ${row.status} · Nilai ${score(row.quiz?.score)}</option>`).join("")}</select></label></div>
    ${material(ch.number)}
    <details class="tj-review"><summary>Ringkasan bab</summary>
    ${discussion}
    ${card("Contoh bacaan", examples(ch))}</details>
    ${card("Tanya jawab dan praktik", ch.oralPrompts.map(prompt =>
      `<label class="tj-question">${esc(prompt)}<select class="select" data-rating><option value="">Belum dinilai</option>
        ${Object.entries(ratings).map(([key,text]) => `<option value="${key}" ${draft?.items.find(i=>i.prompt===prompt)?.rating === key ? "selected" : ""}>${text}</option>`).join("")}
      </select></label>`).join("") + `<label>Catatan guru<textarea class="input" rows="3">${esc(draft?.note || "")}</textarea></label>
      <p>Hanya pertanyaan yang dinilai dan catatan yang akan diterbitkan saat sesi selesai.</p>`)}
    ${references}
    ${chapterSummary}
    <div class="tj-actions"><button class="btn btn-secondary" data-prev>← Kembali ke PDF</button>
    <button class="btn btn-primary" data-eval>Lanjut ke evaluasi →</button></div></div>`;
  const topic = root.querySelector("[data-topic]");
  topic.onchange = () => {
    if ((session.tajwidOral?.items.length || session.tajwidOral?.note) && !confirm("Ganti bab dan hapus draf penilaian lisan sesi ini?")) {
      topic.value = ch.id;
      return;
    }
    updateStateQuiet(s => { s.activeSession.tajwidOral = {chapterId: topic.value, items: [], note: ""}; });
    renderOral(root, session, navigate);
  };
  const fields = [...root.querySelectorAll("[data-rating]")];
  const note = root.querySelector("textarea");
  function save() {
    const items = fields.map((field,i) => ({prompt: ch.oralPrompts[i], rating: field.value})).filter(i => i.rating);
    updateStateQuiet(s => { s.activeSession.tajwidOral = {chapterId: ch.id, items, note: note.value}; });
  }
  fields.forEach(field => field.onchange = save);
  note.oninput = save;
  root.querySelector("[data-prev]").onclick = () => navigate(4);
  root.querySelector("[data-eval]").onclick = () => navigate(5, false);
}
