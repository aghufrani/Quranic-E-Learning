const {chromium,devices}=require(process.env.PW_CORE||"playwright-core");
const assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({channel:"chrome"});
 try{
 const page=await b.newPage({...devices["Pixel 7"]});
 const requests=[];
 page.on("pageerror",e=>console.error(e.message));
 page.on("request",r=>{if(r.url().startsWith("http")) requests.push(r.url())});
 await page.goto(require("node:url").pathToFileURL("tools/android-frame.html").href,{timeout:30000});
 const frame=page.frames()[1];
 await frame.waitForSelector("input[type=password]",{timeout:6000});
 const result=await frame.evaluate(async()=>{
   const {material}=await import("local/js/material.js");
   const box=document.createElement("div");
   box.innerHTML=Array.from({length:8},(_,i)=>material(i+1)).join("");
   const urls=new Set([...box.querySelectorAll("img")].map(i=>i.src));
   for(const url of urls){const img=new Image();img.src=url;await img.decode()}
   const pdf=await import("local/pdf");pdf.GlobalWorkerOptions.workerSrc=window.localWorker;
   const doc=await pdf.getDocument({data:await window.localBook("./books/The_Holy_Quran.pdf")}).promise;
   return [self.origin,urls.size,doc.numPages,document.styleSheets.length];
 });
 console.log(result,"external requests",requests.length);
 assert.deepEqual(result,["null",81,569,1]);assert.equal(requests.length,0);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
