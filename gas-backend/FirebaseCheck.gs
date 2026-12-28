// Editor only. No web app endpoint. Synthetic identities and room.
function probeGrant_(room, role) {
  var props = PropertiesService.getScriptProperties();
  var now = Date.now(), actor = {role:role,id:room}, record = {roomId:room};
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


function checkFirebaseAccess() {
  var authBase = "https://identitytoolkit.googleapis.com/v1/accounts:";
  var key = "AIzaSyAD6YhLxcrZjKoCkXJ5Wb6IpY9oDXA1m-8";
  var base = "https://quranic-e-learning-default-rtdb.asia-southeast1.firebasedatabase.app/liveSessions/";
  var room = "probe_" + Utilities.getUuid();
  var guru, siswa, touched = false;
  function request(label, url, method, payload, deny) {
    var options = {method:method, muteHttpExceptions:true, followRedirects:false};
    if (payload !== undefined) {
      options.contentType = "application/json";
      options.payload = JSON.stringify(payload);
    }
    var res;
    try { res = UrlFetchApp.fetch(url, options); }
    catch (e) { throw Error(label + " - gagal menghubungi server"); }
    var status = res.getResponseCode(), data;
    try { data = JSON.parse(res.getContentText()); } catch (e) { data = null; }
    if (deny) {
      if ((status === 401 || status === 403) && data && /permission denied/i.test(data.error)) return;
      throw Error(label + " - seharusnya ditolak, HTTP " + status);
    }
    if (status !== 200) {
      var message = data && data.error && data.error.message || "";
      var reason = String(message).match(/^[A-Z_]{3,60}/);
      throw Error(label + " - HTTP " + status + (reason ? " " + reason[0] : ""));
    }
    return data;
  }
  function auth(action, body) {
    return request(action, authBase + action + "?key=" + key, "post", body);
  }
  function login(role) {
    var grant = probeGrant_(room, role);
    var result = auth("signInWithCustomToken", {token:grant.token,returnSecureToken:true});
    if (!result || !result.idToken) throw Error("Token login tidak tersedia");
    return result.idToken;
  }
  function db(label, token, path, method, value, deny) {
    return request(label, base + path + ".json" + (token ? "?auth=" + encodeURIComponent(token) : ""), method, value, deny);
  }
  var state = room + "/state", ack = room + "/ack";
  var view = {pageVersion:1, revision:1, page:25, currentStep:4, bookId:"test", mode:"tahsin"};
  var pending = [];
  try {
    guru = login("guru");
    siswa = login("siswa");
    Logger.log("OK 1/4 - Login guru dan siswa uji.");
    db("Anonim", null, state, "get", undefined, true);
    db("Ruang lain", siswa, room + "_other/state", "get", undefined, true);
    Logger.log("OK 2/4 - Akses anonim dan lintas ruang ditolak.");
    touched = true;
    db("Guru menulis halaman", guru, state, "put", view);
    var read = db("Siswa membaca halaman", siswa, state, "get");
    if (!read || read.page !== 25 || read.revision !== 1) throw Error("Halaman tidak cocok.");
    Logger.log("OK 3/4 - Halaman 25 diterima siswa uji.");
    view.page = 26; view.revision = 2; view.pageVersion = 2;
    db("Siswa mengganti halaman", siswa, state, "put", view, true);
    db("Guru mengaku sebagai siswa", guru, ack, "put", 1, true);
    db("Konfirmasi kedaluwarsa", siswa, ack, "put", 2, true);
    db("Siswa mengonfirmasi", siswa, ack, "put", 1);
    if (db("Guru membaca konfirmasi", guru, ack, "get") !== 1) throw Error("Konfirmasi tidak cocok.");
    Logger.log("OK 4/4 - Batas peran dan konfirmasi halaman sesuai.");
  } finally {
    if (touched) {
      try { db("Pembersihan", guru, room, "delete"); }
      catch (e) { pending.push("liveSessions/" + room); }
    }
    [guru, siswa].forEach(function (token, i) {
      if (!token) return;
      try { auth("delete", {idToken:token}); }
      catch (e) { pending.push((i ? "siswa_" : "guru_") + room); }
    });
    if (pending.length) Logger.log("Periksa sisa data uji: " + pending.join(", "));
    else Logger.log("Pembersihan selesai.");
  }
}
