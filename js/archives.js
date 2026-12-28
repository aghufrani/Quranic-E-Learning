import { getState, updateStateQuiet } from "./store.js";
import { archiveSession } from "./api.js";
import { showToast } from "./ui.js";

// Separate from the login cache: restoring an account replaces state.sessions.
function transaction(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("quranic-archives", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("pending", {keyPath:"key", autoIncrement:true});
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("pending", mode);
      const request = run(tx.objectStore("pending"));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

function owner() {
  const s = getState();
  return s.authToken && s.authUserId === s.currentUserId &&
    s.users.some(u => u.id === s.currentUserId && u.role === "guru")
    ? JSON.stringify([s.gasUrl.trim(), s.currentUserId]) : null;
}

export async function stageArchive(session) {
  const account = owner();
  if (!account || session.teacherId !== getState().currentUserId) throw Error("Akun guru tidak aktif");
  const item = { account, session: structuredClone(session), archiveId: crypto.randomUUID() };
  await transaction("readwrite", store => store.add(item));
  if (owner() !== account) throw Error("Akun berubah");
}

let timer, running = false, again = false, delay = 5000;
async function drain(account) {
  const items = await transaction("readonly", store => store.getAll());
  const blocked = new Set();
  for (const item of items) {
    if (account !== owner()) return;
    if (account !== item.account || blocked.has(item.session.id)) continue;
    try {
      const result = await archiveSession(item.session, item.archiveId);
      if (!result.ok || result.sessionId !== item.session.id || result.archiveId !== item.archiveId)
        throw Error("Konfirmasi arsip tidak cocok");
      await transaction("readwrite", store => store.delete(item.key));
    } catch {
      blocked.add(item.session.id);
      continue;
    }
    if (account !== owner()) return;
    if (!items.some(next => next.account === account && next.session.id === item.session.id && next.key > item.key)) {
      updateStateQuiet(state => {
        const index = state.sessions.findIndex(s => s.id === item.session.id);
        if (index < 0) state.sessions.unshift(item.session);
        else state.sessions[index] = item.session;
      });
      showToast("Laporan sesi tersimpan di server.");
    }
  }
  if (blocked.size) throw Error("Belum ada konfirmasi server");
}

export async function flushArchives() {
  if (running) { again = true; return; }
  clearTimeout(timer);
  const account = owner();
  if (!account) return;
  running = true;
  try {
    if (navigator.locks) await navigator.locks.request("quranic-archive", () => drain(account));
    else await drain(account);
    delay = 5000;
  } catch (error) {
    if (account === owner()) {
      if (delay === 5000) showToast("Arsip belum terkonfirmasi. Sistem akan mencoba lagi di perangkat ini.");
      timer = setTimeout(flushArchives, delay);
      delay = Math.min(300000, delay * 2);
      console.warn("Arsip tertunda", error.message);
    }
  } finally {
    running = false;
    if (again) { again = false; void flushArchives(); }
  }
}
