import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {AIRPORT_ADMISSION_REGISTRY} from "../src/airportAdmissionRegistry.js";
import {verifyXpSourceBytes,verifiedXpMap,normalizeXpSourceIndex,createXpSourceRequester} from "../src/xpSourceAcquisition.js";
import {chooseXpMap,combineXpMaps,xpMapFromNativePackage} from "../src/xpMapGeometry.js";
const root="public/xplane-preview/",raw=JSON.parse(fs.readFileSync(root+"index.json","utf8")),index=normalizeXpSourceIndex(raw);
const airports=[{id:4731,icao:"MMMX",lat:19.435822,lng:-99.07033},{id:4732,icao:"MMMY",lat:25.778521,lng:-100.106989},{id:2218,icao:"EDDM",lat:48.353802,lng:11.7861}];
const available=airports.filter(a=>index.has(a.icao)&&fs.existsSync(root+index.get(a.icao).path));
assert.ok(available.length>=2,"Published MMMX/MMMY source files are required");
for(const a of available)test(a.icao+" real apt.dat supplies runway, taxi, pavement, marking and read-only stand layers",async()=>{
 const entry=index.get(a.icao),bytes=new Uint8Array(fs.readFileSync(root+entry.path)),source=await verifyXpSourceBytes(bytes,entry,a),map=verifiedXpMap(source);
 assert.equal(map.airportId,a.id);assert.equal(map.sourceSha,entry.gitBlobSha);assert.equal(map.runways.features.length,source.summary.runways);assert.equal(map.stands.length,source.summary.stands);
 assert.ok(map.pavement.features.length>0);assert.ok(map.taxiways.features.some(f=>f.properties.kind==="taxiway"));assert.ok(map.taxiways.features.some(f=>f.properties.kind==="marking"));
 assert.ok(map.stands.every(s=>s.previewOnly&&!s.position&&s.mapPosition&&s.id.startsWith("xp-stand/")));
 assert.ok([...map.runways.features,...map.taxiways.features,...map.pavement.features].every(f=>f.properties.source==="xplane"&&f.properties.airportId===a.id));
 assert.equal(chooseXpMap(map,{...map,sourceSha:"different-pinned-source"}).sourceSha,"different-pinned-source");assert.equal(chooseXpMap(map,map),map);assert.equal(chooseXpMap(null,map),map);assert.equal(chooseXpMap(null,null),null);
 assert.equal(combineXpMaps([map]).stands[a.id].length,map.stands.length);
 console.log(a.icao,JSON.stringify({runways:map.runways.features.length,taxiways:map.taxiways.features.filter(f=>f.properties.kind==="taxiway").length,markings:map.taxiways.features.filter(f=>f.properties.kind==="marking").length,pavement:map.pavement.features.length,stands:map.stands.length}));
});
test("admitted display-only source request avoids redundant audit; normal acquisition still audits",async()=>{
 const a=airports[0],entry=index.get(a.icao),bytes=fs.readFileSync(root+entry.path);let downloaded=0,validated=0,saved=null,observed=null;
 const requester=createXpSourceRequester({baseURL:"https://example.test/",fetcher:async url=>String(url).endsWith("index.json")?new Response(JSON.stringify(raw)):(downloaded++,new Response(bytes)),read:async()=>saved,write:async s=>(saved=s,true),validate:async()=>{validated++;return {status:"audited",productionReady:false};}});
 const result=await requester.request(a,undefined,s=>{observed=verifiedXpMap(s);},{audit:false});assert.equal(result.validation,undefined);assert.equal(validated,0);assert.ok(observed?.stands.length);
 const audited=await requester.request(a);assert.equal(audited.validation.status,"audited");assert.equal(validated,1);assert.equal(downloaded,1);
});

for(const entry of AIRPORT_ADMISSION_REGISTRY.airports){
 const path=root+"activation/"+entry.packageSha+".json";
 test(entry.icao+" exact operational package supplies native display fallback",{skip:!fs.existsSync(path)&&"Native packages are generated during build"},()=>{
  const bytes=fs.readFileSync(path);assert.equal(createHash("sha256").update(bytes).digest("hex"),entry.packageSha);
  const map=xpMapFromNativePackage({candidate:JSON.parse(bytes)});assert.equal(map.sourceSha,entry.sourceSha);assert.equal(map.airportId,entry.airportId);assert.ok(map.runways.features.length>=1&&map.taxiways.features.length>0);assert.ok(map.stands.every(s=>s.previewOnly&&!s.position));assert.equal(map.pavement.features.length,0);
 });
}
