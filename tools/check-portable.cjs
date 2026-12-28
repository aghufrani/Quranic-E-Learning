const {chromium}=require(process.env.PW_CORE || "playwright-core");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({channel:"chrome"});
 try{
 for(const file of process.argv.slice(2)){
 const p=await b.newPage();
 p.on("pageerror",e=>console.error(e.message));
 p.on("console",m=>{if(m.type()==="error")console.log(m.text().slice(0,240))});
 await p.goto(pathToFileURL(file).href,{waitUntil:"domcontentloaded"});
 await p.waitForSelector("input[type=password]",{timeout:5000});
 console.log("PASS login",file);
 const pages=await p.evaluate(async()=>{
 const pdf=await import("local/pdf");
 pdf.GlobalWorkerOptions.workerSrc=window.localWorker;
 const doc=await pdf.getDocument({data:await window.localBook("./books/The_Holy_Quran.pdf")}).promise;
 const first=await doc.getPage(1);
 const canvas=document.createElement("canvas");
 await first.render({canvasContext:canvas.getContext("2d"),viewport:first.getViewport({scale:0.5})}).promise;
 const {pageWords}=await import("local/js/mushafMask.js");
 return [doc.numPages,(await pageWords(doc,1)).length]
 });
 assert.equal(pages[0],569);assert.ok(pages[1]>0);
 console.log("PASS PDF and mask",pages);await p.close();
 }
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
