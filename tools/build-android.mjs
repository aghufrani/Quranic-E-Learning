import fs from "node:fs";
import "./build-portable.mjs";

// Android document providers can grant Chrome access to only the selected HTML.
// Keep binary data inert until requested and decode one resource at a time.
const read=p=>fs.readFileSync(p,"utf8");
const out="Quranic-Android";
fs.mkdirSync(out,{recursive:true});
const template=read("index.html");
const css=["styles","mobile"].map(n=>read("css/"+n+".css")).join("\n");
const head=template.slice(0,template.indexOf("  <script>"))
  .replace(/  <link rel="preconnect"[\s\S]*?  <link rel="stylesheet" href=".\/css\/mobile.css" \/>/,()=>"<style>"+css+"</style>");
const start=read("portable/start.js")
  .replace('window.bookBytes=Object.create(null);','')
  .replace(/  window\.localBook=src=>[\s\S]*?  import\("local\/js\/app.js"\)/,'  import("local/js/app.js")')
  .replaceAll("</script","<\\/script");
if(start.includes("document.createElement(\"script\");\n    script.src=books"))throw Error("External book dependency");
function setup(){
  window.loadFailed=err=>{
    console.error(err);
    document.getElementById("app").textContent="Aplikasi gagal dimuat. Buka berkas lengkap dengan Chrome terbaru. "+String(err?.message||"").slice(0,140);
  };
  const loaded=new Promise(resolve=>document.addEventListener("DOMContentLoaded",resolve,{once:true}));
  function bytes(key){
    const node=document.getElementById(key);
    if(!node)throw Error("Aset tidak ditemukan: "+key);
    const encoded=node.textContent;
    const size=encoded.length/4*3-(encoded.endsWith("==")?2:encoded.endsWith("=")?1:0);
    const data=new Uint8Array(size);
    for(let i=0,pos=0;i<encoded.length;i+=65536){
      const part=atob(encoded.slice(i,i+65536));
      for(let j=0;j<part.length;j++)data[pos++]=part.charCodeAt(j);
    }
    return data;
  }
  window.localBook=async src=>{await loaded;return bytes(src)};
  const images=new Map();
  window.localIllustration=src=>{
    if(!images.has(src))images.set(src,URL.createObjectURL(new Blob([bytes(src)],{type:"image/webp"})));
    return images.get(src);
  };
}
const code=start.replace('    imports[key]=URL.createObjectURL(new Blob([source]', '    const body=key==="local/js/material.js"?source.replace(\'./books/modul/${book}${page}.webp\',\'${window.localIllustration(book+page+".webp")}\'):source;\n    imports[key]=URL.createObjectURL(new Blob([body]');
if(!code.includes('const body=key'))throw Error("Missing inline images");
const stream=fs.createWriteStream(out+"/index.html");
stream.write(head+"<script>("+setup.toString()+")();\n"+code+"</script>\n");
for(const f of fs.readdirSync("books/modul").filter(f=>f.endsWith(".webp"))){
  stream.write('<script type="application/octet-stream" id="'+f+'">'+fs.readFileSync("books/modul/"+f,"base64")+'</script>\n');
}
for(const f of fs.readdirSync("portable").filter(f=>f.endsWith(".pdf.js"))){
  const path="./books/"+f.slice(0,-3);
  stream.write('<script type="application/octet-stream" id="'+path+'">'+fs.readFileSync(path,"base64")+'</script>\n');
}
stream.end("</body></html>");
