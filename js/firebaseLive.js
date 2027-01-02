import { firebaseConfig, enableFirebaseLive } from "./firebaseConfig.js";
import { liveRoom } from "./liveRoom.js";
import { boardFields, parseBoard, boardMatches, setPreviewSender } from "./liveBoard.js";
import { getState, updateStateRemote } from "./store.js";
import { requestLiveToken } from "./api.js";

async function loadSdk() {
  const base = "https://www.gstatic.com/firebasejs/13.5.1/";
  return Promise.all(["app","auth","database"].map(name => import(base + "firebase-" + name + ".js")));
}

let sequence = 0;
export async function connectLive(session, load = loadSdk) {
  if (!enableFirebaseLive || !firebaseConfig.databaseURL) return null;
  const {authToken, currentUserId} = getState();
  const valid = () => authToken && authToken === getState().authToken &&
    currentUserId === getState().currentUserId && session.id === getState().activeSession?.id;
  if (!valid()) return null;
  const [appSdk, authSdk, dbSdk] = await load();
  if (!valid()) return null;
  const grant = await requestLiveToken(session);
  if (!valid() || !grant.token || !grant.roomId) return null;
  const app = appSdk.initializeApp(firebaseConfig, "lesson-" + (++sequence));
  let room;
  const close = async () => {
    room?.close();
    await appSdk.deleteApp(app);
  };
  try {
    const auth = authSdk.initializeAuth(app, {persistence:authSdk.inMemoryPersistence});
    const login = await authSdk.signInWithCustomToken(auth, grant.token);
    if (!valid() || login.user.uid !== grant.uid) throw Error("Akun sesi berubah");
    room = liveRoom({...dbSdk, db:dbSdk.getDatabase(app)}, grant.roomId, session.id);
    return {...room, close, expiresAt:grant.expiresAt};
  } catch (error) {
    await close();
    throw error;
  }
}

// GAS supplies enrollment, recovery, detailed lesson data and permanent archives.
let channel = null;
const reader = () => document.querySelector("#student-follow-reader")?.reader;
const reading = step => step===4 || step===5;

function applyBoard(c) {
  if (channel!==c) return;
  const a=getState().activeSession;
  if (boardMatches(c.board,a)) reader()?.setBoard?.(c.board);
  else if (c.board && a && c.board.revision < a.boardRevision) reader()?.setBoard?.(null);
}

function syncBoard(c,state) {
  const s=state.activeSession;
  if (!c.room || c.noBoard || !s) return;
  const data=reading(s.currentStep) ? state.annotations?.[s.studentId+"::"+s.liveViewBookId+"::"+s.liveViewPage] : null;
  const fields=boardFields(s,data);
  const patch=Object.fromEntries(Object.entries(fields).filter(([k,v])=>c.sent?.[k]!==v));
  if (!Object.keys(patch).length) return;
  s.boardRevision=Math.max(Date.now(),(s.boardRevision||0)+1);
  const context=JSON.parse(fields.context);
  context[7]=s.boardRevision;
  patch.context=JSON.stringify(context);
  c.sent=fields;
  c.room.patchBoard(patch).catch(()=>{
    if(channel!==c) return;
    c.sent=null;
    c.noBoard=true;
    receipt(c);
  });
}

function applyView(session,v) {
  Object.assign(session,{pageVersion:v.pageVersion,currentStep:v.currentStep,
    liveViewBookId:v.bookId,liveViewPage:v.page,liveViewMode:v.mode});
  if (reading(v.currentStep)) session.activeModule=v.mode;
  return session;
}

function receipt(c) {
  const badge = document.querySelector("#page-receipt");
  if (!badge || channel !== c) return;
  const confirmed = c.revision && c.revision === c.ack;
  if (confirmed && c.elapsed == null) c.elapsed = Math.round(performance.now() - c.started);
  badge.hidden = false;
  badge.className = "badge " + (confirmed ? "badge-success" : "badge-neutral");
  badge.textContent = confirmed ? "Perangkat siswa memuat hlm. " + c.page + " / " + c.elapsed + " ms"
    : c.waitUntil ? "Halaman via GAS" : "Menunggu konfirmasi hlm. " + c.page;
  if (!reading(c.step)) badge.textContent = confirmed ? "Tahap " + c.step + " diterima / " + c.elapsed + " ms" : "Mengirim tahap " + c.step;
  if (c.waitUntil) badge.textContent="Sesi via GAS";
  else if (c.noBoard) badge.textContent+=" / Anotasi via GAS";
  badge.title = "Durasi hingga perangkat siswa mengonfirmasi halaman selesai dimuat, termasuk perjalanan balik.";
}

async function publishPage(c, session) {
  const key = c.key;
  const result = await c.room.publish(session);
  if (channel !== c || c.key !== key) return;
  if (!result.committed) throw Error("Versi halaman berubah");
  c.revision = result.snapshot.val().revision;
  receipt(c);
}
function stopLive() {
  const old = channel;
  channel = null;
  const badge = document.querySelector("#page-receipt");
  if (badge) badge.hidden = true;
  if (!old) return;
  clearTimeout(old.timer);
  clearTimeout(old.draftTimer);
  setPreviewSender(null);
  if (old.board) reader()?.setBoard?.(null);
  old.room?.close().catch(() => {});
}

export function syncFastPage(state, user, ready = false) {
  if (!enableFirebaseLive || !firebaseConfig.databaseURL) return;
  const s = state.activeSession;
  const teacher = user?.role === "guru";
  if (!state.authToken || !s || !(teacher ? user.id === s.teacherId :
      user?.role === "siswa" && user.id === s.studentId)) return stopLive();
  if (channel && (channel.id !== s.id || channel.token !== state.authToken)) stopLive();
  if (!channel) channel = {id:s.id,token:state.authToken};
  const c = channel;
  const viewKey = JSON.stringify([s.liveViewBookId,s.liveViewMode,s.currentStep,s.liveViewPage]);
  if (teacher && c.key !== viewKey) {
    c.key = viewKey;
    c.page = s.liveViewPage;
    c.step = s.currentStep;
    c.revision = null;
    c.elapsed = null;
    c.started = performance.now();
    s.pageVersion = Math.max(Date.now(), (s.pageVersion || 0) + 1);
    if (c.room) publishPage(c,s).catch(retry);
  }
  if (teacher) { syncBoard(c,state); receipt(c); }
  else if (c.room) applyBoard(c);
  function retry() {
    if (channel !== c) return;
    stopLive();
    channel = {id:c.id, token:c.token, waitUntil:Date.now()+15000};
    if (teacher) receipt(channel);
  }
  if (c.room || c.starting || Date.now() < c.waitUntil || (teacher && !ready)) return;
  c.starting = true;
  c.waitUntil = 0;
  c.timer = setTimeout(retry, 20000);
  connectLive(s).then(room => {
    if (!room) return retry();
    if (channel !== c) return room.close();
    clearTimeout(c.timer);
    c.room = room;
    c.timer = setTimeout(() => { if (channel === c) stopLive(); }, Math.max(0,room.expiresAt-Date.now()-60000));
    if (teacher) {
      syncBoard(c,getState());
      setPreviewSender((id,book,page,stroke)=>{
        const active=getState().activeSession;
        if (channel!==c || c.noBoard || active?.id!==id || active.liveViewBookId!==book ||
            active.liveViewPage!==page || (stroke && stroke[0]!=="pointer" && active.showInkOnStudent===false)) return;
        room.preview(stroke?JSON.stringify([active.pageVersion,Date.now(),stroke]):null).catch(()=>{});
      });
      room.watchAck(value => { c.ack = value; receipt(c); }, retry);
      return publishPage(c, getState().activeSession);
    }
    room.watchBoard(raw=>{
      if (channel!==c || !raw) return;
      try { c.board=parseBoard(raw); applyBoard(c); }
      catch { reader()?.setBoard?.(null); }
    },raw=>{
      if (channel!==c) return;
      clearTimeout(c.draftTimer);
      try {
        const [version,,stroke]=raw?JSON.parse(raw):[];
        reader()?.showDraft?.(version===getState().activeSession?.pageVersion?stroke:null);
        if (raw) c.draftTimer=setTimeout(()=>reader()?.showDraft?.(null),1200);
      } catch { reader()?.showDraft?.(null); }
    },()=>{ if(channel===c) { c.board=null; reader()?.setBoard?.(null); } });
    room.follow(async (view, current) => {
      const a=getState().activeSession;
      if (!current() || channel !== c || !a || a.id !== c.id || view.pageVersion < (a.pageVersion || 0)) return false;
      c.view = view;
      if (a.currentStep!==view.currentStep || a.liveViewBookId!==view.bookId ||
          a.liveViewMode!==view.mode || a.liveViewPage!==view.page) {
        updateStateRemote(state=>applyView(state.activeSession,view));
      } else a.pageVersion=view.pageVersion;
      if (!reading(view.currentStep)) return true;
      const reader = document.querySelector("#student-follow-reader")?.reader;
      if (!reader) return false;
      applyBoard(c);
      for (let i=0; i<100 && current() && channel === c; i++) {
        if (reader.pageReady(view.bookId,view.page)) return true;
        await new Promise(resolve=>setTimeout(resolve,80));
      }
      return false;
    }, retry);
  }).catch(retry);
}

export function preserveFastPage(remote) {
  const v = channel?.view;
  if (v && remote && remote.id === channel.id && v.pageVersion > (remote.pageVersion || 0)) applyView(remote,v);
  return remote;
}
