// Prototype for an authenticated, server-provisioned room. No SDK loaded at startup.
export function liveRoom({db, ref, onValue, runTransaction, set, update}, sessionId, lessonId = sessionId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(sessionId)) throw Error("ID sesi tidak valid");
  const path = "liveSessions/" + sessionId;
  const board = ref(db, path + "/board");
  const draft = ref(db, path + "/draft");
  const state = ref(db, path + "/state");
  const ack = ref(db, path + "/ack");
  let latest = 0, stopped = false;
  const listeners = [];
  return {
    patchBoard(delta) { return stopped ? Promise.resolve() : update(board,delta); },
    preview(value) { return stopped ? Promise.resolve() : set(draft,value); },
    watchBoard(handle,draw,onError) {
      for (const [target,cb] of [[board,handle],[draft,draw]]) {
        listeners.push(onValue(target,snap=>{if (!stopped) cb(snap.val());},onError));
      }
    },
    publish(session) {
      if (stopped || session.id !== lessonId) throw Error("Sesi tidak cocok");
      const view = {pageVersion:session.pageVersion || Date.now(), bookId:session.liveViewBookId, page:session.liveViewPage,
        mode:session.liveViewMode, currentStep:session.currentStep};
      return runTransaction(state, previous => stopped || previous?.pageVersion > view.pageVersion ? undefined :
        {...view, revision:(previous?.revision || 0) + 1}, {applyLocally:false});
    },
    follow(render, onError) {
      if (stopped) throw Error("Sesi ditutup");
      listeners.push(onValue(state, snapshot => {
        const view = snapshot.val();
        if (stopped || !view || view.revision <= latest) return;
        latest = view.revision;
        const current = () => !stopped && latest === view.revision;
        Promise.resolve().then(() => current() && render(view, current))
          .then(rendered => rendered !== false && current() && set(ack, view.revision))
          .catch(error => { if (current()) { latest = 0; onError(error); } });
      }, onError));
    },
    watchAck(handle, onError) {
      if (stopped) throw Error("Sesi ditutup");
      listeners.push(onValue(ack, snapshot => { if (!stopped) handle(snapshot.val()); }, onError));
    },
    close() {
      stopped = true;
      for (const unsubscribe of listeners.splice(0)) unsubscribe();
    }
  };
}
