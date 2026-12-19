import test from "node:test";
import assert from "node:assert/strict";
import {deflateRawSync} from "node:zlib";
import {readImageZip} from "../src/liveryImages.js";
// Valid 1x1 PNG; ZIP fixture uses the same local/central records as the importer.
const PNG=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL5sAAAAASUVORK5CYII=","base64");
function zip(entries,method=8){
 const local=[],central=[];let offset=0;
 for(const [name,raw] of entries){
  const n=Buffer.from(name),payload=method===8?deflateRawSync(raw):raw;
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(method,8);h.writeUInt32LE(payload.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  local.push(h,n,payload);central.push(c,n);offset+=h.length+n.length+payload.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return new Blob([...local,directory,end]);
}
test("root 737 PNG ZIP decodes all seven canonical icon paths",async()=>{
 const names=Array.from({length:7},(_,i)=>"B73"+(i+3)+".png");
 const archive=zip(names.map(n=>[n,PNG]));
 const out=await readImageZip(archive,"aircraft");
 assert.deepEqual([...out.keys()],names.map(n=>"aircraft-icons/"+n));
 for(const b of out.values())assert.deepEqual(Buffer.from(await b.arrayBuffer()),PNG);
 await assert.rejects(readImageZip(archive,"livery"),/map icons belong/);
});
test("canonical Airbus and Boeing livery ZIP paths remain compatible",async()=>{
 const names=["aircraft-icons/A388.png","package/aircraft-icons/B738.png"];
 assert.deepEqual([...((await readImageZip(zip(names.map(n=>[n,PNG]),0),"aircraft")).keys())],["aircraft-icons/A388.png","aircraft-icons/B738.png"]);
 const liveries=await readImageZip(zip([["images/B738/aeromexico.png",PNG],["images/A359/lufthansa.png",PNG]]),"livery");
 assert.deepEqual([...liveries.keys()],["images/B738/aeromexico.png","images/A359/lufthansa.png"]);
});

import {BOEING_SCREENSHOT_LIVERY_NAMES} from "../src/boeingLiveryCatalog.js";
import {AIRCRAFT_ICON_PATHS} from "../src/aircraftIcons.js";
import {slug} from "../src/liveryCatalog.js";
test("all 428 screenshot livery entries and all 88 canonical map icon paths decode",async()=>{
 const paths=Object.entries(BOEING_SCREENSHOT_LIVERY_NAMES).flatMap(([key,names])=>names.split("|").map(name=>"images/"+key+"/"+slug(name)+".png")).sort();
 assert.equal(paths.length,428);assert.equal(new Set(paths).size,428);
 let hash=2166136261;for(const c of paths.join("\n"))hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
 assert.equal(hash,3854254431); // fingerprint of actual owner ZIP path manifest
 const previews=await readImageZip(zip(paths.map(p=>[p,PNG])),"livery");assert.deepEqual([...previews.keys()],paths);
 const icons=[...AIRCRAFT_ICON_PATHS];assert.equal(icons.length,88);
 const decoded=await readImageZip(zip(icons.map(p=>[p.split("/").at(-1),PNG])),"aircraft");assert.deepEqual([...decoded.keys()],icons);
});

test("CRJ icon ZIPs import all four variants with canonical and model-name filenames",async()=>{
 const expected=["CRJ2","CRJ7","CRJ9","CRJX"].map(n=>"aircraft-icons/"+n+".png");
 for(const names of [["CRJ2.png","CRJ7.png","CRJ9.png","CRJX.png"],["CRJ-200.png","CRJ_700.png","CRJ 900.png","CRJ1000.png"]]){
  const decoded=await readImageZip(zip(names.map(n=>["CRJ/"+n,PNG])),"aircraft");
  assert.deepEqual([...decoded.keys()],expected);
  for(const image of decoded.values())assert.deepEqual(Buffer.from(await image.arrayBuffer()),PNG);
 }
});

import {GROUND_VEHICLES,GROUND_VEHICLE_ICON_PATHS,getGroundVehicle} from "../src/groundVehicles.js";
import {resolveImportImagePath,imageEntryLimit} from "../src/imageImportPaths.js";
test("ground tug icon ZIP supports four stable IDs in its own namespace",async()=>{
 const names=["schopf_f59.png","tld_tpx_100_e.png","gs_td400.png","jbt_b1200.png"],expected=names.map(n=>"ground-vehicle-icons/"+n);
 assert.deepEqual([...GROUND_VEHICLE_ICON_PATHS],expected);
 assert.deepEqual(GROUND_VEHICLES.map(v=>v.classId),["light","medium","heavy","super_heavy"]);
 for(const name of names)assert.equal(getGroundVehicle(name.slice(0,-4)).iconPath,"ground-vehicle-icons/"+name);
 assert.equal(getGroundVehicle("unknown"),null);
 for(const method of [0,8]){
  const out=await readImageZip(zip([...names.map(n=>["package/"+n,PNG]),["A20N.png",PNG],["unknown.png",PNG]],method),"ground");
  assert.deepEqual([...out.keys()],expected);
  for(const blob of out.values())assert.deepEqual(Buffer.from(await blob.arrayBuffer()),PNG);
 }
 const groundOnly=zip(names.map(n=>[n,PNG]));
 await assert.rejects(readImageZip(groundOnly,"aircraft"),/No recognized map icons/);
 await assert.rejects(readImageZip(groundOnly,"livery"),/No recognized livery images/);
 await assert.rejects(readImageZip(zip([["B738.png",PNG]]),"ground"),/No recognized ground vehicle/);
 assert.equal(resolveImportImagePath("../schopf_f59.png","ground"),null);
 assert.equal(resolveImportImagePath("__MACOSX/schopf_f59.png","ground"),null);
 assert.equal(resolveImportImagePath("package/SCHOPF_F59.PNG","ground"),expected[0]);
 assert.equal(imageEntryLimit("ground"),2*1024*1024);
 await assert.rejects(readImageZip(zip([[names[0],Buffer.from("not PNG")]]),"ground"),/Invalid PNG data/);
});

import {REGIONAL_LIVERY_NAMES} from "../src/regionalLiveryCatalog.js";
test("all 81 supplied regional livery paths and four Dash 8 map icons import",async()=>{
 const paths=Object.entries(REGIONAL_LIVERY_NAMES).flatMap(([icao,names])=>names.split("|").map(n=>"images/"+icao+"/"+slug(n)+".png"));
 assert.equal(paths.length,81);
 assert.equal(new Set(paths).size,81);
 let hash=2166136261;for(const c of [...paths].sort().join("\n"))hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
 assert.equal(hash,597190814); // exact path fingerprint of the two supplied ZIPs
 assert.deepEqual([...((await readImageZip(zip(paths.map(p=>[p,PNG])),"livery")).keys())],paths);
 const icons=["DH8A","DH8B","DH8C","DH8D"].map(icao=>icao+".png");
 assert.deepEqual([...((await readImageZip(zip(icons.map(n=>[n,PNG])),"aircraft")).keys())],icons.map(n=>"aircraft-icons/"+n));
});

test("Dash 8 icon aliases resolve without changing canonical import paths",async()=>{
 const names=["Dash-8-100.png","Dash8_200.png","Dash 8 300.png","Dash-8-Q400.png"];
 const result=await readImageZip(zip(names.map(n=>[n,PNG])),"aircraft");
 assert.deepEqual([...result.keys()],["DH8A","DH8B","DH8C","DH8D"].map(n=>"aircraft-icons/"+n+".png"));
});

test("Airbus ZIP distinguishes shared ICAO variants without overwriting existing icons",async()=>{const names=["A21N","A321LR","A321XLR","A320","A320-100","A350-900ULR","A359","A300B2","A300B4","A300-600","A300-600R","A310-200","A310-300","A340-200","A340-300","A340-500","A340-600","A220-100","A319neo"];const out=await readImageZip(zip(names.map(n=>["Airbus/"+n+".png",PNG])),"aircraft");assert.equal(out.size,names.length);assert.ok(out.has("aircraft-icons/A21N.png")&&out.has("aircraft-icons/a321lr.png")&&out.has("aircraft-icons/a321xlr.png"));assert.ok(out.has("aircraft-icons/A359.png")&&out.has("aircraft-icons/a350-900ulr.png"));});
