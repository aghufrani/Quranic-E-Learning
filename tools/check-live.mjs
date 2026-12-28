import assert from "node:assert/strict";
import { liveRoom } from "../js/liveRoom.js";
import {readFileSync} from "node:fs";
const rules = JSON.parse(readFileSync("firebase/database.rules.json","utf8")).rules;
assert.equal(rules[".write"],false);
const listeners = new Map(), receipts=[];
let view;
const room = liveRoom({
  ref:(_,p)=>p,
  onValue:(p,fn)=>{listeners.set(p,fn);return ()=>listeners.delete(p)},
  runTransaction:(_,fn)=>view=fn(view),
  set:(_,r)=>receipts.push(r)
},"sess_1");
const session={id:"sess_1",liveViewBookId:"test",liveViewPage:2,currentStep:4,liveViewMode:"tahsin",teacherNote:"private"};
const first=room.publish(session);
assert.equal(first.teacherNote,undefined);
assert.throws(()=>room.publish({...session,id:"other"}));
const second=room.publish({...session,liveViewPage:3});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
let release;
const slow=new Promise(resolve=>{release=resolve});
room.follow(v=>v.revision===1?slow:Promise.resolve(),assert.fail);
const send=v=>listeners.get("liveSessions/sess_1/state")({val:()=>v});
send(first); await tick(); send(second); await tick(); release(); send(first); await tick();
assert.deepEqual(receipts,[2]);
room.close();
assert.equal(listeners.size,0);
console.log("PASS data minimization, session ID, stale render, receipt, cleanup");
