import test from "node:test";
import assert from "node:assert/strict";
import {staticAirportCode,normalizeStaticPack,normalizePackIndex,packAvailability,airportPackKeys} from "../src/staticInfrastructure.js";
const a={id:123,icao:"EDDM",ident:"EDDM",lat:48.3538,lng:11.7861,type:"large_airport"};
const p=(lat,lon)=>({lat,lon});
const raw={schema:1,code:"EDDM",license:"ODbL-1.0",bounds:[48.29,11.68,48.42,11.90],elements:[{type:"way",id:1,tags:{aeroway:"runway"},nodes:[1,2],geometry:[p(48.35,11.75),p(48.35,11.80)]},{type:"way",id:2,tags:{aeroway:"taxiway"},nodes:[2,3],geometry:[p(48.35,11.80),p(48.36,11.80)]}]};
test("ICAO lookup does not imply publication",()=>{assert.equal(staticAirportCode(a),"EDDM");assert.equal(staticAirportCode({...a,icao:"EDDF",ident:"EDDF"}),"EDDF");assert.equal(packAvailability({...a,icao:"EDDF"},new Set()),"pending");assert.equal(packAvailability({...a,icao:"EDDF"},new Set(["EDDF"])),"available");assert.equal(packAvailability({...a,icao:"ZZZZ"},new Set()),"unavailable");assert.equal(packAvailability({...a,icao:"EDDF"},null),"unknown");});
test("static pack retains OSM node topology and canonical airport ID",()=>{const d=normalizeStaticPack(raw,a,123);assert.equal(d.airportId,123);assert.equal(d.graph.edges.length,2);assert.equal(d.graph.components,1);assert.equal(d.provider,"Geofabrik / FlightOps data pack");});
test("reject wrong airport, inadequate bounds and missing taxiway data",()=>{assert.throws(()=>normalizeStaticPack({...raw,code:"EDDF"},a,123));assert.throws(()=>normalizeStaticPack({...raw,bounds:[48.35,11.78,48.36,11.79]},a,123));assert.throws(()=>normalizeStaticPack({...raw,elements:[]},a,123));});

test("index only accepts safe published package codes and bounded sizes",()=>{const codes=normalizePackIndex({schema:1,airports:[{code:"KJFK",bytes:1000},{code:"MMMX",bytes:2000}]});assert.equal(codes.has("KJFK"),true);assert.equal(codes.has("EDDF"),false);assert.throws(()=>normalizePackIndex({schema:1,airports:[{code:"../x",bytes:10}]}));assert.throws(()=>normalizePackIndex({schema:1,airports:[{code:"EDDF",bytes:99999999}]}));});

test("regional packs support airports without ICAO using stable OurAirports IDs, including empty mapped coverage",()=>{const small={id:1234,ident:"XX-1234",lat:48.3538,lng:11.7861,type:"small_airport"};assert.equal(airportPackKeys(small)[0],"OA-1234");const codes=normalizePackIndex({schema:1,airports:[{code:"OA-1234",bytes:1000}]});assert.equal(packAvailability(small,codes),"available");const d=normalizeStaticPack({...raw,code:"OA-1234",airportId:1234,coverage:"regional-bbox",elements:[]},small,1);assert.equal(d.features.length,0);assert.throws(()=>normalizeStaticPack({...raw,code:"OA-1234",airportId:5678,coverage:"regional-bbox"},small,1));});

test("optional stand supplements travel with the same airport package",()=>{const extra={type:"node",id:9,lat:48.35,lon:11.80,tags:{aeroway:"parking_position",ref:"9"}},entry={featureId:"node/9",code:"C",source:"Test source",license:"Test license"};const d=normalizeStaticPack({...raw,elements:[...raw.elements,extra],standCapacities:[entry]},a,123);assert.deepEqual(d.standCapacities,[entry]);assert.throws(()=>normalizeStaticPack({...raw,standCapacities:[entry]},a,123));});

import {airportPackAvailability,fetchStaticPack,publishedPackCodes} from "../src/staticInfrastructure.js";
test("fresh manual availability and download find published regional pack even when CDN index is stale",async()=>{
 const airport={...a,id:2214,icao:"EDDH",ident:"EDDH"};
 const pack={...raw,code:"OA-2214",airportId:2214,coverage:"regional-bbox"};
 const requests=[];
 const fetcher=async(url,options)=>{requests.push({url,cache:options.cache});return new Response(JSON.stringify(url.includes("index.json")?{schema:1,airports:[]}:pack),{status:200});};
 assert.equal(await airportPackAvailability(airport,{fetcher,force:true}),"available");
 const d=await fetchStaticPack(airport,"https://example.test/",{fetcher});
 assert.equal(d.airportId,2214);
 assert.equal(d.graph.edges.length,2);
 assert.ok(requests.some(r=>r.url.includes("/packs/OA-2214.json?flightops_refresh=")));
 assert.ok(requests.every(r=>r.cache==="no-store"));
 assert.ok(requests.filter(r=>r.url.includes("OA-2214.json")).length===2);
});
test("manual refresh does not claim not published when the index or direct endpoint is unreachable",async()=>{
 const airport={...a,id:9876,icao:"ZZZZ",ident:"ZZZZ"};
 const fetcher=async()=>{throw Error("Offline");};
 assert.equal(await airportPackAvailability(airport,{fetcher,force:true}),"unknown");
 await assert.rejects(()=>fetchStaticPack(airport,"https://example.test/",{fetcher}),/Offline/);
 const missing=async(url)=>url.includes("index.json")?new Response(JSON.stringify({schema:1,airports:[]})):new Response("",{status:404});
 assert.equal(await airportPackAvailability(airport,{fetcher:missing,force:true}),"unavailable");
 await assert.rejects(()=>fetchStaticPack(airport,"https://example.test/",{fetcher:missing}),e=>e.unavailable===true);
});
