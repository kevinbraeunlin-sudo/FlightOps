import {defineConfig} from "vite";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
async function walk(dir,prefix=""){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name;if(e.isDirectory())result.push(...await walk(join(dir,e.name),rel+"/"));else if(rel!=="sw.js")result.push(rel);}return result;}
export default defineConfig({base:"./",build:{target:["es2022","safari15.4"]},plugins:[{name:"flightops-offline",async closeBundle(){const files=(await walk("dist")).sort();const hash=createHash("sha256");for(const f of files){hash.update(f);hash.update(await readFile(join("dist",f)));}const key="flightops-"+hash.digest("hex").slice(0,16);const sw=`
const CACHE=${JSON.stringify(key)};
const ROOT=new URL(self.registration.scope);
const FILES=${JSON.stringify(files.filter(f=>!f.startsWith("infrastructure/")))}.map(f=>new URL(f,ROOT).href);
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
 if(r.mode==="navigate"){
  // The independent recovery page must never fall back to the main app.
  const recovery=u.pathname===new URL("repair.html",ROOT).pathname;
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);
  e.respondWith(fetch(r,{cache:"no-store",signal:ac.signal}).then(response=>{if(!response.ok)throw Error("Navigation failed");return response;}).catch(async()=>{const c=await caches.open(CACHE);return (await c.match(new URL(recovery?"repair.html":"index.html",ROOT).href))||(recovery?new Response("FlightOps recovery is unavailable offline. Connect to the internet and retry.",{headers:{"Content-Type":"text/plain; charset=utf-8"}}):Response.error());}).finally(()=>clearTimeout(timer)));return;
 }
 if(u.pathname.startsWith(new URL("assets/",ROOT).pathname)||FILES.includes(u.href)){
  e.respondWith((async()=>{const c=await caches.open(CACHE);const cached=await c.match(r);if(cached)return cached;try{const response=await fetch(r);if(response.ok)return response;throw Error("Asset unavailable");}catch{const keys=(await caches.keys()).filter(k=>k.startsWith("flightops-")&&k!==CACHE).reverse();for(const k of keys){const previous=await (await caches.open(k)).match(r);if(previous)return previous;}return Response.error();}})());
 }
});
`;await writeFile("dist/sw.js",sw);}}]});
