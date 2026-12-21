import test from "node:test";
import assert from "node:assert/strict";
import {parseAirport,previewMMMX,replacePreviewFeatures,readMMMX} from "../src/xplanePreview.js";
const rows=["1 7316 0 0 MMMX Synthetic fixture","100 45 1 0 0.15 0 2 1 05L 19.42 -99.09 0 0 2 0 0 1 23R 19.45 -99.06 0 0 2 0 0 1","1201 19.43 -99.08 both 1 A","1201 19.44 -99.07 junc 2 B","1202 1 2 oneway taxiway_f A","1300 19.43 -99.08 90 gate jets Gate 1","1301 f airline AMX"];
test("MMMX preview stays isolated from existing features and stands",()=>{const p=previewMMMX(parseAirport(rows,1200),42);assert.equal(p.taxi.length,1);assert.equal(p.taxi[0].properties.oneway,true);assert.equal(p.taxi[0].properties.maxCode,"F");assert.equal(p.stands[0].previewOnly,true);const old={type:"FeatureCollection",features:[{properties:{airportId:42}},{properties:{airportId:99}}]};assert.equal(replacePreviewFeatures(old,42,p.taxi).features[0].properties.airportId,99);assert.equal(old.features.length,2);});
test("reject wrong airport and invalid graph",()=>{assert.throws(()=>previewMMMX(parseAirport(rows.map(l=>l.replace("MMMX","EDDM")),1200),42));assert.throws(()=>previewMMMX(parseAirport([...rows,"1202 1 99 twoway taxiway X"],1200),42));});
test("stream local apt.dat and require EOF",async()=>{const make=(suffix)=>{const b=new Blob(["I\n1200 test\n"+rows.join("\n")+"\n"+suffix]);return {name:"apt.dat",size:b.size,stream:()=>b.stream()};};assert.equal((await readMMMX(make("99\n"))).ident,"MMMX");await assert.rejects(readMMMX(make("")),/missing EOF/);});
test("signed headings and empty optional metadata remain valid",()=>{const a=parseAirport([...rows.map(l=>l.startsWith("1300 ")?l.replace("90 gate","-90 gate"):l),"1302 faa_code"],1200);assert.equal(a.stands[0].headingTrue,270);assert.equal(a.stands.length,1);assert.equal(a.metadata.faa_code,"");});
test("compact preview labels and painted centerline audit remain non-operational",()=>{const a=parseAirport([...rows,"120 centerline","111 19.43 -99.08 10","115 19.431 -99.079","120 road","111 19.43 -99.08 24","115 19.432 -99.077"],1200);const p=previewMMMX(a,42);assert.equal(p.markings.length,1);assert.equal(p.markings[0].properties.previewKind,"painted-centerline");assert.equal(p.inspection.nearMarking,1);assert.equal(p.stands[0].audit.connection,"unverified");assert.equal(p.stands[0].previewOnly,true);assert.equal(p.taxi.length,1);assert.equal(p.stands[0].audit.nearestMarkingM,0);});

import {applyXpSourceCapacityCorrections} from "../src/xplaneCorrections.js";
test("MMMX Gate 67 owner-reported Code E applies only to exact source identity; original C retained",()=>{
 const raw=[...rows,"1300 19.42298175 -99.08047270 -175.76 gate jets T2 Gate 67","1301 C airline","1300 19.42278452 -99.08015397 -149 gate jets T2 Gate 66","1301 C airline"];
 const source=parseAirport(raw,1200),gate=source.stands.find(s=>s.name==="T2 Gate 67");
 assert.equal(gate.maxCode,"E");assert.equal(gate.sourceMaxCode,"C");assert.equal(gate.capacityCorrectionId,"MMMX-gate67-capacity-v1");assert.equal(source.stands.find(s=>s.name==="T2 Gate 66").maxCode,"C");assert.equal(source.edges[0].maxCode,"F");
 const before={...source,stands:[{...gate,maxCode:"C",coordinates:[-99.08047,19.42298175]}]};assert.equal(applyXpSourceCapacityCorrections(before).stands[0].maxCode,"C");
 const wrongAirport=parseAirport(raw.map(x=>x.replace("MMMX","EDDM")),1200);assert.equal(wrongAirport.stands.find(s=>s.name==="T2 Gate 67").maxCode,"C");
 const duplicate=parseAirport([...raw,"1300 19.42298175 -99.08047270 -175.76 gate jets T2 Gate 67","1301 C airline"],1200);assert.ok(duplicate.stands.filter(s=>s.name==="T2 Gate 67").every(s=>s.maxCode==="C"));
});
