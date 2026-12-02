import {defineConfig} from "vite";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
async function walk(dir,prefix=""){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name;if(e.isDirectory())result.push(...await walk(join(dir,e.name),rel+"/"));else if(rel!=="sw.js")result.push(rel);}return result;}
export default defineConfig({base:"./",plugins:[{name:"flightops-branding",transformIndexHtml:{order:"pre",handler(html){if(!existsSync("public/branding/flightops-icon-180.png"))return html;return html.replace('<link rel="icon" href="./icon.svg">','<link rel="icon" type="image/png" href="./branding/flightops-favicon.png">').replace('<link rel="apple-touch-icon" href="./icon.svg">','<link rel="apple-touch-icon" sizes="180x180" href="./branding/flightops-icon-180.png">');}}},{name:"flightops-offline",async closeBundle(){const files=(await walk("dist")).sort();const hash=createHash("sha256");for(const f of files){hash.update(f);hash.update(await readFile(join("dist",f)));}const key="flightops-"+hash.digest("hex").slice(0,16);const sw=`
const CACHE=${JSON.stringify(key)};
const ROOT=new URL(self.registration.scope);
const FILES=${JSON.stringify(files)}.map(f=>new URL(f,ROOT).href);
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
 if(r.mode==="navigate"){
  e.respondWith(fetch(r,{cache:"no-store"}).then(response=>{if(!response.ok)throw Error("Navigation failed");return response;}).catch(async()=>{const c=await caches.open(CACHE);return (await c.match(new URL("index.html",ROOT).href))||Response.error();}));return;
 }
 if(u.pathname.startsWith(new URL("assets/",ROOT).pathname)||FILES.includes(u.href)){
  e.respondWith((async()=>{const c=await caches.open(CACHE);const cached=await c.match(r);if(cached)return cached;try{const response=await fetch(r);if(response.ok)return response;throw Error("Asset unavailable");}catch{const keys=(await caches.keys()).filter(k=>k.startsWith("flightops-")&&k!==CACHE).reverse();for(const k of keys){const previous=await (await caches.open(k)).match(r);if(previous)return previous;}return Response.error();}})());
 }
});
`;await writeFile("dist/sw.js",sw);}}]});
