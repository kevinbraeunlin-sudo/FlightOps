import {defineConfig} from "vite";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
async function walk(dir,prefix=""){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name;if(e.isDirectory())result.push(...await walk(join(dir,e.name),rel+"/"));else if(rel!=="sw.js")result.push(rel);}return result;}
export default defineConfig({base:"./",plugins:[{name:"flightops-offline",async closeBundle(){const files=(await walk("dist")).sort();const hash=createHash("sha256");for(const f of files){hash.update(f);hash.update(await readFile(join("dist",f)));}const key="flightops-"+hash.digest("hex").slice(0,16);const sw=`
const CACHE=${JSON.stringify(key)};
const ROOT=new URL(self.registration.scope);
const FILES=${JSON.stringify(files)}.map(f=>new URL(f,ROOT).href);
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("flightops-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;if(r.mode==="navigate"){e.respondWith(caches.open(CACHE).then(c=>c.match(new URL("index.html",ROOT).href)).then(x=>x||fetch(r)));return;}if(FILES.includes(u.href))e.respondWith(caches.open(CACHE).then(c=>c.match(r)).then(x=>x||fetch(r)));});
`;await writeFile("dist/sw.js",sw);}}]});
