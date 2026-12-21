/**
 * ============================================================================
 * Quranic E-Learning (Tahsin & Tahfidz) — Google Apps Script Serverless Backend
 * ============================================================================
 * Base Folder Drive: Quranic E-Learning (1zn85LOd4S4YQUn6uVSSxr4-z1W8nL34V)
 * Buku Ajar Folder : Buku ajar         (1bTgE4zJfXNktYNuVIG80soprRMiR6o_t)
 *
 * Cara Pasang Singkat:
 * 1. Buka https://script.google.com -> Proyek Baru -> salin seluruh isi file ini.
 * 2. Jalankan fungsi `setupWorkspace()` SEKALI (Run) untuk membuat otomatis:
 *    - Folder Database/ + Spreadsheet DB_Quranic_ELearning
 *    - Folder Anotasi_Siswa/
 *    - Folder Rekaman_Audio/
 * 3. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin URL Web App (`https://script.google.com/macros/s/.../exec`) lalu
 *    tempelkan di menu "Mode Prototipe Lokal -> Koneksi Google Drive" pada web app.
 */

var CONFIG = {
  ROOT_FOLDER_ID: "1zn85LOd4S4YQUn6uVSSxr4-z1W8nL34V",
  BOOKS_FOLDER_ID: "1bTgE4zJfXNktYNuVIG80soprRMiR6o_t",
  DB_NAME: "DB_Quranic_ELearning",
};

function getOrCreateSubfolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function getOrCreateDatabase_() {
  var root = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
  var dbFolder = getOrCreateSubfolder_(root, "Database");
  var files = dbFolder.getFilesByName(CONFIG.DB_NAME);
  var ss;

  if (files.hasNext()) {
    ss = SpreadsheetApp.openById(files.next().getId());
  } else {
    ss = SpreadsheetApp.create(CONFIG.DB_NAME);
    var file = DriveApp.getFileById(ss.getId());
    dbFolder.addFile(file);
    DriveApp.getRootFolder().removeFile(file);
  }

  var schemas = {
    Users: ["id", "role", "name", "email", "class_or_title", "teacher_id", "parent_id", "progress_json"],
    Curriculum_SOP: ["key", "value_json", "updated_at"],
    Error_Templates: ["id", "category", "label", "tip"],
    Schedules: ["id", "student_id", "teacher_id", "type", "days_json", "start_time", "duration_min", "tolerance_min", "note"],
    Tajwid_Progress: ["student_id", "pretest_json", "completed_chapters_json", "chapter_quizzes_json", "final_exam_json", "oral_checks_json", "updated_at"],
    Sessions: [
      "id",
      "student_id",
      "teacher_id",
      "date",
      "started_at",
      "ended_at",
      "duration_sec",
      "mode_type",
      "punctuality_json",
      "tahsin_json",
      "tahfidz_json",
      "error_summary_json",
      "teacher_note",
      "next_target",
      "full_audio_file_id",
      "summary_audio_file_id",
      "proof_image_file_id",
      "tajwid_oral_json",
    ],
  };

  Object.keys(schemas).forEach(function (sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(schemas[sheetName]);
    }
  });

  var defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }

  return ss;
}

/**
 * Jalankan fungsi ini SEKALI dari editor Apps Script untuk inisialisasi folder & Sheets.
 */
function setupWorkspace() {
  var root = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
  getOrCreateSubfolder_(root, "Database");
  getOrCreateSubfolder_(root, "Anotasi_Siswa");
  getOrCreateSubfolder_(root, "Rekaman_Audio");
  getOrCreateSubfolder_(root, "Bukti_Sesi");
  var ss = getOrCreateDatabase_();
  Logger.log("Setup selesai! Database ID: " + ss.getId());
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || "ping";

    if (action === "ping") {
      var root = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      return jsonOut_({
        ok: true,
        rootFolder: root.getName(),
        booksFolderId: CONFIG.BOOKS_FOLDER_ID,
      });
    }

    if (action === "listBooks") {
      var folder = DriveApp.getFolderById(CONFIG.BOOKS_FOLDER_ID);
      var files = folder.getFiles();
      var list = [];
      while (files.hasNext()) {
        var f = files.next();
        if (f.getMimeType() === MimeType.PDF) {
          var mb = (f.getSize() / (1024 * 1024)).toFixed(1) + " MB";
          list.push({
            driveFileId: f.getId(),
            name: f.getName(),
            sizeFormatted: mb,
          });
        }
      }
      return jsonOut_({ ok: true, books: list });
    }

    if (action === "getBookPdf") {
      var fileId = e.parameter.fileId;
      var pdfFile = DriveApp.getFileById(fileId);
      var base64 = Utilities.base64Encode(pdfFile.getBlob().getBytes());
      return jsonOut_({ ok: true, fileName: pdfFile.getName(), base64: base64 });
    }

    if (action === "getAnnotation") {
      var studentId = e.parameter.studentId;
      var bookId = e.parameter.bookId;
      var page = e.parameter.page;
      var rootFolder = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var annRoot = getOrCreateSubfolder_(rootFolder, "Anotasi_Siswa");
      var stFolder = getOrCreateSubfolder_(annRoot, studentId);
      var fileName = bookId + "_p" + page + ".json";
      var found = stFolder.getFilesByName(fileName);
      if (!found.hasNext()) {
        return jsonOut_({ ok: true, data: { strokes: [], pins: [] } });
      }
      var content = found.next().getBlob().getDataAsString();
      return jsonOut_({ ok: true, data: JSON.parse(content) });
    }

    return jsonOut_({ ok: false, error: "Action GET tidak dikenal: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var action = body.action;

    if (action === "saveAnnotation") {
      var root = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var annRoot = getOrCreateSubfolder_(root, "Anotasi_Siswa");
      var stFolder = getOrCreateSubfolder_(annRoot, body.studentId);
      var fileName = body.bookId + "_p" + body.page + ".json";
      var jsonStr = JSON.stringify(body.data || { strokes: [], pins: [] });
      var existing = stFolder.getFilesByName(fileName);
      if (existing.hasNext()) {
        existing.next().setContent(jsonStr);
      } else {
        stFolder.createFile(fileName, jsonStr, MimeType.PLAIN_TEXT);
      }
      return jsonOut_({ ok: true, saved: fileName });
    }

    if (action === "uploadAudio") {
      var rootA = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var audioRoot = getOrCreateSubfolder_(rootA, "Rekaman_Audio");
      var stAudioFolder = getOrCreateSubfolder_(audioRoot, body.studentId);
      var parts = String(body.base64DataUrl || "").split(",");
      var mimeMatch = (parts[0] || "").match(/data:(.*?);/);
      var mime = mimeMatch ? mimeMatch[1] : "audio/wav";
      var bytes = Utilities.base64Decode(parts[1] || "");
      var blob = Utilities.newBlob(bytes, mime, body.fileName || "voice_note.wav");
      var created = stAudioFolder.createFile(blob);
      return jsonOut_({ ok: true, fileId: created.getId(), url: created.getUrl() });
    }

    if (action === "uploadProof") {
      var rootP = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var proofRoot = getOrCreateSubfolder_(rootP, "Bukti_Sesi");
      var stProofFolder = getOrCreateSubfolder_(proofRoot, body.studentId);
      var pParts = String(body.base64DataUrl || "").split(",");
      var pMimeMatch = (pParts[0] || "").match(/data:(.*?);/);
      var pMime = pMimeMatch ? pMimeMatch[1] : "image/jpeg";
      var pBytes = Utilities.base64Decode(pParts[1] || "");
      var pBlob = Utilities.newBlob(pBytes, pMime, body.fileName || "bukti_sesi.jpg");
      var pCreated = stProofFolder.createFile(pBlob);
      return jsonOut_({ ok: true, fileId: pCreated.getId(), url: pCreated.getUrl() });
    }

    if (action === "saveTemplate") {
      var ssT = getOrCreateDatabase_();
      var tplSheet = ssT.getSheetByName("Error_Templates");
      var t = body.template;
      tplSheet.appendRow([t.id, t.category, t.label, t.tip || ""]);
      return jsonOut_({ ok: true, templateId: t.id });
    }

    if (action === "saveTajwidProgress") {
      var ssTj = getOrCreateDatabase_();
      var tjSheet = ssTj.getSheetByName("Tajwid_Progress");
      var p = body.progress || {};
      tjSheet.appendRow([
        body.studentId,
        JSON.stringify(p.pretest || null),
        JSON.stringify(p.completedChapters || []),
        JSON.stringify(p.chapterQuizzes || {}),
        JSON.stringify(p.finalExam || null),
        JSON.stringify(p.oralChecks || []),
        new Date().toISOString(),
      ]);
      return jsonOut_({ ok: true, studentId: body.studentId });
    }

    if (action === "saveSession") {
      var ss = getOrCreateDatabase_();
      var sheet = ss.getSheetByName("Sessions");
      var s = body.session;
      sheet.appendRow([
        s.id,
        s.studentId,
        s.teacherId,
        s.date,
        s.startedAt,
        s.endedAt,
        s.durationSec,
        s.modeType,
        JSON.stringify(s.punctuality || {}),
        JSON.stringify(s.modules && s.modules.tahsin ? s.modules.tahsin : null),
        JSON.stringify(s.modules && s.modules.tahfidz ? s.modules.tahfidz : null),
        JSON.stringify(s.errorSummary || {}),
        s.teacherNote || "",
        s.nextTarget || "",
        s.fullRecitationAudioUrl ? "saved" : "",
        s.summaryAudioUrl ? "saved" : "",
        s.proofImageUrl ? "saved" : "",
        JSON.stringify(s.tajwidOral || null),
      ]);
      return jsonOut_({ ok: true, sessionId: s.id });
    }

    return jsonOut_({ ok: false, error: "Action POST tidak dikenal: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}
