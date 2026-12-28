import * as boardTools from "../js/liveBoard.js";
﻿import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {liveRoom} from "../js/liveRoom.js";
import {enableFirebaseLive} from "../js/firebaseConfig.js";
assert.equal(enableFirebaseLive,true);
const source=readFileSync("js/firebaseLive.js","utf8").replace(/^import .*$/gm,"").replaceAll("export ","");
const records=new Map(),listeners=new Map();
const snapshot=v=>({val:()=>v});
function put(path,v){records.set(path,v);listeners.get(path)?.(snapshot(v))}
const sdk={
  ref:(_,path)=>path,getDatabase:()=>({}),
  onValue(path,fn){listeners.set(path,fn);fn(snapshot(records.get(path)));return ()=>listeners.delete(path)},
  async update(p,v){put(p,{...records.get(p),...v})},
  async set(p,v){put(p,v)},
  async runTransaction(p,update){const v=update(records.get(p));put(p,v);return {committed:true,snapshot:snapshot(v)}}
};
let page=1,failed=false,board,draft;
const reader={setBoard:v=>board=v,showDraft:v=>draft=v,pageReady:(_,p)=>page===p,setContext:(_,p)=>{page=p}};
function client(role){
  const user={id:role,role}, badge={};
  const state={currentUserId:role,authToken:role,activeSession:{id:"lesson",teacherId:"guru",studentId:"siswa",
    liveViewBookId:"test",liveViewMode:"tahsin",currentStep:4,liveViewPage:1}};
  const deps={...boardTools,updateStateRemote(fn){fn(state);page=state.activeSession.liveViewPage},firebaseConfig:{databaseURL:"mock"},enableFirebaseLive,liveRoom,getState:()=>state,
    document:{querySelector:q=>q==="#page-receipt"?badge:{reader}},
    requestLiveToken:async()=>{if(failed)throw Error("offline");return {roomId:"test",uid:role,token:role,expiresAt:Date.now()+600000}},
    mock:async()=>[{initializeApp(){},deleteApp(){}},{initializeAuth(){},signInWithCustomToken:async()=>({user:{uid:role}})},sdk]};
  const f=Function(...Object.keys(deps),source.replace("load = loadSdk","load = mock")+";return {syncFastPage,preserveFastPage}")(...Object.values(deps));
  return {state,badge,run:()=>f.syncFastPage(state,user,true),preserve:f.preserveFastPage};
}
const teacher=client("guru"),student=client("siswa"), tick=()=>new Promise(r=>setImmediate(r));
try {
  student.run(); teacher.run();await tick();
  assert.match(teacher.badge.textContent,/hlm. 1 .*ms/);
  const pageStart=performance.now();
  teacher.state.activeSession.liveViewPage=2;teacher.run();await tick();
  console.log("Local mock page + receipt (ms)",(performance.now()-pageStart).toFixed(2));
  assert.equal(page,2);
  assert.equal(student.preserve({...student.state.activeSession}).liveViewPage,2);
  teacher.state.activeSession.liveViewPage=1;teacher.run();await tick();
  assert.equal(page,1);
  assert.match(teacher.badge.textContent,/hlm. 1 .*ms/);
  const key="siswa::test::1";
  const data={pins:[{id:"p",x:10,y:20,audioDataUrl:"PRIVATE"}],strokes:[{tool:"pen",color:"#fff",points:[{x:2,y:3}]}],wordMask:[2,4],blurRegions:[]};
  teacher.state.annotations={[key]:data};teacher.run();await tick();
  assert.deepEqual(board.data.wordMask,[2,4]);
  assert.equal(board.data.pins.length,1);
  assert.equal(board.data.strokes[0].points[0].x,2);
  assert.ok(!JSON.stringify(records.get("liveSessions/test/board")).includes("PRIVATE"));
  const penStart=performance.now();
  boardTools.sendPreview("lesson","test",1,["pen","#fff",[[1,1],[2,2]]]);await tick();
  console.log("Local mock preview (ms)",(performance.now()-penStart).toFixed(2));
  assert.equal(draft[0],"pen");
  boardTools.sendPreview("lesson","test",1,null);await tick();
  assert.ok(!draft);
  teacher.state.activeSession.showAnnotationsOnStudent=false;teacher.run();await tick();
  assert.equal(board.data.pins.length,0);
  assert.deepEqual(board.data.wordMask,[2,4]);
  assert.equal(board.data.strokes.length,1);
  teacher.state.activeSession.showInkOnStudent=false;teacher.run();await tick();
  assert.equal(board.data.strokes.length,0);
  assert.deepEqual(board.data.wordMask,[2,4]);
  boardTools.sendPreview("lesson","test",1,["pen","#fff",[[1,1],[2,2]]]);await tick();
  assert.ok(!draft);
  teacher.state.activeSession.showInkOnStudent=true;
  teacher.state.activeSession.showMasksOnStudent=false;teacher.run();await tick();
  assert.equal(board.data.strokes.length,1);
  assert.deepEqual(board.data.wordMask,[]);
  teacher.state.activeSession.showMasksOnStudent=true;teacher.run();await tick();
  assert.deepEqual(board.data.wordMask,[2,4]);
  boardTools.sendPreview("lesson","test",1,["pen","#fff",[[1,1],[2,2]]]);await tick();
  assert.equal(draft[0],"pen");
  teacher.state.activeSession.showAnnotationsOnStudent=true;
  data.strokes=[];data.pins=[];data.wordMask=[];teacher.run();await tick();
  assert.equal(board.data.strokes.length,0);
  for(const step of [5,6,7,8,1,2,3,4]){
    teacher.state.activeSession.currentStep=step;teacher.run();await tick();
    assert.equal(student.state.activeSession.currentStep,step);
    assert.equal(student.preserve({id:"lesson",currentStep:1,pageVersion:1}).currentStep,step);
  }
  console.log("PASS draft, pen, pin, masks, hide, undo, all eight steps");
  const lesson={...student.state.activeSession};
  student.state.activeSession=null;student.run();
  teacher.state.activeSession.currentStep=6;teacher.state.authToken=null;teacher.run();teacher.state.authToken="guru";
  assert.equal(listeners.size,0);
  failed=true;teacher.state.activeSession.currentStep=4;teacher.run();await tick();
  assert.match(teacher.badge.textContent,/via GAS/);
  assert.equal(student.preserve({liveViewPage:9}).liveViewPage,9);
  student.state.activeSession=lesson;student.run();await tick();
  failed=false;
  teacher.state.activeSession.liveViewPage=3;
  const now=Date.now;
  try {
    Date.now=()=>now()+16000;
    student.run();teacher.run();await tick();
    assert.equal(student.state.activeSession.liveViewPage,3);
    assert.match(teacher.badge.textContent,/hlm. 3 .*ms/);
    assert.equal(board.page,3);
    console.log("PASS reconnect after token failure, latest page, board and receipt");
  } finally { Date.now=now; }
  console.log("PASS simulated teacher/student page 1-2-1, stale GAS, receipt, disconnect, fallback");
} finally {
  teacher.state.activeSession=null;teacher.run();student.state.activeSession=null;student.run();
}
