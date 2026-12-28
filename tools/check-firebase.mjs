import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {firebaseConfig} from "../js/firebaseConfig.js";
const gas={};
vm.runInNewContext(readFileSync("gas-backend/Code.gs","utf8"),gas);
const teacher={id:"g1",role:"guru"},student={id:"s1",teacher_id:"g1",role:"siswa"};
const request={sessionId:"abc",studentId:"s1"};
const record={session:{id:"abc",teacherId:"g1",studentId:"s1"},roomId:"server-room",updatedAt:new Date().toISOString()};
const props={"FIREBASE_CLIENT_EMAIL":"test@quranic-e-learning.iam.gserviceaccount.com","FIREBASE_PRIVATE_KEY":"mock"};
Object.assign(gas,{
  findUserById_:()=>student,
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==="active-session:s1"?JSON.stringify(record):props[k]})},
  Utilities:{base64EncodeWebSafe:s=>Buffer.from(s).toString("base64url"),Charset:{UTF_8:"utf8"},computeRsaSha256Signature:()=>"mock"}
});
assert.equal(new URL(firebaseConfig.databaseURL).hostname,"quranic-e-learning-default-rtdb.asia-southeast1.firebasedatabase.app");
for(const actor of [teacher,student]){
  const grant=gas.liveToken_(actor,{...request,roomId:"ignored",role:"ignored"});
  const body=JSON.parse(Buffer.from(grant.token.split(".")[1],"base64url"));
  assert.equal(body.claims.lessonRole,actor.role);
  assert.equal(body.claims.roomId,record.roomId);
  assert.equal(body.uid,grant.uid);
  assert.equal(body.claims.roomUntil,grant.expiresAt);
}
for(const actor of [{...teacher,id:"g2"},{...student,id:"s2"},{...teacher,role:"wali"}])
  assert.throws(()=>gas.liveToken_(actor,request),/FORBIDDEN/);
assert.throws(()=>gas.liveToken_(teacher,{...request,sessionId:"old"}),/SESSION_EXPIRED/);
student.teacher_id="other";
assert.throws(()=>gas.liveToken_(student,request),/FORBIDDEN/);
student.teacher_id="g1";
record.updatedAt="2001-01-01";
assert.throws(()=>gas.liveToken_(teacher,request),/SESSION_EXPIRED/);
console.log("PASS URL, room binding, roles, reassignment, expired session (mock signer)");
const logs=[];
gas.Logger={log:msg=>logs.push(msg)};
gas.Utilities.getUuid=()=>"test-room";
let status=401;
gas.UrlFetchApp={fetch:(url,options)=>{
  assert.equal(url,firebaseConfig.databaseURL+"/liveSessions/test-room/state.json");
  assert.equal(options.followRedirects,false);
  return {getResponseCode:()=>status,getContentText:()=>'{"error":"Permission denied"}'};
}};
gas.checkFirebaseSetup();
assert.equal(logs.length,2);
status=200;
assert.throws(()=>gas.checkFirebaseSetup(),/anonim terbuka/);
status=404;
assert.throws(()=>gas.checkFirebaseSetup(),/HTTP 404/);
props.FIREBASE_PRIVATE_KEY="";
assert.throws(()=>gas.checkFirebaseSetup(),/belum ada/);
console.log("PASS setup check (simulated denial, public access, wrong endpoint, missing key)");
// Exercise the JS-compatible subset used in these rules, without network access.
// This does not replace compilation and evaluation by the Firebase emulator.
const rules=JSON.parse(readFileSync("firebase/database.rules.json","utf8")).rules;
const room=rules.liveSessions.$session;
const evaluate=(rule,token,extra={})=>vm.runInNewContext(rule,{
  auth:token?{token}:null,$session:"a",now:100,newData:{exists:()=>true},...extra
},{timeout:100});
const grants=[
  [null,false,false],
  [{lessonRole:"guru",roomId:"a",roomUntil:101},true,false],
  [{lessonRole:"siswa",roomId:"a",roomUntil:101},false,true],
  [{lessonRole:"wali",roomId:"a",roomUntil:101},false,false],
  [{lessonRole:"guru",roomId:"b",roomUntil:101},false,false],
  [{lessonRole:"siswa",roomId:"a",roomUntil:100},false,false]
];
for(const [token,isTeacher,isStudent] of grants){
  assert.equal(evaluate(room.state[".read"],token),isTeacher||isStudent);
  assert.equal(evaluate(room.state[".write"],token),isTeacher);
  assert.equal(evaluate(room.ack[".read"],token),isTeacher);
  assert.equal(evaluate(room.ack[".write"],token),isStudent);
}
console.log("PASS 24 access conditions (local simulation only)");

vm.runInNewContext(readFileSync("gas-backend/FirebaseCheck.gs","utf8"),gas);
props.FIREBASE_PRIVATE_KEY="mock";
const probe="probe_test-room";
for (const fail of [false,true]) {
  logs.length=0;
  const deleted=[];
  let deletedRoom=false;
  gas.UrlFetchApp.fetch=(url,options)=>{
    const u=new URL(url);
    const response=(v,code=200)=>({getResponseCode:()=>code,getContentText:()=>JSON.stringify(v)});
    const body=options.payload && JSON.parse(options.payload);
    if(u.pathname.endsWith(":signInWithCustomToken")){
      const claims=JSON.parse(Buffer.from(body.token.split(".")[1],"base64url"));
      assert.equal(claims.claims.roomId,probe);
      return response({idToken:claims.uid});
    }
    if(u.pathname.endsWith(":delete")){deleted.push(body.idToken);return response({});}
    const uid=u.searchParams.get("auth"), teacher=uid==="guru_"+probe;
    if(options.method==="delete"){
      assert.equal(u.pathname,"/liveSessions/"+probe+".json");
      deletedRoom=true;return response(null);
    }
    const denied=()=>response({error:"Permission denied"},401);
    if(!uid || u.pathname.includes("_other/")) return denied();
    if(u.pathname.endsWith("/state.json")){
      if(options.method==="get") return response({page:fail?99:25,revision:1});
      return teacher?response(body):denied();
    }
    if(options.method==="get") return response(1);
    return teacher||body!==1?denied():response(1);
  };
  if(fail) assert.throws(()=>gas.checkFirebaseAccess(),/Halaman tidak cocok/);
  else gas.checkFirebaseAccess();
  assert.equal(deletedRoom,true);
  assert.deepEqual(deleted,["guru_"+probe,"siswa_"+probe]);
  assert.equal(logs.at(-1),"Pembersihan selesai.");
}
console.log("PASS access probe cleanup after success and simulated failure");
for (const [token,isTeacher,isStudent] of grants) {
  for (const name of ["board","draft"]) {
    assert.equal(evaluate(room[name][".read"],token),isStudent);
    assert.equal(evaluate(room[name][".write"],token),isTeacher);
  }
}
console.log("PASS 24 annotation permission conditions (simulation)");
