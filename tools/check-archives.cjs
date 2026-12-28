const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { chromium } = require(process.env.PW_CORE || "playwright-core");

async function run() {
  const rows = [[]], files = new Map();
  const gas = {};
  vm.runInNewContext(fs.readFileSync("gas-backend/Code.gs","utf8"), gas);
  const folder = {
    getFilesByName: name => ({hasNext:()=>files.has(name), next:()=>files.get(name)}),
    createFile: name => { files.set(name,{getId:()=>name}); return files.get(name); }
  };
  Object.assign(gas, {
    requireAuth_:()=>({id:"guru1",role:"guru"}), canAccessStudent_:()=>true,
    getOrCreateDatabase_:()=>({ getSheetByName:()=>({
      getDataRange:()=>({getValues:()=>rows}),
      getRange:n=>({setValues:([row])=>{rows[n-1]=row;}})
    })}),
    SpreadsheetApp:{flush(){}}, jsonOut_:v=>v,
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    Utilities:{base64Decode:x=>x,newBlob:(x,m,n)=>n},
    DriveApp:{getFolderById:()=>folder},getOrCreateSubfolder_:()=>folder
  });
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try {
    const page = await browser.newPage();
    let calls=0, mode="lost";
    await page.route("**/*",async route=>{
      const req=route.request(), path=new URL(req.url()).pathname;
      if(path==="/gas"){
        calls++;
        const result=gas.doPost({postData:{contents:req.postData()}});
        if(mode==="lost") return route.abort();
        return route.fulfill({json:mode==="wrong"?{...result,archiveId:"wrong"}:result});
      }
      if(/^\/js\/[a-zA-Z0-9_./-]+\.js$/.test(path) && !path.includes(".."))
        return route.fulfill({path:"."+path,contentType:"text/javascript"});
      return route.fulfill({body:'<div id="toast-root"></div>',contentType:"text/html"});
    });
    await page.goto("http://localhost/");
    const login = id => page.evaluate(async id=>{
      window.a=await import("/js/archives.js");
      const state=(await import("/js/store.js")).getState();
      Object.assign(state,{users:[{id,role:"guru"}],authUserId:id,currentUserId:id,
        authToken:"mock",gasUrl:"http://localhost/gas",sessions:[]});
      window.session={id:"test",teacherId:"guru1",studentId:"s1",teacherNote:"awal",
        proofImageUrl:"data:image/png;base64,QQ==",summaryAudioUrl:"data:audio/webm;codecs=opus;base64,QQ=="};
    },id);
    await login("guru1");
    await page.evaluate(async()=>{await a.stageArchive(session);await a.flushArchives()});
    assert.equal(rows.length,2);
    await page.reload();
    await login("guru2");
    await page.evaluate(()=>a.flushArchives());
    assert.equal(calls,1);
    await login("guru1");
    mode="wrong";
    await page.evaluate(()=>a.flushArchives());
    mode="ok";
    await page.evaluate(()=>a.flushArchives());
    await page.evaluate(()=>a.flushArchives());
    assert.equal(calls,3);
    assert.equal(files.size,2);
    assert.equal(rows.length,2);
    await page.evaluate(async()=>{await a.stageArchive({...session,teacherNote:"revisi"});await a.flushArchives()});
    assert.equal(rows.length,2);
    assert.equal(rows[1][12],"revisi");
    console.log("PASS lost response, reload, account isolation, mismatched receipt, media retry, session edit");
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
