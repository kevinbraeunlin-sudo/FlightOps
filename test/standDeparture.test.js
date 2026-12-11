import test from "node:test";import assert from "node:assert/strict";
import {mappedPushback,buildStandDeparturePlan,standDeparturePosition,pushbackSide} from "../src/standDeparture.js";
import {changeAirportPreference,standDeparturePreference} from "../src/airportPreferences.js";
import {bearing,offset,distance} from "../src/runwayPlanning.js";
const j={lat:48,lng:10},standPoint=offset(j,0,.04),left=offset(j,270,.06),right=offset(j,90,.06),coords=p=>({lat:p.lat,lon:p.lng});
const data={features:[],graph:{nodes:{1:coords(j),2:coords(left),3:coords(right)},edges:[{from:1,to:2,kind:"taxiway"},{from:1,to:3,kind:"taxiway"}]}},stand={id:"way/1",nodeId:1,accessPath:[standPoint,j]},config={featureId:stand.id,mode:"pushback",directions:[]};
test("pushback follows mapped lead-in and opposite taxiway branch, runway direction changes nose side",()=>{const east=mappedPushback(data,stand,[1,3],"26L",config),west=mappedPushback(data,stand,[1,2],"26R",config);assert.ok(east&&west);assert.equal(east.side,"right");assert.equal(west.side,"left");assert.ok(distance(east.reverse.at(-1),j)*1852>44);assert.ok(distance(west.reverse.at(-1),j)*1852>44);assert.equal(mappedPushback(data,stand,[1,3],"26L",{...config,directions:[{runwayEnd:"26L",side:"left"}]}),null);assert.equal(mappedPushback({...data,graph:{...data.graph,edges:[{from:1,to:3,kind:"taxiway"}]}},stand,[1,3],"26L",config),null);});
test("pushback ends aligned at taxiway, forward roll-out has no reverse phase",()=>{const p=mappedPushback(data,stand,[1,3],"26L",config),plan=buildStandDeparturePlan(p.forward,22.5,"a319-100",{mode:"pushback",side:p.side,reverse:p.reverse}),end=standDeparturePosition(plan,plan.reverse.durationMs),prev=standDeparturePosition(plan,plan.reverse.durationMs-1);assert.ok(distance(prev,end)<.00001);assert.ok(Math.abs((end.heading-prev.heading+540)%360-180)<2);assert.ok(distance(end,p.reverse.at(-1))<.00001);assert.equal(prev.phase,"Pushback");assert.notEqual(end.phase,"Pushback");assert.ok(plan.reverse.segments.every(s=>s.v0<=4*.514444+1e-8&&s.v1<=4*.514444+1e-8&&!s.pivot));const out=buildStandDeparturePlan([standPoint,j,right],22.5,"a319-100",{mode:"rollout"});assert.equal(out.reverse,null);assert.notEqual(standDeparturePosition(out,0).phase,"Pushback");});
test("stand configuration survives airport preference validation with separate runway directions",()=>{const p=changeAirportPreference({fleet:[]},{type:"saveStandDeparture",airportId:1,config:{...config,directions:[{runwayEnd:"26L",side:"left"},{runwayEnd:"26R",side:"right"}]}});assert.equal(standDeparturePreference(p,1,stand.id).directions.length,2);assert.throws(()=>changeAirportPreference(p,{type:"saveStandDeparture",airportId:1,config:{...config,directions:[{runwayEnd:"XX",side:"left"}]}}));});

test("Munich 251A mapped dead-end spur reaches E2 before pushback aligns with taxi direction",()=>{
 const pts={1:{lat:48.3541347,lng:11.7967878},2:{lat:48.3540623,lng:11.7959733},3:{lat:48.3539463,lng:11.7959926},4:{lat:48.3545916,lng:11.7958856},5:{lat:48.3535,lng:11.796067}};
 const parking={lat:48.3542257,lng:11.7978415},s={id:"way/509623367",nodeId:1,accessPath:[parking,pts[1]]};
 const edges=[[1,2],[2,3],[2,4],[3,5]].map(([from,to])=>({from,to,kind:"taxiway"}));
 const d={features:[],graph:{nodes:Object.fromEntries(Object.entries(pts).map(([k,p])=>[k,coords(p)])),edges}};
 const result=mappedPushback(d,s,[1,2,4],"08R",{directions:[]});assert.ok(result);assert.deepEqual(result.reverse.slice(0,3),[parking,pts[1],pts[2]]);assert.ok(distance(result.reverse.at(-1),pts[2])*1852>44);assert.ok(!result.forward.some(p=>distance(p,pts[1])<1e-8));
 const plan=buildStandDeparturePlan(result.forward,22.5,"a321-200",{mode:"pushback",side:result.side,reverse:result.reverse});
 assert.ok(distance(standDeparturePosition(plan,0),parking)<1e-8);const before=standDeparturePosition(plan,plan.reverse.durationMs-1),after=standDeparturePosition(plan,plan.reverse.durationMs);assert.ok(distance(before,after)<.00001);assert.ok(Math.abs((after.heading-before.heading+540)%360-180)<2);
 assert.equal(mappedPushback({...d,graph:{...d.graph,edges:edges.map((e,i)=>i===0?{...e,oneway:"yes"}:e)}},s,[1,2,4],"08R",{directions:[]}),null);
});


test("EDDF Code C prefers 15m mapped alignment; 10m when short branch requires it",()=>{
 const d={...data,icao:"EDDF"},small=mappedPushback(d,stand,[1,3],"26L",config,"a320neo");
 assert.ok(small);assert.ok(Math.abs(distance(small.reverse.at(-1),j)*1852-15)<.1);
 const short={...d,graph:{...d.graph,nodes:{...d.graph.nodes,2:coords(offset(j,270,12/1852))}}};
 const s=mappedPushback(short,stand,[1,3],"26L",config,"a320neo");assert.ok(s);assert.ok(Math.abs(distance(s.reverse.at(-1),j)*1852-10)<.1);
 const large=mappedPushback(d,stand,[1,3],"26L",config,"a350-900");assert.ok(large);assert.ok(Math.abs(distance(large.reverse.at(-1),j)*1852-45)<.1);
 const elsewhere=mappedPushback({...d,icao:"EDDM"},stand,[1,3],"26L",config,"a320neo");assert.ok(elsewhere);assert.ok(Math.abs(distance(elsewhere.reverse.at(-1),j)*1852-45)<.1);
 const plan=buildStandDeparturePlan(small.forward,22.5,"a320neo",{mode:"pushback",side:small.side,reverse:small.reverse}),end=standDeparturePosition(plan,plan.reverse.durationMs);
 assert.ok(distance(end,small.reverse.at(-1))*1852<.1);assert.ok(end.groundSpeedKt<.02);
 assert.equal(mappedPushback({...d,graph:{...d.graph,edges:[{from:1,to:2,kind:"taxiway",oneway:"yes"},{from:1,to:3,kind:"taxiway"}]}},stand,[1,3],"26L",config,"a320neo"),null);
});

test("EDDM south-apron access extends exact mapped spur without moving the parked aircraft",async()=>{
 const {munichD3Access}=await import("../src/standLeadIn.js");
 const tip={lat:48.3504613,lng:11.7985294},junction={lat:48.3508054,lng:11.7984663},stop={lat:48.349905,lng:11.7986314};
 const stand={id:"way/499954317",label:"263",nodeId:4911285985,position:stop,heading:173,accessPath:[stop,tip]};
 const d={icao:"EDDM",features:[{id:stand.id,ref:"263",kind:"parking_position",nodeIds:[4911285988,4911285985]}],graph:{nodes:{4911285985:coords(tip),4911285984:coords(junction)},edges:[{from:4911285984,to:4911285985,kind:"taxiway",wayId:"way/499954320"},{from:4911285984,to:7,kind:"taxiway",ref:"D3",wayId:"way/498355458"},{from:8,to:4911285984,kind:"taxiway",ref:"D3",wayId:"way/498355458"}]}};
 const resolved=munichD3Access(d,stand);assert.equal(resolved.nodeId,4911285984);assert.deepEqual(resolved.accessPath,[stop,tip,junction]);assert.equal(resolved.position,stand.position);assert.equal(resolved.heading,stand.heading);assert.equal(munichD3Access(d,resolved),resolved);
 assert.equal(munichD3Access({...d,icao:"EDDF"},stand),stand);
 assert.equal(munichD3Access({...d,graph:{...d.graph,edges:d.graph.edges.map((e,i)=>i===0?{...e,oneway:"yes"}:e)}},stand),stand);
 assert.equal(munichD3Access(d,{...stand,label:"264"}).nodeId,stand.nodeId);
});
