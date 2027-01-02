/**
 * ============================================================================
 * Quranic E-Learning (Tahsin & Tahfidz) — Google Apps Script Serverless Backend
 * ============================================================================
 * Base Folder Drive: Quranic E-Learning (1zn85LOd4S4YQUn6uVSSxr4-z1W8nL34V)
 * Buku Ajar Folder : Buku ajar         (1bTgE4zJfXNktYNuVIG80soprRMiR6o_t)
 *
 * Setup / update:
 * 1. Salin seluruh file ini ke proyek Apps Script yang terhubung ke Web App.
 * 2. Jalankan `setupWorkspace()` untuk membuat struktur baru atau menambah kolom
 *    autentikasi tanpa menghapus kolom maupun baris lama.
 * 3. Isi sheet Users dengan akun nyata, lalu jalankan setUserPassword(email, password)
 *    satu kali untuk setiap akun. Password minimal 12 karakter dan tidak disimpan polos.
 * 4. Deploy > Manage deployments > Edit > New version. Akses Web App tetap Anyone;
 *    data dan operasi selain ping/listBooks/getBookPdf kini memerlukan token login.
 *
 * Migrasi awal struktur Workspace (untuk deployment baru):
 * - Jalankan `setupWorkspace()` untuk membuat otomatis:
 *    - Folder Database/ + Spreadsheet DB_Quranic_ELearning
 *    - Folder Anotasi_Siswa/
 *    - Folder Rekaman_Audio/
 * Token login berlaku maksimum 6 jam dan disimpan di Script Cache.
 */

var CONFIG = {
  ROOT_FOLDER_ID: "1zn85LOd4S4YQUn6uVSSxr4-z1W8nL34V",
  BOOKS_FOLDER_ID: "1bTgE4zJfXNktYNuVIG80soprRMiR6o_t",
  DB_NAME: "DB_Quranic_ELearning",
  FIREBASE_PROJECT_ID: "quranic-e-learning",
  FIREBASE_WEB_API_KEY: "AIzaSyAD6YhLxcrZjKoCkXJ5Wb6IpY9oDXA1m-8",
  PRIMARY_ADMIN_EMAILS: ["backuptugasmansamuba@gmail.com"],
};

function isPrimaryAdminEmail_(email) {
  var norm = String(email || "").trim().toLowerCase();
  if (!norm) return false;
  var list = (CONFIG.PRIMARY_ADMIN_EMAILS || []).map(function (e) {
    return String(e || "").trim().toLowerCase();
  });
  try {
    var extra = PropertiesService.getScriptProperties().getProperty("PRIMARY_ADMIN_EMAILS") || "";
    extra.split(",").forEach(function (e) {
      var trimmed = String(e || "").trim().toLowerCase();
      if (trimmed) list.push(trimmed);
    });
  } catch (err) {
    // ignore if script properties unavailable in tests
  }
  return list.indexOf(norm) >= 0;
}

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
    Users: ["id", "role", "name", "email", "class_or_title", "teacher_id", "parent_id", "progress_json", "password_salt", "password_hash"],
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
      "archive_id", "appreciation",
    ],
  };

  Object.keys(schemas).forEach(function (sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(schemas[sheetName]);
    } else {
      // Safe additive migration for existing workspaces. Keep existing columns/data intact.
      var existingHeaders = sheet.getLastColumn()
        ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
        : [];
      schemas[sheetName].forEach(function (header) {
        if (existingHeaders.indexOf(header) === -1) {
          sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
          existingHeaders.push(header);
        }
      });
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

function digest_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, "");
}

function userTable_() {
  // Cache only the database location. Roles and assignments must stay current.
  var cache = CacheService.getScriptCache();
  var key = "users-db:" + CONFIG.ROOT_FOLDER_ID + ":" + CONFIG.DB_NAME;
  var id = cache.get(key);
  var sheet = null;
  if (id) {
    try { sheet = SpreadsheetApp.openById(id).getSheetByName("Users"); }
    catch (err) { cache.remove(key); }
  }
  if (!sheet) {
    var db = getOrCreateDatabase_();
    sheet = db.getSheetByName("Users");
    cache.put(key, db.getId(), 300);
  }
  var values = sheet.getDataRange().getValues();
  var headers = values.length ? values[0].map(String) : [];
  return { sheet: sheet, headers: headers, rows: values.slice(1) };
}

function userFromRow_(headers, row) {
  var u = {};
  headers.forEach(function (key, i) { u[key] = row[i]; });
  return u;
}

function publicUser_(u) {
  return {
    id: String(u.id || ""), role: String(u.role || ""), name: String(u.name || ""),
    email: String(u.email || ""), title: String(u.class_or_title || ""),
    className: String(u.role === "siswa" ? (u.class_or_title || "") : ""),
    teacherId: String(u.teacher_id || ""), parentId: String(u.parent_id || ""),
  };
}

function findUserById_(id, table) {
  table = table || userTable_();
  for (var i = 0; i < table.rows.length; i++) {
    var user = userFromRow_(table.headers, table.rows[i]);
    if (String(user.id) === String(id)) return user;
  }
  return null;
}

function canAccessStudent_(actor, studentId, table) {
  if (actor.role === "admin") return true;
  var student = findUserById_(studentId, table);
  if (!student || student.role !== "siswa") return false;
  if (actor.role === "siswa") return String(actor.id) === String(student.id);
  if (actor.role === "wali") return String(student.parent_id || "") === String(actor.id);
  if (actor.role === "guru") return String(student.teacher_id || "") === String(actor.id);
  return false;
}

function requireAuth_(token, lookup) {
  if (!token) throw new Error("AUTH_REQUIRED");
  var cache = CacheService.getScriptCache();
  var userId = cache.get("auth:" + token);
  if (!userId) throw new Error("AUTH_EXPIRED");
  // Refresh token TTL on active requests (sliding 6-hour session)
  try { cache.put("auth:" + token, String(userId), 21600); } catch (err) { /* ignore */ }
  if (lookup) lookup.table = userTable_();
  var user = findUserById_(userId, lookup && lookup.table);
  if (!user) throw new Error("AUTH_INVALID");
  return user;
}

var LIVE_SESSION_TTL_MS = 60000;

function markSessionEnded_(sessionId) {
  if (!sessionId || typeof CacheService === "undefined") return;
  try { CacheService.getScriptCache().put("ended-session:" + String(sessionId), "1", 900); } catch (err) {}
}

function isSessionEnded_(sessionId) {
  if (!sessionId || typeof CacheService === "undefined") return false;
  try { return Boolean(CacheService.getScriptCache().get("ended-session:" + String(sessionId))); } catch (err) { return false; }
}

function login_(email, password) {
  if (!email || !password || String(password).length < 12) throw new Error("Email dan kata sandi minimal 12 karakter wajib diisi.");
  var cache = CacheService.getScriptCache();
  var attemptKey = "login-fail:" + digest_(String(email).trim().toLowerCase());
  var attempts = Number(cache.get(attemptKey) || 0);
  if (attempts >= 5) throw new Error("Terlalu banyak percobaan. Coba lagi setelah 15 menit.");
  var table = userTable_();
  var target = null;
  table.rows.some(function (row) {
    var u = userFromRow_(table.headers, row);
    if (String(u.email || "").toLowerCase() === String(email).trim().toLowerCase()) { target = u; return true; }
    return false;
  });
  if (!target || !target.password_salt || !target.password_hash || digest_(String(target.password_salt) + String(password)) !== String(target.password_hash)) {
    cache.put(attemptKey, String(attempts + 1), 900);
    throw new Error("Email atau kata sandi tidak valid.");
  }
  cache.remove(attemptKey);
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
  CacheService.getScriptCache().put("auth:" + token, String(target.id), 21600);
  return { ok: true, token: token, expiresIn: 21600, user: publicUser_(target) };
}

function decodeJwtPayload_(jwt) {
  var parts = String(jwt || "").split(".");
  if (parts.length !== 3 || !parts[1]) throw new Error("Format token Google tidak valid.");
  var b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  var bytes = Utilities.base64Decode(b64);
  var text = Utilities.newBlob(bytes).getDataAsString("UTF-8");
  return JSON.parse(text);
}

function loginGoogle_(idToken) {
  if (!idToken || typeof idToken !== "string") throw new Error("Token Google wajib diisi.");
  var jwtPayload = decodeJwtPayload_(idToken);
  var expectedIss = "https://securetoken.google.com/" + CONFIG.FIREBASE_PROJECT_ID;
  if (jwtPayload.aud !== CONFIG.FIREBASE_PROJECT_ID || jwtPayload.iss !== expectedIss) {
    throw new Error("Token Google tidak sesuai dengan proyek aplikasi ini.");
  }
  var lookupUrl = "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(CONFIG.FIREBASE_WEB_API_KEY);
  var response = UrlFetchApp.fetch(lookupUrl, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ idToken: String(idToken) }),
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() !== 200) {
    throw new Error("Verifikasi token Google gagal (HTTP " + response.getResponseCode() + ").");
  }
  var fbData = JSON.parse(response.getContentText() || "{}");
  var fbUser = fbData.users && fbData.users[0];
  if (!fbUser || !fbUser.email || fbUser.emailVerified !== true) {
    throw new Error("Akun Google belum terverifikasi atau email tidak ditemukan.");
  }
  var email = String(fbUser.email).trim().toLowerCase();
  var table = userTable_();
  var target = null;
  var targetRowIndex = -1;
  table.rows.some(function (row, idx) {
    var u = userFromRow_(table.headers, row);
    if (String(u.email || "").trim().toLowerCase() === email) {
      target = u;
      targetRowIndex = idx;
      return true;
    }
    return false;
  });
  if (target) {
    if (isPrimaryAdminEmail_(email) && String(target.role) !== "admin") {
      var roleCol = table.headers.indexOf("role") + 1;
      if (roleCol > 0) table.sheet.getRange(targetRowIndex + 2, roleCol).setValue("admin");
      target.role = "admin";
    }
  } else if (isPrimaryAdminEmail_(email)) {
    var newAdmin = {
      id: "u_admin_primary",
      role: "admin",
      name: String(fbUser.displayName || "Admin Utama").trim(),
      email: email,
      class_or_title: "Super Admin Lembaga",
      teacher_id: "",
      parent_id: "",
      progress_json: "",
      password_salt: "",
      password_hash: "",
    };
    table.sheet.appendRow(table.headers.map(function (h) { return newAdmin[h] || ""; }));
    target = newAdmin;
  } else {
    throw new Error("Email " + email + " belum terdaftar di sistem. Minta Admin mendaftarkan email ini terlebih dahulu.");
  }
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
  CacheService.getScriptCache().put("auth:" + token, String(target.id), 21600);
  return { ok: true, token: token, expiresIn: 21600, user: publicUser_(target) };
}

/** Set or replace an account password from the Apps Script editor. Never stores the password itself. */
function setUserPassword(email, password) {
  if (!email || !password || String(password).length < 12) throw new Error("Email wajib diisi dan kata sandi minimal 12 karakter.");
  var table = userTable_();
  var emailCol = table.headers.indexOf("email") + 1;
  var saltCol = table.headers.indexOf("password_salt") + 1;
  var hashCol = table.headers.indexOf("password_hash") + 1;
  for (var i = 0; i < table.rows.length; i++) {
    if (String(table.rows[i][emailCol - 1] || "").toLowerCase() === String(email).trim().toLowerCase()) {
      var salt = Utilities.getUuid();
      table.sheet.getRange(i + 2, saltCol).setValue(salt);
      table.sheet.getRange(i + 2, hashCol).setValue(digest_(salt + String(password)));
      return "Kata sandi berhasil diatur untuk " + email;
    }
  }
  throw new Error("Email pengguna tidak ditemukan di sheet Users.");
}

/**
 * Jalankan manual dari editor Apps Script untuk menyiapkan akun uji.
 * Mengatur ulang kata sandi semua akun di Users dan mencatat hasil sekali pakai
 * di Execution log. Jangan bagikan log secara publik.
 */
function resetAndProvisionClientTestAccounts() {
  setupWorkspace();
  function addRoleIfMissing(role, name, email, classOrTitle, teacherId, parentId) {
    var current = userTable_();
    if (current.rows.some(function (row) { return String(row[current.headers.indexOf("role")]) === role; })) return;
    var usedEmails = current.rows.map(function (row) { return String(row[current.headers.indexOf("email")] || "").toLowerCase(); });
    if (usedEmails.indexOf(email.toLowerCase()) >= 0) email = email.replace("@", "." + Utilities.getUuid().slice(0, 5) + "@");
    var record = { id:"u_test_" + role + "_" + Utilities.getUuid().slice(0, 8), role:role, name:name, email:email, class_or_title:classOrTitle || "", teacher_id:teacherId || "", parent_id:parentId || "" };
    current.sheet.appendRow(current.headers.map(function (header) { return record[header] || ""; }));
  }
  addRoleIfMissing("admin", "Admin Uji Quranic", "admin@quranic.id", "Admin Lembaga", "", "");
  addRoleIfMissing("guru", "Guru Uji Quranic", "guru.test@quranic.id", "Pengajar Uji", "", "");
  addRoleIfMissing("wali", "Wali Uji Quranic", "wali.test@quranic.id", "Orang Tua Uji", "", "");
  var allUsers = userTable_();
  if (!allUsers.rows.some(function (row) { return String(row[allUsers.headers.indexOf("role")]) === "siswa"; })) {
    var guru = allUsers.rows.map(function (row) { return userFromRow_(allUsers.headers, row); }).filter(function (u) { return u.role === "guru"; })[0];
    var wali = allUsers.rows.map(function (row) { return userFromRow_(allUsers.headers, row); }).filter(function (u) { return u.role === "wali"; })[0];
    addRoleIfMissing("siswa", "Siswa Uji Quranic", "siswa.test@quranic.id", "Halaqah Uji", guru.id, wali.id);
  }
  var table = userTable_();
  var credentials = [];
  table.rows.forEach(function (row, index) {
    var user = userFromRow_(table.headers, row);
    var password = "Qe!" + Utilities.getUuid().replace(/-/g, "").slice(0, 21);
    var salt = Utilities.getUuid();
    table.sheet.getRange(index + 2, table.headers.indexOf("password_salt") + 1).setValue(salt);
    table.sheet.getRange(index + 2, table.headers.indexOf("password_hash") + 1).setValue(digest_(salt + password));
    credentials.push({ role:user.role, name:user.name, email:user.email, temporaryPassword:password });
  });
  Logger.log("ONE-TIME CLIENT TEST CREDENTIALS — simpan secara privat:");
  credentials.forEach(function (item) { Logger.log(JSON.stringify(item)); });
  return "Selesai. Buka Execution log untuk " + credentials.length + " kredensial sementara.";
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

    if (action === "getStudentBookAccess") {
      requireAuth_(e.parameter.token);
      var storedBookAccess = PropertiesService.getScriptProperties().getProperty("student-book-access") || "{}";
      var bookAccess = {};
      try { bookAccess = JSON.parse(storedBookAccess) || {}; } catch (bookAccessError) { bookAccess = {}; }
      return jsonOut_({ ok:true, access:bookAccess });
    }

    if (action === "getUsers" || action === "getSessions" || action === "getSchedules") {
      var actor = requireAuth_(e.parameter.token);
      var table = userTable_();
      var users = table.rows.map(function (row) { return publicUser_(userFromRow_(table.headers, row)); });
      if (action === "getUsers") {
        var visible = users.filter(function (u) {
          return actor.role === "admin" || u.id === String(actor.id) ||
            (actor.role === "guru" && u.role === "siswa" && u.teacherId === String(actor.id)) ||
            (actor.role === "wali" && u.role === "siswa" && u.parentId === String(actor.id));
        });
        return jsonOut_({ ok: true, users: visible });
      }
      var ssRead = getOrCreateDatabase_();
      if (action === "getSchedules") {
        var scheduleRows = ssRead.getSheetByName("Schedules").getDataRange().getValues();
        var schedules = scheduleRows.slice(1).map(function (r) {
          return { id:r[0], studentId:r[1], teacherId:r[2], type:r[3], days:JSON.parse(r[4] || "[]"), startTime:r[5], durationMin:Number(r[6] || 30), toleranceMin:Number(r[7] || 0), note:r[8] || "" };
        }).filter(function (s) { return actor.role === "admin" || (actor.role === "guru" && String(s.teacherId) === String(actor.id)) || canAccessStudent_(actor, s.studentId); });
        return jsonOut_({ ok: true, schedules: schedules });
      }
      var sessionRows = ssRead.getSheetByName("Sessions").getDataRange().getValues();
      var sessionMap = {};
      var sessionOrder = [];
      sessionRows.slice(1).forEach(function (r) {
        var sid = String(r[0] || "");
        if (!sid) return;
        var punct = {};
        try { punct = JSON.parse(r[8] || "{}"); } catch (e) { punct = {}; }
        var rawDate = r[3];
        var dateStr = "";
        if (rawDate instanceof Date) {
          dateStr = rawDate.toISOString().slice(0, 10);
        } else {
          dateStr = String(rawDate || "").slice(0, 10);
        }
        var rawFull = String(r[14] || "");
        var audioSegments = [];
        var fullAudioFileId = "";
        if (rawFull && rawFull.charAt(0) === "[") {
          try {
            var parsedSegs = JSON.parse(rawFull);
            if (Array.isArray(parsedSegs)) audioSegments = parsedSegs;
          } catch (e) { audioSegments = []; }
        } else if (rawFull && rawFull !== "saved") {
          fullAudioFileId = rawFull;
        }
        var rawSum = String(r[15] || "");
        var rawProof = String(r[16] || "");
        var obj = {
          id: sid,
          studentId: String(r[1] || ""),
          teacherId: String(r[2] || ""),
          date: dateStr,
          startedAt: r[4] instanceof Date ? r[4].toISOString() : String(r[4] || ""),
          endedAt: r[5] instanceof Date ? r[5].toISOString() : String(r[5] || ""),
          durationSec: Number(r[6] || 0),
          modeType: String(r[7] || "tahsin"),
          meetingChannel: String((punct && punct.meetingChannel) || "Zoom"),
          punctuality: punct,
          modules: {
            tahsin: JSON.parse(r[9] || "null"),
            tahfidz: JSON.parse(r[10] || "null"),
          },
          errorSummary: JSON.parse(r[11] || "{}"),
          teacherNote: String(r[12] || ""),
          nextTarget: String(r[13] || ""),
          fullAudioFileId: fullAudioFileId,
          audioSegments: audioSegments,
          summaryAudioFileId: rawSum && rawSum !== "saved" ? rawSum : "",
          proofImageFileId: rawProof && rawProof !== "saved" ? rawProof : "",
          tajwidOral: JSON.parse(r[17] || "null"),
          appreciation: String(r[19] || ""),
        };
        if (actor.role === "admin" || (actor.role === "guru" && String(obj.teacherId) === String(actor.id)) || canAccessStudent_(actor, obj.studentId)) {
          if (!Object.prototype.hasOwnProperty.call(sessionMap, sid)) sessionOrder.push(sid);
          sessionMap[sid] = obj; // Keep LAST occurrence to deduplicate repeated rows
        }
      });
      var sessions = sessionOrder.map(function (id) { return sessionMap[id]; });
      return jsonOut_({ ok: true, sessions: sessions });
    }

    if (action === "getActiveSession") {
      var lookup = {};
      var actorLive = requireAuth_(e.parameter.token, lookup);
      var liveUsers = lookup.table;
      var liveCandidates = actorLive.role === "siswa" ? [actorLive] : liveUsers.rows.map(function (row) { return userFromRow_(liveUsers.headers, row); }).filter(function (u) {
        if (actorLive.role === "siswa") return String(u.id) === String(actorLive.id);
        if (actorLive.role === "guru") return u.role === "siswa" && String(u.teacher_id || "") === String(actorLive.id);
        if (actorLive.role === "wali") return u.role === "siswa" && String(u.parent_id || "") === String(actorLive.id);
        return actorLive.role === "admin" && u.role === "siswa";
      });
      for (var li = 0; li < liveCandidates.length; li++) {
        var liveKey = "active-session:" + liveCandidates[li].id;
        var liveJson = PropertiesService.getScriptProperties().getProperty(liveKey);
        if (liveJson) {
          var liveRecord = null;
          try { liveRecord = JSON.parse(liveJson); } catch (err) { liveRecord = null; }
          var hbMs = liveRecord ? new Date(liveRecord.teacherHeartbeatAt || liveRecord.updatedAt || 0).getTime() : 0;
          if (!liveRecord || !liveRecord.session || !liveRecord.session.id || isNaN(hbMs) ||
              (Date.now() - hbMs > LIVE_SESSION_TTL_MS) || isSessionEnded_(liveRecord.session.id)) {
            PropertiesService.getScriptProperties().deleteProperty(liveKey);
            continue;
          }
          if (actorLive.role === "siswa") {
            if (String(liveRecord.session.studentId) !== String(actorLive.id)) continue;
            return jsonOut_({ ok: true, record: liveRecord });
          }
          if (actorLive.role === "guru") {
            if (String(liveRecord.session.teacherId) !== String(actorLive.id)) continue;
            return jsonOut_({ ok: true, record: liveRecord });
          }
          return jsonOut_({ ok: true, record: liveRecord });
        }
      }
      return jsonOut_({ ok: true, record: null });
    }

    if (action === "getBookPdf") {
      var fileId = e.parameter.fileId;
      var pdfFile = DriveApp.getFileById(fileId);
      var base64 = Utilities.base64Encode(pdfFile.getBlob().getBytes());
      return jsonOut_({ ok: true, fileName: pdfFile.getName(), base64: base64 });
    }

    if (action === "getAnnotation") {
      var actorAnn = requireAuth_(e.parameter.token);
      var studentId = e.parameter.studentId;
      if (!canAccessStudent_(actorAnn, studentId)) throw new Error("FORBIDDEN");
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

    if (action === "getStudentAnnotations") {
      var annLookup = {};
      var actorAllAnn = requireAuth_(e.parameter.token, annLookup);
      var reqStudentId = String(e.parameter.studentId || "");
      var targetStudentIds = [];
      if (reqStudentId) {
        if (!canAccessStudent_(actorAllAnn, reqStudentId, annLookup.table)) throw new Error("FORBIDDEN");
        targetStudentIds.push(reqStudentId);
      } else {
        annLookup.table.rows.forEach(function (row) {
          var u = userFromRow_(annLookup.table.headers, row);
          if (u.role !== "siswa") return;
          if (canAccessStudent_(actorAllAnn, u.id, annLookup.table)) targetStudentIds.push(String(u.id));
        });
      }
      var allAnnRoot = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var annParent = getOrCreateSubfolder_(allAnnRoot, "Anotasi_Siswa");
      var annMap = {};
      targetStudentIds.forEach(function (sid) {
        var subIt = annParent.getFoldersByName(sid);
        if (!subIt.hasNext()) return;
        var filesIt = subIt.next().getFiles();
        while (filesIt.hasNext()) {
          var f = filesIt.next();
          var m = /^(.+)_p(\d+)\.json$/.exec(f.getName());
          if (!m) continue;
          try {
            var parsed = JSON.parse(f.getBlob().getDataAsString());
            annMap[sid + "::" + m[1] + "::" + m[2]] = parsed;
          } catch (parseErr) { /* skip malformed file */ }
        }
      });
      return jsonOut_({ ok: true, annotations: annMap });
    }

    if (action === "getTajwidProgress") {
      var tjLookup = {};
      var actorTj = requireAuth_(e.parameter.token, tjLookup);
      var tjStudentId = String(e.parameter.studentId || "");
      if (tjStudentId && !canAccessStudent_(actorTj, tjStudentId, tjLookup.table)) throw new Error("FORBIDDEN");
      var ssTjRead = getOrCreateDatabase_();
      var tjReadRows = ssTjRead.getSheetByName("Tajwid_Progress").getDataRange().getValues();
      var tjMap = {};
      tjReadRows.slice(1).forEach(function (r) {
        var sid = String(r[0] || "");
        if (!sid) return;
        if (tjStudentId && sid !== tjStudentId) return;
        if (!canAccessStudent_(actorTj, sid, tjLookup.table)) return;
        try {
          tjMap[sid] = {
            pretest: JSON.parse(r[1] || "null"),
            completedChapters: JSON.parse(r[2] || "[]"),
            chapterQuizzes: JSON.parse(r[3] || "{}"),
            finalExam: JSON.parse(r[4] || "null"),
            oralChecks: JSON.parse(r[5] || "[]"),
          };
        } catch (err) { /* ignore malformed row */ }
      });
      return jsonOut_({ ok: true, tajwidProgress: tjMap });
    }

    if (action === "listSessionAudio") {
      var actorLa = requireAuth_(e.parameter.token);
      var laStudentId = String(e.parameter.studentId || "");
      var laSessionId = String(e.parameter.sessionId || "");
      if (!laStudentId || !laSessionId || !canAccessStudent_(actorLa, laStudentId)) throw new Error("FORBIDDEN");
      var laRoot = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var laAudioRoot = getOrCreateSubfolder_(laRoot, "Rekaman_Audio");
      var laStIt = laAudioRoot.getFoldersByName(laStudentId);
      var laFiles = [];
      if (laStIt.hasNext()) {
        var laIt = laStIt.next().getFiles();
        while (laIt.hasNext()) {
          var af = laIt.next();
          if (af.getName().indexOf(laSessionId + "_") === 0) {
            laFiles.push({
              fileId: af.getId(),
              name: af.getName(),
              mimeType: af.getMimeType(),
              size: af.getSize(),
            });
          }
        }
      }
      laFiles.sort(function (a, b) { return a.name.localeCompare(b.name); });
      return jsonOut_({ ok: true, files: laFiles });
    }

    if (action === "getMedia") {
      var actorMedia = requireAuth_(e.parameter.token);
      var mStudentId = String(e.parameter.studentId || "");
      var mFileId = String(e.parameter.fileId || "");
      if (!mStudentId || !mFileId || !canAccessStudent_(actorMedia, mStudentId)) throw new Error("FORBIDDEN");
      var mRoot = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
      var allowedFolderIds = {};
      ["Rekaman_Audio", "Bukti_Sesi"].forEach(function (folderName) {
        var pIt = mRoot.getFoldersByName(folderName);
        if (!pIt.hasNext()) return;
        var sIt = pIt.next().getFoldersByName(mStudentId);
        if (sIt.hasNext()) allowedFolderIds[sIt.next().getId()] = true;
      });
      var mFile = DriveApp.getFileById(mFileId);
      var parents = mFile.getParents();
      var inAllowedFolder = false;
      while (parents.hasNext()) {
        if (allowedFolderIds[parents.next().getId()]) { inAllowedFolder = true; break; }
      }
      if (!inAllowedFolder) throw new Error("FORBIDDEN");
      var mBlob = mFile.getBlob();
      var mMime = mBlob.getContentType() || mFile.getMimeType() || "application/octet-stream";
      var mB64 = Utilities.base64Encode(mBlob.getBytes());
      return jsonOut_({
        ok: true,
        fileId: mFile.getId(),
        fileName: mFile.getName(),
        mimeType: mMime,
        dataUrl: "data:" + mMime + ";base64," + mB64,
      });
    }

    if (action === "getSop") {
      requireAuth_(e.parameter.token);
      var ssSop = getOrCreateDatabase_();
      var sopRows = ssSop.getSheetByName("Curriculum_SOP").getDataRange().getValues();
      var sopObj = null;
      for (var soi = 1; soi < sopRows.length; soi++) {
        if (String(sopRows[soi][0]) === "sop") {
          try { sopObj = JSON.parse(sopRows[soi][1] || "null"); } catch (err) { sopObj = null; }
        }
      }
      return jsonOut_({ ok: true, sop: sopObj });
    }

    if (action === "getTemplates") {
      requireAuth_(e.parameter.token);
      var ssTpl = getOrCreateDatabase_();
      var tplRows = ssTpl.getSheetByName("Error_Templates").getDataRange().getValues();
      var templates = tplRows.slice(1).filter(function (r) { return Boolean(r[0]); }).map(function (r) {
        return {
          id: String(r[0]),
          category: String(r[1] || "lazim"),
          label: String(r[2] || ""),
          tip: String(r[3] || ""),
        };
      });
      return jsonOut_({ ok: true, templates: templates });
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

    if (action === "login") return jsonOut_(login_(body.email, body.password));
    if (action === "loginGoogle") return jsonOut_(loginGoogle_(body.idToken));
    if (action === "logout") {
      if (body.token) CacheService.getScriptCache().remove("auth:" + body.token);
      return jsonOut_({ ok: true });
    }
    var liveLookup = action === "saveActiveSession" ? {} : null;
    var actor = requireAuth_(body.token, liveLookup);

    if (action === "liveToken") return jsonOut_(liveToken_(actor, body));
    if (action === "setStudentBookAccess") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var accessBookId = String(body.bookId || "");
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(accessBookId) || typeof body.available !== "boolean") throw new Error("Pengaturan buku tidak valid.");
      var accessLock = LockService.getScriptLock();
      accessLock.waitLock(5000);
      try {
        var accessProperties = PropertiesService.getScriptProperties();
        var currentAccess = {};
        try { currentAccess = JSON.parse(accessProperties.getProperty("student-book-access") || "{}") || {}; } catch (accessParseError) { currentAccess = {}; }
        currentAccess[accessBookId] = body.available;
        accessProperties.setProperty("student-book-access", JSON.stringify(currentAccess));
        return jsonOut_({ ok:true, bookId:accessBookId, available:body.available });
      } finally {
        accessLock.releaseLock();
      }
    }

    if (action === "saveAnnotation") {
      if (actor.role !== "guru" && actor.role !== "admin") throw new Error("FORBIDDEN");
      if (!canAccessStudent_(actor, body.studentId)) throw new Error("FORBIDDEN");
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
      if (!canAccessStudent_(actor, body.studentId) || actor.role === "wali") throw new Error("FORBIDDEN");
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
      if (!canAccessStudent_(actor, body.studentId) || actor.role === "wali") throw new Error("FORBIDDEN");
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

    if (action === "saveSop") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var ssSopWrite = getOrCreateDatabase_();
      var sopSheet = ssSopWrite.getSheetByName("Curriculum_SOP");
      var sopRowsW = sopSheet.getDataRange().getValues();
      var sopJsonStr = JSON.stringify(body.sop || {});
      var sopUpdatedAt = new Date().toISOString();
      var sopFound = false;
      for (var sj = 1; sj < sopRowsW.length; sj++) {
        if (String(sopRowsW[sj][0]) === "sop") {
          sopSheet.getRange(sj + 1, 1, 1, 3).setValues([["sop", sopJsonStr, sopUpdatedAt]]);
          sopFound = true;
          break;
        }
      }
      if (!sopFound) sopSheet.appendRow(["sop", sopJsonStr, sopUpdatedAt]);
      return jsonOut_({ ok: true, updatedAt: sopUpdatedAt });
    }

    if (action === "saveTemplate") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var ssT = getOrCreateDatabase_();
      var tplSheet = ssT.getSheetByName("Error_Templates");
      var t = body.template;
      tplSheet.appendRow([t.id, t.category, t.label, t.tip || ""]);
      return jsonOut_({ ok: true, templateId: t.id });
    }

    if (action === "deleteTemplate") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var delTplSheet = getOrCreateDatabase_().getSheetByName("Error_Templates");
      var delTplRows = delTplSheet.getDataRange().getValues();
      for (var dti = delTplRows.length - 1; dti >= 1; dti--) {
        if (String(delTplRows[dti][0]) === String(body.templateId)) {
          delTplSheet.deleteRow(dti + 1);
        }
      }
      return jsonOut_({ ok: true });
    }

    if (action === "deleteSession") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var delSessSheet = getOrCreateDatabase_().getSheetByName("Sessions");
      var delSessRows = delSessSheet.getDataRange().getValues();
      for (var dsi = delSessRows.length - 1; dsi >= 1; dsi--) {
        if (String(delSessRows[dsi][0]) === String(body.sessionId)) {
          delSessSheet.deleteRow(dsi + 1);
        }
      }
      return jsonOut_({ ok: true });
    }

    if (action === "saveSchedule") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var schedule = body.schedule || {};
      if (!schedule.id || !schedule.studentId || !findUserById_(schedule.studentId) || findUserById_(schedule.studentId).role !== "siswa") throw new Error("Jadwal siswa tidak valid.");
      var scheduleSheet = getOrCreateDatabase_().getSheetByName("Schedules");
      var scheduleValues = scheduleSheet.getDataRange().getValues();
      var scheduleRow = [schedule.id, schedule.studentId, schedule.teacherId || "", schedule.type || "rutin", JSON.stringify(schedule.days || []), schedule.startTime || "08:00", Number(schedule.durationMin || 30), Number(schedule.toleranceMin || 0), schedule.note || ""];
      var updated = false;
      for (var si = 1; si < scheduleValues.length; si++) {
        if (String(scheduleValues[si][0]) === String(schedule.id)) { scheduleSheet.getRange(si + 1, 1, 1, scheduleRow.length).setValues([scheduleRow]); updated = true; break; }
      }
      if (!updated) scheduleSheet.appendRow(scheduleRow);
      return jsonOut_({ ok: true, scheduleId: schedule.id });
    }

    if (action === "saveUser") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var incoming = body.user || {};
      var email = String(incoming.email || "").trim().toLowerCase();
      var role = String(incoming.role || "");
      var password = String(body.password || "");
      if (!incoming.id || !incoming.name || !email || ["admin", "guru", "siswa", "wali"].indexOf(role) < 0) throw new Error("Nama, email, ID, dan peran yang valid wajib diisi.");
      if (role === "siswa") {
        var linkedTeacher = findUserById_(incoming.teacherId);
        var linkedParent = findUserById_(incoming.parentId);
        if (!linkedTeacher || linkedTeacher.role !== "guru" || !linkedParent || linkedParent.role !== "wali") throw new Error("Relasi guru atau wali siswa tidak valid.");
      }
      var usersTable = userTable_();
      var idIndex = usersTable.headers.indexOf("id");
      var emailIndex = usersTable.headers.indexOf("email");
      var rowIndex = -1;
      usersTable.rows.forEach(function (row, i) {
        if (String(row[idIndex]) === String(incoming.id)) rowIndex = i;
        if (String(row[emailIndex] || "").toLowerCase() === email && String(row[idIndex]) !== String(incoming.id)) throw new Error("Email sudah digunakan.");
      });
      var oldUser = rowIndex >= 0 ? userFromRow_(usersTable.headers, usersTable.rows[rowIndex]) : {};
      var isGmail = /@gmail\.com$/i.test(email);
      if (rowIndex < 0 && !isGmail && password.length < 12) throw new Error("Kata sandi awal minimal 12 karakter.");
      if (password && password.length < 12) throw new Error("Kata sandi minimal 12 karakter.");
      if (String(oldUser.id) === String(actor.id) && role !== "admin") throw new Error("Tidak dapat menghapus peran admin Anda sendiri.");
      var userRecord = {
        id:String(incoming.id), role:role, name:String(incoming.name).trim(), email:email,
        class_or_title:String(incoming.className || incoming.title || ""),
        teacher_id:role === "siswa" ? incoming.teacherId : "", parent_id:role === "siswa" ? incoming.parentId : "",
        progress_json:oldUser.progress_json || "", password_salt:oldUser.password_salt || "", password_hash:oldUser.password_hash || "",
      };
      if (password) {
        userRecord.password_salt = Utilities.getUuid();
        userRecord.password_hash = digest_(userRecord.password_salt + password);
      }
      if (oldUser.role === "admin" && role !== "admin" && usersTable.rows.filter(function (row) { return String(row[usersTable.headers.indexOf("role")]) === "admin"; }).length < 2) throw new Error("Admin terakhir tidak dapat diubah menjadi peran lain.");
      var rowValues = usersTable.headers.map(function (header) {
        return Object.prototype.hasOwnProperty.call(userRecord, header) ? userRecord[header] : (oldUser[header] || "");
      });
      if (rowIndex >= 0) usersTable.sheet.getRange(rowIndex + 2, 1, 1, rowValues.length).setValues([rowValues]);
      else usersTable.sheet.appendRow(rowValues);
      return jsonOut_({ ok: true, user: publicUser_(userRecord) });
    }

    if (action === "deleteUser") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var targetUser = findUserById_(body.userId);
      if (!targetUser) throw new Error("Akun tidak ditemukan.");
      if (String(targetUser.id) === String(actor.id)) throw new Error("Admin tidak dapat menghapus akun yang sedang digunakan.");
      var deleteUsers = userTable_();
      if (targetUser.role === "admin" && deleteUsers.rows.filter(function (row) { return String(row[deleteUsers.headers.indexOf("role")]) === "admin"; }).length < 2) throw new Error("Admin terakhir tidak dapat dihapus.");
      if (targetUser.role === "guru" || targetUser.role === "wali") {
        var students = deleteUsers.rows.map(function (row) { return userFromRow_(deleteUsers.headers, row); }).filter(function (u) { return u.role === "siswa" && (String(u.teacher_id) === String(targetUser.id) || String(u.parent_id) === String(targetUser.id)); });
        if (students.length) throw new Error("Pindahkan relasi siswa sebelum menghapus akun ini.");
      }
      for (var ui = deleteUsers.rows.length - 1; ui >= 0; ui--) {
        if (String(deleteUsers.rows[ui][deleteUsers.headers.indexOf("id")]) === String(targetUser.id)) { deleteUsers.sheet.deleteRow(ui + 2); break; }
      }
      return jsonOut_({ ok: true });
    }

    if (action === "deleteSchedule") {
      if (actor.role !== "admin") throw new Error("FORBIDDEN");
      var deleteSheet = getOrCreateDatabase_().getSheetByName("Schedules");
      var deleteRows = deleteSheet.getDataRange().getValues();
      for (var di = deleteRows.length - 1; di >= 1; di--) {
        if (String(deleteRows[di][0]) === String(body.scheduleId)) { deleteSheet.deleteRow(di + 1); break; }
      }
      return jsonOut_({ ok: true });
    }

    if (action === "saveTajwidProgress") {
      if (actor.role !== "admin" && !(actor.role === "siswa" && String(actor.id) === String(body.studentId)) && !(actor.role === "guru" && canAccessStudent_(actor, body.studentId))) throw new Error("FORBIDDEN");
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

    if (action === "saveSession" || action === "archiveSession") {
      var ss = getOrCreateDatabase_();
      var sheet = ss.getSheetByName("Sessions");
      var s = body.session;
      if (actor.role !== "admin" && !(actor.role === "guru" && String(actor.id) === String(s.teacherId) && canAccessStudent_(actor, s.studentId))) throw new Error("FORBIDDEN");
      var archiveId = action === "archiveSession" ? String(body.archiveId || "") : "";
      if (!s.id || (action === "archiveSession" && !/^[a-f0-9-]{36}$/.test(archiveId))) throw new Error("INVALID_ARCHIVE");
      var files = [];
      if (archiveId) {
        files = [s.fullRecitationAudioUrl, s.summaryAudioUrl, s.proofImageUrl].map(function (value, index) {
          if (!value) return "";
          if (typeof value === "string" && value.indexOf("drive:") === 0) return value.slice(6);
          var match = /^data:((?:audio|image)\/[^;,]+)(?:;[^,]*)?;base64,(.+)$/.exec(value);
          if (!match || match[1].split("/")[0] !== (index === 2 ? "image" : "audio")) throw new Error("INVALID_MEDIA");
          var root = DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
          var parent = getOrCreateSubfolder_(root, index === 2 ? "Bukti_Sesi" : "Rekaman_Audio");
          var folder = getOrCreateSubfolder_(parent, String(s.studentId));
          var name = s.id + "_" + archiveId + ["_full", "_note", "_proof"][index];
          var existing = folder.getFilesByName(name);
          if (existing.hasNext()) return existing.next().getId();
          return folder.createFile(Utilities.newBlob(Utilities.base64Decode(match[2]), match[1], name)).getId();
        });
      }
      var fullAudioCell = "";
      if (Array.isArray(s.audioSegments) && s.audioSegments.length > 0 && !files[0]) {
        fullAudioCell = JSON.stringify(s.audioSegments);
      } else {
        fullAudioCell = files[0] || "";
      }
      var punctOut = {};
      var srcPunct = s.punctuality || {};
      Object.keys(srcPunct).forEach(function (k) { punctOut[k] = srcPunct[k]; });
      if (s.meetingChannel) punctOut.meetingChannel = String(s.meetingChannel);
      var archiveLock = LockService.getScriptLock();
      archiveLock.waitLock(10000);
      try {
        var rows = sheet.getDataRange().getValues();
        var rowNumber = rows.length + 1;
        var old = [];
        for (var ri = rows.length - 1; ri > 0; ri--) {
          if (String(rows[ri][0]) !== String(s.id)) continue;
          old = rows[ri];
          if (String(old[1]) !== String(s.studentId) || String(old[2]) !== String(s.teacherId)) throw new Error("FORBIDDEN");
          rowNumber = ri + 1;
          break;
        }
        var row = [
          s.id,
          s.studentId,
          s.teacherId,
          String(s.date || "").slice(0, 10),
          s.startedAt,
          s.endedAt,
          s.durationSec,
          s.modeType,
          JSON.stringify(punctOut),
          JSON.stringify(s.modules && s.modules.tahsin ? s.modules.tahsin : null),
          JSON.stringify(s.modules && s.modules.tahfidz ? s.modules.tahfidz : null),
          JSON.stringify(s.errorSummary || {}),
          s.teacherNote || "",
          s.nextTarget || "",
          fullAudioCell || old[14] || "",
          files[1] || old[15] || "",
          files[2] || old[16] || "",
          JSON.stringify(s.tajwidOral || null),
          archiveId,
          s.appreciation || ""
        ].map(function (v) { return typeof v === "string" && v.charAt(0) === "=" ? "'" + v : v; });
        sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
        SpreadsheetApp.flush();
        markSessionEnded_(s.id);
        if (typeof PropertiesService !== "undefined") {
          try {
            var liveProps = PropertiesService.getScriptProperties();
            var activeKey = "active-session:" + String(s.studentId);
            var activeJson = liveProps.getProperty(activeKey);
            if (activeJson) {
              var activeRec = JSON.parse(activeJson);
              if (activeRec && activeRec.session && String(activeRec.session.id) === String(s.id)) {
                liveProps.deleteProperty(activeKey);
              }
            }
          } catch (cleanupErr) {}
        }
        return jsonOut_({ ok:true, sessionId:s.id, archiveId:archiveId });
      } finally {
        archiveLock.releaseLock();
      }
    }

    if (action === "saveActiveSession") {
      var liveSession = body.session;
      if (actor.role !== "guru" || !liveSession || !liveSession.id || !liveSession.studentId || String(actor.id) !== String(liveSession.teacherId) || !canAccessStudent_(actor, liveSession.studentId, liveLookup.table)) throw new Error("FORBIDDEN");
      if (isSessionEnded_(liveSession.id)) throw new Error("SESSION_ENDED");
      var saveLiveLock = LockService.getScriptLock();
      saveLiveLock.waitLock(5000);
      try {
        var saveLiveProperties = PropertiesService.getScriptProperties();
        var allProps = saveLiveProperties.getProperties ? saveLiveProperties.getProperties() : {};
        var nowMs = Date.now();
        Object.keys(allProps).forEach(function (k) {
          if (k.indexOf("active-session:") !== 0) return;
          var otherStudentId = k.slice("active-session:".length);
          var rawRec = allProps[k];
          var rec = null;
          try { rec = rawRec ? JSON.parse(rawRec) : null; } catch (err) { rec = null; }
          var recHb = rec ? new Date(rec.teacherHeartbeatAt || rec.updatedAt || 0).getTime() : 0;
          if (!rec || !rec.session || !rec.session.id || isNaN(recHb) || (nowMs - recHb > LIVE_SESSION_TTL_MS) || isSessionEnded_(rec.session.id)) {
            saveLiveProperties.deleteProperty(k);
            return;
          }
          if (otherStudentId !== String(liveSession.studentId) && String(rec.session.teacherId) === String(actor.id)) {
            throw new Error("TEACHER_SESSION_ACTIVE");
          }
          if (otherStudentId === String(liveSession.studentId) && String(rec.session.id) !== String(liveSession.id)) {
            throw new Error(String(rec.session.teacherId) === String(actor.id) ? "SESSION_ALREADY_ACTIVE" : "STUDENT_SESSION_ACTIVE");
          }
        });
        var oldLiveJson = saveLiveProperties.getProperty("active-session:" + liveSession.studentId);
        var oldLiveRecord = oldLiveJson ? JSON.parse(oldLiveJson) : null;
        var retainedEvents = oldLiveRecord && oldLiveRecord.session && String(oldLiveRecord.session.id) === String(liveSession.id)
          ? oldLiveRecord.focusEvents || [] : [];
        var roomId = oldLiveRecord && oldLiveRecord.session.id === liveSession.id && oldLiveRecord.session.teacherId === liveSession.teacherId ? oldLiveRecord.roomId : null;
        var nowIso = new Date().toISOString();
        var liveRecord = { roomId:roomId || Utilities.getUuid(), session:liveSession, focusEvents:retainedEvents, updatedAt:nowIso, teacherHeartbeatAt:nowIso };
        var livePayload = JSON.stringify(liveRecord);
        if (Utilities.newBlob(livePayload).getBytes().length > 8500) throw new Error("Ukuran sesi langsung melebihi batas sinkronisasi.");
        saveLiveProperties.setProperty("active-session:" + liveSession.studentId, livePayload);
        return jsonOut_({ ok: true, updatedAt:liveRecord.updatedAt });
      } finally {
        saveLiveLock.releaseLock();
      }
    }

    if (action === "reportFullscreenExit") {
      if (actor.role !== "siswa" || !body.sessionId || !body.eventId) throw new Error("FORBIDDEN");
      var focusLock = LockService.getScriptLock();
      focusLock.waitLock(5000);
      try {
        var focusProperties = PropertiesService.getScriptProperties();
        var focusKey = "active-session:" + actor.id;
        var focusJson = focusProperties.getProperty(focusKey);
        if (!focusJson) throw new Error("Sesi belajar sudah berakhir.");
        var focusRecord = JSON.parse(focusJson);
        if (!focusRecord.session || String(focusRecord.session.id) !== String(body.sessionId) || String(focusRecord.session.studentId) !== String(actor.id)) throw new Error("Sesi belajar tidak cocok.");
        var focusEvents = focusRecord.focusEvents || [];
        if (!focusEvents.some(function (event) { return String(event.id) === String(body.eventId); })) {
          focusEvents.push({ id:String(body.eventId), type:"fullscreen-exit", at:new Date().toISOString() });
        }
        focusRecord.focusEvents = focusEvents.slice(-30);
        if (!focusRecord.teacherHeartbeatAt) focusRecord.teacherHeartbeatAt = focusRecord.updatedAt;
        focusRecord.updatedAt = new Date().toISOString();
        focusProperties.setProperty(focusKey, JSON.stringify(focusRecord));
        return jsonOut_({ ok:true, eventId:String(body.eventId) });
      } finally {
        focusLock.releaseLock();
      }
    }

    if (action === "clearActiveSession") {
      if ((actor.role !== "guru" && actor.role !== "admin") || !body.studentId) throw new Error("FORBIDDEN");
      if (actor.role === "guru" && (!body.sessionId || !canAccessStudent_(actor, body.studentId))) throw new Error("FORBIDDEN");
      var clearLock = LockService.getScriptLock();
      clearLock.waitLock(5000);
      try {
        if (body.sessionId) markSessionEnded_(body.sessionId);
        var scriptProperties = PropertiesService.getScriptProperties();
        var currentLive = scriptProperties.getProperty("active-session:" + body.studentId);
        if (currentLive) {
          var currentLiveRecord = JSON.parse(currentLive);
          if (actor.role === "admin" || (currentLiveRecord && currentLiveRecord.session && String(currentLiveRecord.session.teacherId) === String(actor.id) && (!body.sessionId || String(currentLiveRecord.session.id) === String(body.sessionId)))) {
            scriptProperties.deleteProperty("active-session:" + body.studentId);
          }
        }
        if (body.sessionId && scriptProperties.getProperties) {
          var allClearProps = scriptProperties.getProperties();
          Object.keys(allClearProps).forEach(function (k) {
            if (k.indexOf("active-session:") !== 0) return;
            var raw = allClearProps[k];
            var rec = null;
            try { rec = raw ? JSON.parse(raw) : null; } catch (err) { rec = null; }
            if (!rec || !rec.session || String(rec.session.id) !== String(body.sessionId)) return;
            if (actor.role === "admin" || String(rec.session.teacherId) === String(actor.id)) {
              scriptProperties.deleteProperty(k);
            }
          });
        }
        return jsonOut_({ ok: true });
      } finally {
        clearLock.releaseLock();
      }
    }

    return jsonOut_({ ok: false, error: "Action POST tidak dikenal: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

// Called only after requireAuth_. Never accept the role or room ID from the client.
function liveToken_(actor, body) {
  if (isSessionEnded_(body.sessionId)) throw Error("SESSION_EXPIRED");
  var props = PropertiesService.getScriptProperties();
  var record = JSON.parse(props.getProperty("active-session:" + body.studentId) || "null");
  var session = record && record.session;
  var now = Date.now();
  if (!session || !record.roomId || session.id !== body.sessionId ||
      String(session.studentId) !== String(body.studentId) ||
      !(Date.parse(record.teacherHeartbeatAt || record.updatedAt) > now - 90000)) throw Error("SESSION_EXPIRED");
  var allowed = actor.role === "guru" && String(actor.id) === String(session.teacherId) ||
                actor.role === "siswa" && String(actor.id) === String(session.studentId);
  var student = findUserById_(session.studentId);
  if (!allowed || !student || student.role !== "siswa" ||
      String(student.teacher_id) !== String(session.teacherId)) throw Error("FORBIDDEN");

  var email = props.getProperty("FIREBASE_CLIENT_EMAIL");
  var key = props.getProperty("FIREBASE_PRIVATE_KEY");
  if (!email || !email.endsWith("@quranic-e-learning.iam.gserviceaccount.com") || !key)
    throw Error("FIREBASE_NOT_CONFIGURED");
  function encode(value) {
    return Utilities.base64EncodeWebSafe(JSON.stringify(value), Utilities.Charset.UTF_8).replace(/=+$/, "");
  }
  var issued = Math.floor(now / 1000);
  var expiresAt = now + 600000;
  var uid = actor.role + "_" + actor.id;
  var payload = encode({alg:"RS256",typ:"JWT"}) + "." + encode({
    iss:email, sub:email, uid:uid, iat:issued, exp:issued + 300,
    aud:"https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    claims:{roomId:record.roomId, roomUntil:expiresAt, lessonRole:actor.role}
  });
  var signature = Utilities.computeRsaSha256Signature(payload, key.replace(/\\n/g, "\n"));
  return {ok:true, uid:uid, roomId:record.roomId, expiresAt:expiresAt,
    token:payload + "." + Utilities.base64EncodeWebSafe(signature).replace(/=+$/, "")};
}

// Run manually in the Apps Script editor. Never expose this via doGet/doPost.
function checkFirebaseSetup() {
  var props = PropertiesService.getScriptProperties();
  var email = props.getProperty("FIREBASE_CLIENT_EMAIL");
  var key = props.getProperty("FIREBASE_PRIVATE_KEY");
  if (!email || !email.endsWith("@quranic-e-learning.iam.gserviceaccount.com"))
    throw Error("Periksa FIREBASE_CLIENT_EMAIL dan proyek akun layanan.");
  if (!key) throw Error("FIREBASE_PRIVATE_KEY belum ada.");
  try {
    var signature = Utilities.computeRsaSha256Signature("quranic-config-check", key.replace(/\\n/g, "\n"));
    if (!signature.length) throw Error();
  } catch (err) {
    throw Error("Format FIREBASE_PRIVATE_KEY tidak valid. Gunakan nilai private_key tanpa tanda kutip.");
  }
  Logger.log("OK 1/2 - Format kunci dan domain akun layanan sesuai.");
  var url = "https://quranic-e-learning-default-rtdb.asia-southeast1.firebasedatabase.app/liveSessions/" +
    Utilities.getUuid() + "/state.json";
  var response = UrlFetchApp.fetch(url, {muteHttpExceptions:true, followRedirects:false});
  var code = response.getResponseCode();
  if (code === 200) throw Error("Akses anonim terbuka. Jangan aktifkan sinkronisasi.");
  if ((code !== 401 && code !== 403) || !/permission denied/i.test(response.getContentText()))
    throw Error("Belum dapat memastikan aturan akses. HTTP " + code);
  Logger.log("OK 2/2 - Database menolak pembacaan anonim. Hak guru dan siswa masih perlu diuji.");
}
