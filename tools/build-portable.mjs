import fs from "node:fs";
import path from "node:path";

// Classic scripts can be loaded from a local folder. Resolve their bundled
// ES modules through an import map, preserving a single shared store.
fs.mkdirSync("portable",{recursive:true});
const modules={};
for (const entry of fs.readdirSync("js",{recursive:true})) {
  const name="js/"+entry.replaceAll("\\","/");
  if(!name.endsWith(".js"))continue;
  const src=fs.readFileSync(name,"utf8")
    .replace(/(\bfrom\s+["'])(\.\.?\/[^"']+)(["'])/g,(_,prefix,p,suffix)=>
      prefix+"local/"+path.posix.join(path.posix.dirname(name),p.split("?")[0])+suffix)
    .replace("./mushaf/pages-$","local/js/mushaf/pages-$")
    .replace('import("../vendor/pdfjs/pdf.min.mjs")','import("local/pdf")')
    .replace('new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href','window.localWorker')
    .replace('pdfjsLib.getDocument({ url: book.localPdfPath })','pdfjsLib.getDocument({ data: await window.localBook(book.localPdfPath) })');
  modules["local/"+name]=src;
}
modules["local/pdf"]=fs.readFileSync("vendor/pdfjs/pdf.min.mjs","utf8");
modules["local/worker"]=fs.readFileSync("vendor/pdfjs/pdf.worker.min.mjs","utf8");
const books={};
for(const file of fs.readdirSync("books").filter(f=>f.endsWith(".pdf") && !["Makhraj.pdf","Tajwid.pdf"].includes(f))){
  const src="./books/"+file;
  books[src]="./portable/"+file+".js";
  fs.writeFileSync(books[src],"window.bookBytes["+JSON.stringify(src)+"]='"+fs.readFileSync(src).toString("base64")+"';");
}
function boot(modules,books){
  const imports={};
  for(const [key,source] of Object.entries(modules)) {
    imports[key]=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
  }
  window.localWorker=imports["local/worker"];
  const map=document.createElement("script");
  map.type="importmap";
  map.textContent=JSON.stringify({imports});
  document.head.append(map);
  window.bookBytes=Object.create(null);
  window.localBook=src=>new Promise((resolve,reject)=>{
    if(!Object.hasOwn(books,src))return reject(Error("Buku tidak tersedia"));
    const script=document.createElement("script");
    script.src=books[src];
    script.onerror=()=>{script.remove();reject(Error("File buku tidak ditemukan"));};
    script.onload=()=>{
      try{
        const raw=atob(window.bookBytes[src]);
        const data=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i);
        resolve(data);
      }catch(error){reject(error)}
      finally{delete window.bookBytes[src];script.remove()}
    };
    document.head.append(script);
  });
  import("local/js/app.js").catch(window.loadFailed);
}
fs.writeFileSync("portable/start.js","("+boot.toString()+")("+JSON.stringify(modules)+","+JSON.stringify(books)+");");
