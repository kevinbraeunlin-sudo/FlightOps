import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildXpGroundTrial,xpTrialMarker} from "../src/xplaneGroundTrial.js";
import {parseAirport,previewMMMX} from "../src/xplanePreview.js";

const point=(x,y)=>[-99.072+x/105000,19.436+y/111320];
const pavement=[{geometry:{coordinates:[[point(-100,-100),point(400,-100),point(400,200),point(-100,200),point(-100,-100)]]}}];
const source=()=>({nodes:[{id:1,coordinates:point(0,40)},{id:2,coordinates:point(180,40)}],edges:[{from:1,to:2,kind:"taxiway",maxCode:"C",name:"Test A",oneway:false,zones:[]}],stands:[{name:"Test stand",maxCode:"C",coordinates:point(0,0),headingTrue:180}],pavement:[{kind:"marking",vertices:[{coordinates:point(0,0),code:111,attributes:["1"]},{coordinates:point(0,40),code:115,attributes:[]}]}]});
test("continuous source marking can produce a non-operational stand candidate",()=>{const t=buildXpGroundTrial(source(),pavement,[]);assert.equal(t.candidates.length,1);assert.equal(t.candidates[0].operational,false);assert.equal(t.unresolved,0);assert.ok(t.trial);});
test("reject gaps, road markings, one-way and runway edges from isolated trial",()=>{for(const modify of [a=>a.pavement[0].vertices[1].coordinates=point(0,35),a=>a.pavement[0].vertices[0].attributes=["24"],a=>a.edges[0].oneway=true,a=>a.edges[0].kind="runway",a=>a.edges[0].zones=[{kind:"departure"}]]){const a=source();modify(a);assert.equal(buildXpGroundTrial(a,pavement,[]).candidates.length,0);}});
test("published MMMX source produces a graph-only path without inventing stand links",()=>{const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);const p=previewMMMX(a,42);assert.equal(p.groundTrial.unresolved+p.groundTrial.candidates.length,205);assert.equal(p.groundTrial.candidates.length,0);const route=p.groundTrial.trial;assert.equal(route.operational,false);assert.ok(route.lengthM>100);const start=xpTrialMarker(route,0),next=xpTrialMarker(route,5),end=xpTrialMarker(route,100000);assert.equal(start.ghost,true);assert.notDeepEqual([start.lng,start.lat],[next.lng,next.lat]);assert.equal(end.done,true);assert.equal(end.groundSpeedKt,0);assert.ok(a.edges.every(e=>e.kind==="taxiway"||e.kind==="runway"));});
