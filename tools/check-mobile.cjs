// Uji lokal dengan Chrome dan playwright-core. Tidak memakai profil peramban pengguna.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PW_CORE || "playwright-core");
const base = "http://127.0.0.1:8890/";
const phone = {width:390, height:844};

async function run(browser) {
  const context = await browser.newContext({viewport:phone, hasTouch:true, isMobile:true});
  const errors = [];
  context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
  await context.route("**/*", r => {
    const url = r.request().url();
    if (!url.startsWith(base)) return r.abort();
    const path = decodeURIComponent(new URL(url).pathname).slice(1) || "index.html";
    if (path.includes("..") || path.includes("\\") || path.includes(":") || path.startsWith("/") ||
        !require("node:fs").existsSync(path)) return r.fulfill({status:404,body:""});
    return r.fulfill({path});
  });
  const p = await context.newPage();
  const state = () => p.evaluate(async () => (await import("/js/store.js")).getState());
  const userIds = {guru:"u_guru_1", siswa:"u_siswa_1", wali:"u_wali_1", admin:"u_admin_1"};
  const setRole = async (page,key,route="dashboard") => page.evaluate(async ({id,route}) => {
    const {updateState} = await import("/js/store.js");
    updateState(st => { st.currentUserId=id; st.authToken=null; st.authUserId=null; st.activeRoute=route; });
  },{id:userIds[key],route});
  const ready = () => p.waitForFunction(() => document.querySelector("#pdf-loading-overlay")?.style.display === "none");
  const tap = selector => p.locator(selector).first().tap();
  const nav = key => tap(`[data-mobile-route="${key}"]`);
  const role = key => setRole(p,key);
  const checkWidth = async () => {
    const {actual, width} = await p.evaluate(() => ({
      actual:document.body.scrollWidth, width:document.documentElement.clientWidth,
    }));
    assert.ok(actual<=width+1, `Lebar halaman ${actual}, lebar layar ${width}`);
  };
  const point = async (x,y) => {
    const b = await p.locator("#book-page-frame").boundingBox();
    return [b.x+b.width*x,b.y+b.height*y];
  };
  const pageNumber = async n => {
    await p.fill("#reader-page-input",String(n));
    await p.press("#reader-page-input","Enter");
    await ready();
  };
  await p.goto(base);
  await p.waitForSelector("input[type=password]");
  assert.equal(await p.locator(".login-reference-list li").count(),7,"Daftar login mencantumkan semua rujukan yang digunakan");
  assert.equal(await p.getByText(/Materi UMMI Jilid/).count(),0,"UMMI tidak ditampilkan pada daftar rujukan login");
  await p.evaluate(async () => {
    const {updateState} = await import("/js/store.js");
    updateState(st => {
      st.users = [
        {id:"u_guru_1",role:"guru",name:"Guru Uji",title:"Pengajar",avatarColor:"teal"},
        {id:"u_siswa_1",role:"siswa",name:"Siswa Uji",className:"Kelas Uji",teacherId:"u_guru_1",parentId:"u_wali_1",avatarColor:"blue",progress:{tahsin:{bookId:"book_ummi_3",bookPage:5,page:9},tahfidz:{bookId:"book_quran",page:545}}},
        {id:"u_wali_1",role:"wali",name:"Wali Uji",childrenIds:["u_siswa_1"]},
        {id:"u_admin_1",role:"admin",name:"Admin Uji"},
      ];
      st.sessions=[]; st.annotations={}; st.activeSession=null; st.authToken=null; st.authUserId=null;
      st.currentUserId="u_guru_1"; st.activeRoute="dashboard";
    });
  });
  const originalGasUrl = (await state()).gasUrl;
  await p.evaluate(async () => {
    const {updateState} = await import("/js/store.js");
    updateState(st => { st.gasUrl=""; });
  });
  await setRole(p,"admin","books");
  assert.equal(await p.locator('[data-book-access="book_quran"]:checked').count(),1);
  assert.equal(await p.locator('[data-book-access="book_ummi_3"]:checked').count(),0,"UMMI nonaktif secara default");
  await p.locator('[data-book-access="book_ummi_3"]').check();
  assert.equal((await state()).studentBookAccess.book_ummi_3,true,"Admin dapat membuka akses UMMI");
  await p.locator('[data-book-access="book_ummi_3"]').uncheck();
  assert.equal((await state()).studentBookAccess.book_ummi_3,false,"Admin dapat menyembunyikan kembali UMMI");
  await role("siswa");
  assert.equal(await p.getByText(/Materi UMMI Jilid/).count(),0,"Siswa hanya melihat buku aktif");
  const illustrations = await p.evaluate(async () => {
    const {material} = await import("/js/material.js");
    const container = document.createElement("div");
    container.innerHTML = Array.from({length:8},(_,i)=>material(i+1)).join("");
    const urls = new Set([...container.querySelectorAll("img")].map(img=>img.src));
    for (const src of urls) {
      const img = new Image();
      img.src = src;
      await img.decode();
    }
    return urls.size;
  });
  assert.equal(illustrations,81,"Semua ilustrasi WebP dapat dibuka di Chrome");
  await p.locator('[data-open-available-book="book_quran"]').click();
  await ready();
  assert.equal(await p.locator("#book-page-frame").count(),1,"PDF dapat dibuka siswa");
  await p.evaluate(async originalGasUrl => {
    const {updateState} = await import("/js/store.js");
    updateState(st => { st.gasUrl=originalGasUrl; });
  },originalGasUrl);
  await role("guru");
  for (const width of [320,390,768,1280]) {
    await p.setViewportSize({width,height:820});
    await checkWidth();
  }
  await p.setViewportSize(phone);
  await tap("[data-start-session=u_siswa_1]");
  await tap("#btn-step1-next");
  await tap("#btn-step2-next");
  await tap("[data-choose-mode=tajwid]");
  assert.deepEqual((await state()).activeSession.selectedModules,["tahsin","tahfidz","tajwid"]);
  await tap("[data-choose-mode=tahsin]");
  assert.deepEqual((await state()).activeSession.selectedModules,["tahfidz","tajwid"]);
  await tap("[data-choose-mode=tahsin]");
  await tap("[data-choose-mode=tahfidz]");
  assert.deepEqual((await state()).activeSession.selectedModules,["tahsin","tajwid"]);
  await tap("[data-choose-mode=tajwid]");
  assert.deepEqual((await state()).activeSession.selectedModules,["tahsin"]);
  await tap("[data-choose-mode=tajwid]");
  await tap("[data-choose-mode=tahfidz]");
  assert.deepEqual((await state()).activeSession.selectedModules,["tahsin","tahfidz","tajwid"]);
  await tap("#btn-step3-next");
  await ready();
  assert.match(await p.locator(".lesson-controls").innerText(),/Tahap 4: Tahsin/);
  await tap("#btn-step4-lock-next");
  await ready();
  assert.match(await p.locator(".lesson-controls").innerText(),/Tahap 5: Tahfidz/);
  await tap("#reader-full");
  await pageNumber(1);
  await tap("[data-tool=dot]");
  await p.touchscreen.tap(...await point(.51,.45));
  assert.equal(await p.locator("#saved-strokes ellipse").count(),1);
  await tap("[data-open=more]");
  await tap("#reader-undo-stroke");
  assert.equal(await p.locator("#saved-strokes ellipse").count(),0);
  await tap("[data-tool=pin]");
  await p.touchscreen.tap(...await point(.5,.55));
  assert.equal(await p.textContent("#pin-sel-count"),"0");
  await tap("[data-tpl]");
  await tap("#pin-save-btn");
  await p.waitForSelector("[data-pin-id]");
  await tap("[data-open=mask]");
  await tap("[data-tool=word]");
  await p.touchscreen.tap(...await point(.65,.41));
  const mask = async n => (await state()).annotations[`u_siswa_1::book_quran::${n}`]?.wordMask;
  assert.equal((await mask(1)).length,1);
  await tap("[data-tool=ayah]");
  await p.touchscreen.tap(...await point(.65,.41));
  assert.equal((await mask(1)).length,4);
  await tap("#reader-zoom-in");
  await tap("#reader-fit");
  await pageNumber(4);
  await tap("#btn-blur-all");
  await tap("#btn-blur-reveal-next");
  await tap("#btn-unblur-all");
  await p.setViewportSize({width:844,height:390});
  await checkWidth();
  await p.setViewportSize(phone);
  await tap("#reader-full");
  await tap(".reader-options summary");
  await p.fill("#reader-search-input","2:255");
  await p.press("#reader-search-input","Enter");
  await ready();
  assert.equal(await p.inputValue("#reader-page-input"),"38");
  await pageNumber(569);
  await tap("#reader-full");
  const student = await context.newPage();
  await student.goto(base);
  await setRole(student,"siswa","live");
  await student.waitForSelector("#student-follow-reader");
  await student.waitForFunction(()=>document.querySelector("#pdf-loading-overlay")?.style.display==="none");
  const visual = await student.evaluate(async()=>{
    const {boardFields,parseBoard}=await import("/js/liveBoard.js");
    const active=(await import("/js/store.js")).getState().activeSession;
    const mount=document.querySelector("#student-follow-reader").reader;
    const board=parseBoard(boardFields(active,{
      strokes:[{tool:"pen",color:"#000",points:[{x:10,y:5},{x:30,y:10}]}],
      pins:[{id:"probe",x:10,y:20,errors:[{category:"jali",templateLabel:"uji"}]}],
      wordMask:[0],blurRegions:[{x:3,y:4,w:10,h:5,blurred:true}]}));
    mount.setBoard(board);
    mount.showDraft(["pen","#000",[[50,100],[90,100]]]);
    const found=["#saved-strokes path","[data-pin-id=probe]","#blur-regions-layer .opaque","#live-stroke-path[d]","#word-layer .opaque"]
      .map(sel=>!!document.querySelector(sel));
    mount.setBoard({...board,visible:false});
    mount.showDraft(["pen","#000",[[50,100],[90,100]]]);
    found.push(...["#saved-strokes path","[data-pin-id=probe]","#blur-regions-layer .opaque","#live-stroke-path[d]","#word-layer .opaque"]
      .map(sel=>!!document.querySelector(sel)));
    mount.setBoard(null);
    return found;
  });
  assert.deepEqual(visual,[true,true,true,true,true,true,false,true,true,true]);
  await student.tap("#btn-enter-student-fullscreen");
  await p.bringToFront();
  await tap("#btn-blur-all");
  await student.waitForSelector("#word-layer .opaque");
  await tap("[data-open=sharing]");
  await tap("[data-share=showAnnotationsOnStudent]");
  await student.waitForFunction(async () => (await import("/js/store.js")).getState().activeSession.showAnnotationsOnStudent === false);
  await student.waitForSelector("#word-layer .opaque");
  await tap("[data-share=showMasksOnStudent]");
  await student.waitForSelector("#word-layer .opaque",{state:"detached"});
  await tap("[data-share=showMasksOnStudent]");
  await student.waitForSelector("#word-layer .opaque");
  await tap("[data-share=showAnnotationsOnStudent]");
  await tap("[data-open=mask]");
  await tap("#btn-unblur-all");
  await student.waitForSelector("#word-layer .opaque",{state:"detached"});
  await tap("#reader-full");
  await tap("#btn-sync-end-from-pdf");
  await tap("#btn-step4-lock-next");
  await student.getByText("Ringkasan Bab 1").waitFor();
  await student.locator(".tj-material").getByText("Catatan Tajwid Sederhana nan Praktis").waitFor();
  await checkWidth();
  await p.locator("[data-rating]").first().selectOption("paham");
  await p.fill(".tj textarea","Latihan lisan");
  await tap("[data-eval]");
  await tap("#btn-step5-next");
  await p.route("**/mock-archive*", route => {
    const body = JSON.parse(route.request().postData() || "{}");
    return route.fulfill({json:{ok:true,sessionId:body.session?.id,archiveId:body.archiveId}});
  });
  await p.evaluate(async () => {
    const st = (await import("/js/store.js")).getState();
    st.gasUrl = location.origin + "/mock-archive";
    st.authUserId = st.currentUserId;
    st.authToken = "test";
  });
  await tap("#btn-stop-session");
  await p.waitForSelector("#btn-stop-session", {state:"detached", timeout:5000}).catch(async error=>{
    console.error(errors,await p.locator("#toast-root").innerText());
    throw error;
  });
  const end = await state();
  assert.equal(end.activeSession,null);
  assert.ok(end.sessions[0].modules.tahfidz.nextPage >= 1);
  assert.ok(!end.sessions[0].nextTarget.includes("570"));
  await student.close();
  await role("wali");
  await nav("performance");
  await p.getByText("Latihan lisan").first().waitFor();
  assert.ok((await p.pdf({format:"A4"})).length>1000);
  await role("admin");
  await nav("schedules");
  await tap("#btn-add-schedule");
  await checkWidth();
  await tap("#sch-cancel");
  await role("siswa");
  await nav("tajwid");
  assert.equal(await p.locator("[data-ch]").count(),8);
  await tap("[data-ch=bab_1]");
  await tap("[data-quiz]");
  await p.evaluate(() => document.querySelectorAll('input[type=radio][value="0"]').forEach(el => el.click()));
  await tap("form button");
  assert.equal((await state()).tajwidProgress.u_siswa_1.chapterQuizzes.bab_1.attempts,1);
  assert.deepEqual(errors,[]);
  console.log("Lulus: akses katalog buku, rujukan login, sesi Tajwid, anotasi, layar penuh, laporan, dan empat peran.");
}

(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
