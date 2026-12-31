import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {normalizeXpSourceIndex,verifyXpSourceBytes,createXpSourceRequester} from "../src/xpSourceAcquisition.js";
const raw=JSON.parse(fs.readFileSync("public/xplane-preview/index.json","utf8")),index=normalizeXpSourceIndex(raw),fixtureRaw={...raw,airports:raw.airports.filter(e=>e.icao==="MMMX"||e.icao==="MMMY")},airport={id:43,icao:"MMMY",lat:25.778,lng:-100.107,type:"large_airport"};
const bytes=new Uint8Array(fs.readFileSync("public/xplane-preview/MMMY/MMMY.dat"));
test("Published Monterrey bytes match version and airport identity",async()=>{const source=await verifyXpSourceBytes(bytes,index.get("MMMY"),airport);assert.equal(source.summary.stands,72);assert.equal(source.summary.runways,2);assert.equal(source.eligibleForProduction,false);await assert.rejects(verifyXpSourceBytes(bytes,index.get("MMMY"),{...airport,icao:"MMMX"}),/identity/);const changed=bytes.slice();changed[0]^=1;await assert.rejects(verifyXpSourceBytes(changed,index.get("MMMY"),airport),/checksum/);});
test("Requests deduplicate and reuse cache; unpublished airport does not download fallback",async()=>{let downloads=0,saved=null;const requester=createXpSourceRequester({baseURL:"https://example.test/",fetcher:async url=>{if(String(url).endsWith("index.json"))return new Response(JSON.stringify(fixtureRaw));downloads++;return new Response(bytes);},read:async()=>saved,write:async s=>{saved=s;return true;}});const [a,b]=await Promise.all([requester.request(airport),requester.request(airport)]);assert.equal(a.status,"staged");assert.deepEqual(a,b);assert.equal(downloads,1);assert.equal((await requester.request(airport)).persistent,true);assert.equal(downloads,1);assert.equal((await requester.request({...airport,icao:"MMGL"})).status,"not-published");assert.equal(downloads,1);});

test("Import automatically invokes validation on downloaded and cached source, never promotes the airport",async()=>{
 let downloads=0,checks=0,saved=null;
 const requester=createXpSourceRequester({baseURL:"https://example.test/",fetcher:async url=>{if(String(url).endsWith("index.json"))return new Response(JSON.stringify(fixtureRaw));downloads++;return new Response(bytes);},read:async()=>saved,write:async s=>{saved=s;return true;},validate:async(a,s)=>{checks++;assert.equal(a.id,airport.id);assert.equal(s.gitBlobSha,index.get("MMMY").gitBlobSha);if(checks===1)throw Error("Worker interrupted");return {status:"audited",summary:{gatesWithPass:44,gates:58},productionReady:false};}});
 const first=await requester.request(airport);assert.equal(first.status,"staged");assert.equal(first.validation.status,"error");assert.equal(first.eligibleForProduction,false);
 const retry=await requester.request(airport);assert.equal(retry.validation.status,"audited");assert.equal(retry.eligibleForProduction,false);assert.equal(downloads,1);assert.equal(checks,2);
 assert.equal((await requester.request({...airport,icao:"MMGL"})).status,"not-published");assert.equal(checks,2);
});

test("a second observer sees the current airport stage and later worker progress without another download",async()=>{
 let release,started;const gate=new Promise(r=>release=r),entered=new Promise(r=>started=r),first=[],second=[];let downloads=0;
 const requester=createXpSourceRequester({baseURL:"https://example.test/",fetcher:async url=>{if(String(url).endsWith("index.json"))return new Response(JSON.stringify(fixtureRaw));downloads++;return new Response(bytes);},validate:async(a,s,progress)=>{progress("Validating gates 1/58");started();await gate;progress("Validating gates 58/58");return {status:"audited",productionReady:false};}});
 const a=requester.request(airport,m=>first.push(m));await entered;const b=requester.request(airport,m=>second.push(m));assert.deepEqual(second,["Validating gates 1/58"]);release();await Promise.all([a,b]);assert.equal(downloads,1);assert.deepEqual(second,["Validating gates 1/58","Validating gates 58/58"]);assert.equal(first.at(-1),second.at(-1));
});
test('verified source is available to late preview observers before audit completion',async()=>{
 let release,entered;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r),first=[],second=[];let downloads=0;
 const requester=createXpSourceRequester({baseURL:'https://example.test/',fetcher:async url=>{if(String(url).endsWith('index.json'))return new Response(JSON.stringify(fixtureRaw));downloads++;return new Response(bytes);},validate:async()=>{entered();await gate;return {status:'audited',productionReady:false};}});
 const a=requester.request(airport,()=>{},s=>first.push(s.gitBlobSha));await ready;const b=requester.request(airport,()=>{},s=>second.push(s.gitBlobSha));assert.deepEqual(first,[index.get('MMMY').gitBlobSha]);assert.deepEqual(second,first);release();await Promise.all([a,b]);assert.equal(downloads,1);
});

test("Selected Dublin hub gets verified real source bytes independently of operational admission",async()=>{
 const entry=index.get("EIDW");assert.ok(entry);
 const dublin={id:2533,icao:"EIDW",lat:53.428713,lng:-6.262121,type:"large_airport"};
 const data=new Uint8Array(fs.readFileSync("public/xplane-preview/"+entry.path));
 const source=await verifyXpSourceBytes(data,entry,dublin);
 assert.deepEqual({runways:source.summary.runways,stands:source.summary.stands,edges:source.summary.edges},{runways:3,stands:193,edges:377});
 assert.equal(source.eligibleForProduction,false);
 const {airportAdmission}=await import("../src/airportAdmission.js");
 assert.equal(airportAdmission.isAdmitted(dublin),false);
 let saved=null,downloads=0,audits=0;
 const requester=createXpSourceRequester({baseURL:"https://example.test/",fetcher:async url=>{
  if(String(url).endsWith("index.json"))return new Response(JSON.stringify({...raw,airports:[entry]}));
  downloads++;assert.ok(String(url).endsWith(entry.path));return new Response(data);
 },read:async()=>saved,write:async s=>{saved=s;return true;},validate:async()=>{audits++;throw Error("Setup preview must not initiate an operational audit");}});
 const result=await requester.request(dublin,()=>{},()=>{},{audit:false});
 assert.equal(result.status,"staged");assert.equal(result.summary.stands,source.summary.stands);
 assert.equal(result.eligibleForProduction,false);assert.equal(result.validation,undefined);
 await requester.request(dublin,()=>{},()=>{},{audit:false});
 assert.equal(downloads,1);assert.equal(audits,0);
});
