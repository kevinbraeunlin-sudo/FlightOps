import {IMAGE_PATHS} from "./liveryCatalog.js";
import {AIRCRAFT_ICON_PATHS} from "./aircraftIcons.js";
import {GROUND_VEHICLE_ICON_PATHS} from "./groundVehicles.js";
import {resolveImportImagePath,imageEntryLimit} from "./imageImportPaths.js";
const dbName="flightops-livery-images",store="images";
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>r.result.createObjectStore(store);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function read(path){const db=await database();try{return await new Promise((resolve,reject)=>{const s=db.transaction(store).objectStore(store),r=path?s.get(path):s.count();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export const readLiveryImage=path=>read(path);
async function countPaths(paths){const db=await database();try{return await new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).getAllKeys();r.onsuccess=()=>resolve(r.result.filter(p=>paths.has(p)).length);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export const localLiveryCount=()=>countPaths(IMAGE_PATHS);
export const localAircraftIconCount=()=>countPaths(AIRCRAFT_ICON_PATHS);
export const localGroundVehicleIconCount=()=>countPaths(GROUND_VEHICLE_ICON_PATHS);
// Pure ZIP decoding is separately testable without IndexedDB.
export async function readImageZip(file,kind="livery"){
 if(!["aircraft","livery","ground"].includes(kind))throw Error("Invalid image import type");
 const entryLimit=imageEntryLimit(kind);
 if(file.size>35*1024*1024||file.size<22)throw Error("Invalid ZIP size");const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
 let end=bytes.length-22;while(end>=Math.max(0,bytes.length-65557)&&u32(end)!==0x06054b50)end--;
 if(end<0||u32(end)!==0x06054b50)throw Error("Invalid ZIP");
 let pos=u32(end+16);const entries=u16(end+10),out=new Map();if(entries>2000)throw Error("Too many entries");
 for(let i=0;i<entries;i++){
  if(u32(pos)!==0x02014b50)throw Error("Invalid ZIP directory");
  const flags=u16(pos+8),method=u16(pos+10),size=u32(pos+20),rawSize=u32(pos+24),n=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),offset=u32(pos+42);
  const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+n));pos+=46+n+extra+comment;
  const path=resolveImportImagePath(name,kind);if(!path)continue;
  if(flags&1||rawSize>entryLimit||size>entryLimit||u32(offset)!==0x04034b50)throw Error("Invalid PNG entry");
  const start=offset+30+u16(offset+26)+u16(offset+28);if(start+size>bytes.length)throw Error("Truncated entry");
  let png=bytes.slice(start,start+size);
  if(method===8){const reader=new Blob([png]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),chunks=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>rawSize){await reader.cancel();throw Error("Invalid expanded size");}chunks.push(value);}png=new Uint8Array(total);let at=0;for(const c of chunks){png.set(c,at);at+=c.length;}}
  else if(method!==0)throw Error("Unsupported compression");
  if(png.length!==rawSize||png.length<24||![137,80,78,71,13,10,26,10].every((n,i)=>png[i]===n))throw Error("Invalid PNG data");
  const header=new DataView(png.buffer,png.byteOffset,png.byteLength),width=header.getUint32(16),height=header.getUint32(20);
  if(!width||!height||width>4096||height>4096||width*height>8*1024*1024)throw Error("PNG dimensions outside supported range");
  out.set(path,new Blob([png],{type:"image/png"}));
 }
 if(!out.size)throw Error(kind==="ground"?"No recognized ground vehicle icons. Use registered tug PNG filenames such as schopf_f59.png.":kind==="aircraft"?"No recognized map icons. Use ICAO filenames such as B733.png or model filenames such as A340-600.png and A321XLR.png.":"No recognized livery images. Use images/<type>/<livery>.png; map icons belong in the aircraft icon importer.");
 return out;
}
export async function importLiveryZip(file,kind="livery"){
 const out=await readImageZip(file,kind);
 const db=await database();try{await new Promise((resolve,reject)=>{const tx=db.transaction(store,"readwrite");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);for(const [path,blob] of out)tx.objectStore(store).put(blob,path);});}finally{db.close();}
 window.dispatchEvent(new Event("flightops-liveries"));return out.size;
}
