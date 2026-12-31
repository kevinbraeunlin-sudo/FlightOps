import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
test("MMMX staging preserves graph directions and never invents stand links",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const before=JSON.stringify(source),p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1);
 assert.equal(p.eligibleForProduction,false);assert.equal(p.graph.edges.length,source.edges.length);assert.equal(p.counts.parking_position,205);assert.equal(p.xpRunways.length,source.runways.length);
 assert.ok(p.graph.positions.every(s=>!s.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 for(const [i,e] of source.edges.entries()){const f=p.features[i];assert.equal(f.oneway,e.oneway?"yes":"no");assert.equal(f.xpMaxCode,e.maxCode);assert.deepEqual(f.xpZones,e.zones);}
 assert.throws(()=>stageXpInfrastructure(source,{id:42,icao:"EDDM",lat:48,lng:11}));
});

import {auditXpTaxiNetwork} from "../src/xplaneTaxiNetworkAudit.js";
test("MMMX systematic A320 network audit across stands and both runways",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1);
 const runways=p.features.filter(f=>f.id.startsWith("xp-runway/"));
 assert.equal(runways.length,2);
 const before=JSON.stringify(p.graph.positions);
 const summary={stands:p.counts.parking_position,handoffs:0,arrival:{ok:0,failed:0},departure:{ok:0,failed:0}};
 const failures=[];
 for(const a of p.xpStandAccess){
  if(!a.networkEndNode)continue;summary.handoffs++;
  for(const runway of runways){
   const audit=auditXpTaxiNetwork(p,{standId:a.standId,modelId:"a320-200",runwayId:runway.id});
   assert.equal(audit.operational,false);
   for(const result of audit.paths){
    assert.equal(result.operational,false);
    summary[result.direction][result.path?"ok":"failed"]++;
    if(result.path){
     assert.equal(new Set(result.path.nodes).size,result.path.nodes.length,"Taxi path must not revisit nodes");
     const expected=result.direction==="arrival"?[result.runwayNodeId,a.networkEndNode]:[a.networkEndNode,result.runwayNodeId];
     assert.deepEqual([result.path.nodes[0],result.path.nodes.at(-1)],expected);
    }
    if(!result.path)failures.push({airport:p.code,modelId:"a320-200",standId:a.standId,standName:a.sourceName,handoffNode:a.networkEndNode,handoffSourceNode:source.nodes[a.networkEndNode-1]?.id??null,runwayId:runway.id,runway:runway.ref,runwayNode:result.runwayNodeId,runwaySourceNode:source.nodes[result.runwayNodeId-1]?.id??null,direction:result.direction,error:result.error});
   }
  }
 }
 console.log("MMMX network audit",JSON.stringify(summary));
 assert.equal(failures.length,summary.arrival.failed+summary.departure.failed);
 for(const failure of failures)console.log("XP network audit failure",JSON.stringify(failure));
 assert.equal(summary.handoffs,52);
 assert.equal(summary.arrival.ok+summary.arrival.failed,1560);
 assert.equal(summary.departure.ok+summary.departure.failed,1560);
 assert.equal(failures.length,0,"Pinned MMMX A320 network must resolve all audited handoff/runway pairs without loops");
 assert.equal(JSON.stringify(p.graph.positions),before);
});

import {stagedMandatoryTaxi} from "../src/xplaneMandatoryTaxi.js";
import {computeTaxiRoute} from "../src/taxiRouting.js";
test("staged mandatory taxi uses the existing router without unrestricted fallback",()=>{
 const nodes={1:{lat:19,lon:-99},2:{lat:19,lon:-98.999},3:{lat:19,lon:-98.998},4:{lat:19.001,lon:-98.998}};
 const stand={id:"s",kind:"parking_position",ref:"S",geometry:[nodes[1]],xpHeading:90};
 const runway={id:"r",kind:"runway",ref:"05R/23L",geometry:[nodes[3],nodes[4]],nodeIds:[3,4]};
 const features=[stand,runway,...[[1,2],[2,3],[1,3]].map(([from,to],i)=>({id:"xp-edge/"+i,kind:"taxiway",ref:"T"+i,geometry:[nodes[from],nodes[to]],nodeIds:[from,to],xpSourceNodes:[from,to],xpMaxCode:"F",oneway:"no"}))];
 const edges=features.slice(2).map(f=>({wayId:f.id,from:f.nodeIds[0],to:f.nodeIds[1],lengthM:f.nodeIds[1]-f.nodeIds[0]===2?210:105,kind:"taxiway",oneway:"no"}));
 const pack={code:"MMMX",source:"x-plane-apt.dat",eligibleForProduction:false,features,graph:{nodes,edges,positions:[{featureId:"s",connectedNodeIds:[1]}]}};
 const request={standId:"s",modelId:"747-8",runwayId:"r",runwayEnd:"05R",runwayNodeId:3,direction:"departure",speedKt:22.5,routeMode:"network",wayIds:[]};
 const fp=f=>JSON.stringify([f.ref,f.xpSourceNodes,f.xpMaxCode,f.oneway,f.geometry]);
 const record={...request,id:"synthetic",status:"verified",provenance:"Synthetic test only",standFingerprint:JSON.stringify([stand.ref,stand.geometry,stand.xpHeading]),runwayFingerprint:JSON.stringify([runway.ref,runway.geometry,runway.nodeIds]),segments:edges.slice(0,2).map((e,i)=>({...e,fingerprint:fp(features[i+2])}))};
 const policies=[{airport:"MMMX",code:"F",routes:[record]}];
 const before=JSON.stringify(pack);
 assert.throws(()=>stagedMandatoryTaxi(pack,request,"F",computeTaxiRoute),/not verified/);
 assert.equal(stagedMandatoryTaxi(pack,{...request,modelId:"a320-200"},"C",computeTaxiRoute).mandatoryRule,undefined);
 const result=stagedMandatoryTaxi(pack,request,"F",computeTaxiRoute,policies);
 assert.equal(result.mandatoryRule,"synthetic");assert.deepEqual(result.nodes,[1,2,3]);
 assert.throws(()=>stagedMandatoryTaxi(pack,{...request,blockedWayIds:["xp-edge/0"]},"F",computeTaxiRoute,policies));
 assert.throws(()=>stagedMandatoryTaxi(pack,{...request,runwayEnd:"23L"},"F",computeTaxiRoute,policies),/not verified/);
 assert.throws(()=>stagedMandatoryTaxi(pack,{...request,direction:"arrival"},"F",computeTaxiRoute,policies),/not verified/);
 const arrival={...request,direction:"arrival"},reverse={...record,direction:"arrival",segments:[...record.segments].reverse().map(e=>({...e,from:e.to,to:e.from}))};
 assert.deepEqual(stagedMandatoryTaxi(pack,arrival,"F",computeTaxiRoute,[{...policies[0],routes:[record,reverse]}]).nodes,[3,2,1]);
 assert.throws(()=>stagedMandatoryTaxi(pack,request,"F",()=>({edges:[edges[2]]}),policies),/exactly/);
 const changed={...pack,features:features.map(f=>f.id==="xp-edge/0"?{...f,xpMaxCode:"E"}:f)};
 assert.throws(()=>stagedMandatoryTaxi(changed,request,"F",computeTaxiRoute,policies),/changed/);
 assert.equal(JSON.stringify(pack),before);
});

import {buildNodeTaxiSegment,validateProgrammedSegment} from "../src/programmedTaxi.js";
test("node route builder uses exact mapped directed links and supports removed waypoints",()=>{
 const data={features:[{kind:"runway",nodeIds:[5]}],graph:{nodes:Object.fromEntries([1,2,3,4,5].map(n=>[n,{}])),edges:[[1,2,"way/1",1],[2,3,"way/2",1],[3,4,"way/3",1],[1,4,"way/4",10],[2,5,"way/5",1]].map(([from,to,wayId,lengthM])=>({from,to,wayId,lengthM,kind:"taxiway",oneway:"yes"}))}};
 const path=buildNodeTaxiSegment(data,[1,3,4]);assert.deepEqual(path.nodes,[1,2,3,4]);assert.deepEqual(validateProgrammedSegment(path.segment),path.segment);
 assert.deepEqual(buildNodeTaxiSegment(data,[1,4]).nodes,[1,4]);
 assert.deepEqual(buildNodeTaxiSegment(data,[1,2,5]).nodes,[1,2,5]);
 assert.throws(()=>buildNodeTaxiSegment(data,[4,1]));assert.throws(()=>buildNodeTaxiSegment(data,[1,2,1]));assert.throws(()=>buildNodeTaxiSegment(data,[1,4,2]));
});

import {auditXpAirportInventory} from "../src/xplaneTaxiNetworkAudit.js";
test("MMMX complete inventory and model-specific source network coverage",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),before=JSON.stringify(p);
 const report=auditXpAirportInventory(p,["a320-200","767-300er","a350-900","747-8","a380-800"]);
 assert.equal(report.total,205);assert.equal(report.byKind.gate,100);assert.equal(report.byKind["non-gate"],105);
 assert.deepEqual(report.bySourceCode,{A:30,B:30,C:101,D:16,E:26,F:2});
 assert.equal(report.inventory.length,205);assert.equal(new Set(report.inventory.map(s=>s.id)).size,205);
 assert.equal(report.operationalStands,0);assert.equal(report.verifiedHoldingPoints,0);
 assert.equal(Object.values(report.byStatus).reduce((a,b)=>a+b,0),205);
 assert.deepEqual(report.models.map(m=>m.code),["C","D","E","F","F"]);
 assert.deepEqual(report.models.map(m=>m.compatibleTaxiEdges),[273,254,242,86,86]);
 assert.deepEqual(report.models.map(m=>m.eligibleRunwayConnections),[30,30,30,9,9]);
 assert.ok(report.models.every(m=>m.mutuallyReachable&&!m.operational));
 const {inventory,...summary}=report;console.log("MMMX complete airport inventory",JSON.stringify(summary));for(const stand of inventory)console.log("MMMX stand inventory",JSON.stringify(stand));
 assert.equal(JSON.stringify(p),before);
});

test("mandatory partial node section uses automatic connectors before and after without fallback",()=>{
 const nodes=Object.fromEntries([1,2,3,4,5].map(i=>[i,{lat:19,lon:-99+i*.001}]));
 const stand={id:"s",kind:"parking_position",ref:"S",geometry:[nodes[1]],xpHeading:90},runway={id:"r",kind:"runway",ref:"05R/23L",geometry:[nodes[4],nodes[5]],nodeIds:[4,5]};
 const fs=[[1,2],[2,3],[3,4],[1,4]].map(([from,to],i)=>({id:"xp-edge/"+i,kind:"taxiway",ref:"T"+i,geometry:[nodes[from],nodes[to]],nodeIds:[from,to],xpSourceNodes:[from,to],xpMaxCode:"F",oneway:"no"}));
 const edges=fs.map(f=>({wayId:f.id,from:f.nodeIds[0],to:f.nodeIds[1],lengthM:(f.nodeIds[1]-f.nodeIds[0])*105,kind:"taxiway",oneway:"no"}));
 const pack={code:"MMMX",source:"x-plane-apt.dat",eligibleForProduction:false,features:[stand,runway,...fs],graph:{nodes,edges,positions:[{featureId:"s",connectedNodeIds:[1]}]}};
 const req={standId:"s",modelId:"747-8",runwayId:"r",runwayEnd:"05R",runwayNodeId:4,direction:"departure",speedKt:22.5,routeMode:"network",wayIds:[]};
 const record={modelId:req.modelId,runwayId:"r",runwayEnd:"05R",direction:"departure",scope:"section",id:"section-fixture",status:"verified",provenance:"Synthetic test",runwayFingerprint:JSON.stringify([runway.ref,runway.geometry,runway.nodeIds]),segments:[{...edges[1],fingerprint:JSON.stringify([fs[1].ref,fs[1].xpSourceNodes,fs[1].xpMaxCode,fs[1].oneway,fs[1].geometry])}]};
 const rules=[{airport:"MMMX",code:"F",routes:[record]}],call=(q=req,pol=rules)=>stagedMandatoryTaxi(pack,q,"F",computeTaxiRoute,pol),before=JSON.stringify(pack);
 const path=call();assert.deepEqual(path.nodes,[1,2,3,4]);assert.deepEqual(path.mandatorySection,{startNode:2,endNode:3,firstEdge:1,edgeCount:1});
 assert.throws(()=>call({...req,blockedWayIds:["xp-edge/1"]}));assert.throws(()=>call({...req,blockedNodeIds:[2]}));assert.throws(()=>call({...req,runwayEnd:"23L"}));assert.throws(()=>call({...req,direction:"arrival"}));
 const reverse={...record,direction:"arrival",segments:[{...record.segments[0],from:3,to:2}]};
 assert.deepEqual(call({...req,direction:"arrival"},[{...rules[0],routes:[record,reverse]}]).nodes,[4,3,2,1]);
 assert.throws(()=>validateProgrammedSegment(record.segments));assert.equal(validateProgrammedSegment(record.segments,true).length,1);assert.equal(JSON.stringify(pack),before);
});

test("MMMX owner chart model-specific stand permissions match pinned source without widening generic codes",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),c=p.xpHeavyChart;
 assert.equal(c.operational,false);assert.equal(c.routeStatus,"chart-crosswalk-pending");
 assert.equal(c.stands.length,7);assert.ok(c.stands.every(s=>s.status==="matched"&&s.operational===false));
 assert.deepEqual(c.stands.filter(s=>s.modelIds.includes("a380-800")).map(s=>s.label),["33A","35A"]);
 assert.deepEqual(c.stands.filter(s=>s.modelIds.includes("747-8")).map(s=>s.label),["26","33A","35A","41A","43","45","46A"]);
 assert.deepEqual(c.stands.filter(s=>s.modelIds.includes("an-124")).map(s=>s.label),["41A","46A"]);
 assert.deepEqual(c.runwayEnds,["05R","23L"]);
 assert.equal(p.standCapacities.find(s=>s.featureId==="xp-stand/162").code,"D");
 assert.equal(p.standCapacities.find(s=>s.featureId==="xp-stand/167").code,"E");
 assert.ok(!c.stands.some(s=>s.label==="34A"));
});

import {draftXpMandatorySection} from "../src/xplaneMandatoryTaxi.js";
import {auditXpAirportMotion,auditXpGroundMotion} from "../src/xplaneTaxiNetworkAudit.js";
test("MMMX reusable motion audit and actual node authoring on pinned airport graph",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),before=JSON.stringify(p);
 const a=p.xpStandAccess.find(a=>a.networkEndNode),runway=p.features.find(f=>f.id==="xp-runway/1"),data={...p,graph:{...p.graph,positions:p.graph.positions.map(s=>s.featureId===a.standId?{...s,connectedNodeIds:[a.networkEndNode]}:s)}};
 const candidate=auditXpTaxiNetwork(p,{standId:a.standId,modelId:"a320-200",runwayId:runway.id}).paths.find(x=>x.direction==="departure"&&x.path?.nodes.length>=5);
 assert.ok(candidate);
 const anchors=candidate.path.nodes.slice(1,4),request={id:"MMMX-network-test-only",standId:a.standId,modelId:"a320-200",runwayId:runway.id,runwayEnd:"05R",runwayNodeId:candidate.runwayNodeId,direction:"departure",speedKt:22.5};
 const draft=draftXpMandatorySection(p,request,anchors,"Synthetic network test, not a chart approval");
 assert.equal(draft.status,"draft");assert.deepEqual(draft.segments.map(e=>e.from),anchors.slice(0,-1));
 const policies=[{airport:"MMMX",code:"C",routes:[draft]}];
 assert.throws(()=>stagedMandatoryTaxi(data,request,"C",computeTaxiRoute,policies),/not verified/);
 const verifiedForTest={...policies[0],routes:[{...draft,status:"verified"}]},path=stagedMandatoryTaxi(data,request,"C",computeTaxiRoute,[verifiedForTest]);
 assert.deepEqual(path.edges.slice(path.mandatorySection.firstEdge,path.mandatorySection.firstEdge+path.mandatorySection.edgeCount).map(({from,to,wayId})=>({from,to,wayId})),draft.segments.map(({from,to,wayId})=>({from,to,wayId})));
 assert.throws(()=>stagedMandatoryTaxi(data,{...request,blockedEdges:[draft.segments[0].from+":"+draft.segments[0].to]},"C",computeTaxiRoute,[verifiedForTest]));
 const motion=auditXpGroundMotion(data,path,"a320-200","departure");assert.equal(motion.status,"motion-sampled");assert.ok(motion.samples>0);
 const report=auditXpAirportMotion(p,["a320-200","767-300er","a350-900","747-8","a380-800"]);
 assert.equal(report.totalStands,205);assert.equal(report.productionReady,false);assert.equal(report.summary.length,5);
 assert.ok(report.summary[0].passed>0);assert.equal(report.summary[0].passed+report.summary[0].failed,3120);
 assert.equal(report.summary[3].passed,0);assert.equal(report.summary[3].blockedStands,7);
 assert.equal(report.summary[4].passed,0);assert.equal(report.summary[4].blockedStands,2);
 console.log("XP airport motion audit",JSON.stringify({airport:report.airport,summary:report.summary,productionReady:report.productionReady}));
 for(const failure of report.failures)console.log("XP motion audit failure",JSON.stringify(failure));
 for(const item of report.blocked)console.log("XP motion audit blocker",JSON.stringify(item));
 assert.equal(JSON.stringify(p),before);
});

import {draftXpMandatorySourceSection,xpSourceNodeIndex} from "../src/xplaneMandatoryTaxi.js";
import {auditXpNamedTaxiways} from "../src/xplaneTaxiNetworkAudit.js";
test("MMMX exact source node crosswalk and heavy-aircraft taxiway D movement candidates",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),before=JSON.stringify(p),index=xpSourceNodeIndex(p);
 const names=auditXpNamedTaxiways(p,["B","B7","C","C1","C2","D","D1","D4","E2","G","H","A1","A5","B3","SEI"],"747-8");
 assert.ok(names.find(n=>n.name==="D").compatible>0);assert.equal(names.find(n=>n.name==="D4").status,"missing-exact-name");assert.equal(names.find(n=>n.name==="SEI").status,"missing-exact-name");
 const rw=p.features.find(f=>f.id==="xp-runway/1"),rows=[];
 for(const modelId of ["747-8","a380-800"])for(const [direction,runwayEnd,sourceNodes] of [["departure","23L",[161,162,163,164]],["arrival","05R",[164,163,162,161]]]){
  const request={modelId,runwayId:rw.id,runwayEnd,direction};
  const draft=draftXpMandatorySourceSection(p,request,sourceNodes,"D corridor geometry fixture only; not a reviewed complete chart route");
  assert.equal(draft.status,"draft");assert.deepEqual(draft.sourceNodes,sourceNodes);
  assert.ok(draft.segments.every(e=>p.features.find(f=>f.id===e.wayId).ref==="D"));
  const path={nodes:sourceNodes.map(n=>index.get(n)),edges:draft.segments};
  const motion=auditXpGroundMotion(p,path,modelId,direction);assert.equal(motion.status,"motion-sampled");assert.equal(motion.operational,false);
  rows.push({modelId,direction,runwayEnd,sourceNodes,...motion});
 }
 assert.throws(()=>draftXpMandatorySourceSection(p,{modelId:"747-8",runwayId:rw.id,runwayEnd:"23L",direction:"departure"},[161,999999],"unknown node"));
 console.log("MMMX chart name crosswalk",JSON.stringify(names.map(({edges,...rest})=>rest)));
 console.log("MMMX heavy D movement candidates",JSON.stringify(rows));assert.equal(JSON.stringify(p),before);
});

import {auditXpStandEvidence} from "../src/xplaneTaxiNetworkAudit.js";
test("MMMX all 205 stands have source-indexed access evidence, including wide markings",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const before=JSON.stringify(source),p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),report=auditXpStandEvidence(p);
 assert.equal(report.total,205);assert.equal(report.screened,205);assert.equal(report.byStatus["diagnostic-handoff"],52);assert.equal(report.byStatus["pushback-only"],4);
 assert.equal(report.markingCandidates,2);assert.equal(report.productionReady,false);
 assert.equal(new Set(p.xpStandEvidence.map(e=>e.standId)).size,205);
 assert.ok(p.xpStandEvidence.every(e=>e.standId==="xp-stand/"+e.sourceIndex&&e.sourceName===source.stands[e.sourceIndex].name&&!e.operational));
 assert.ok(p.xpStandEvidence.filter(e=>e.markingCandidate).every(e=>e.markingCandidate.nativeEndNode&&p.graph.nodes[e.markingCandidate.nativeEndNode]));
 assert.ok(report.rows.every(e=>e.required.includes("arrival-access")&&!e.operational));assert.ok(p.graph.positions.every(s=>!s.connectedNodeIds.length));
 const {rows,...summary}=report;console.log("MMMX full stand access evidence",JSON.stringify(summary));for(const row of rows)console.log("XP stand access evidence",JSON.stringify(row));
 assert.equal(JSON.stringify(source),before);
});

test("MMMX seven heavy chart stands have separate geometry evidence without widening taxiways",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),before=JSON.stringify(source);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),rows=p.xpHeavyAccess;
 assert.equal(rows.length,7);assert.equal(rows.filter(r=>r.status==="ray-candidate").length,5);
 assert.deepEqual(rows.filter(r=>r.status==="unresolved").map(r=>r.label),["26","35A"]);
 assert.ok(rows.find(r=>r.label==="26").candidates.some(c=>c.taxiway==="B"&&c.blockers.includes("source-code-not-F")));
 assert.ok(rows.find(r=>r.label==="33A").candidates.some(c=>c.taxiway==="B"&&!c.blockers.length));
 assert.ok(rows.every(r=>!r.operational&&r.candidates.every(c=>!c.operational)));
 assert.ok(rows.flatMap(r=>r.candidates).flatMap(c=>c.turns).every(t=>t.samples.length>1&&t.samples.every((s,i)=>!i||s.s>t.samples[i-1].s)));
 assert.ok(p.graph.positions.every(s=>!s.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 console.log("MMMX heavy access geometry",JSON.stringify(rows.map(r=>({...r,candidates:r.candidates.map(c=>({...c,turns:c.turns.map(({samples,...t})=>t)}))}))));
});

test("MMMX Gate 26 and 35A curved reverse candidates retain exact source limits",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),before=JSON.stringify(source);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),[g26,g35]=p.xpCurvedHeavyAccess;
 assert.equal(g26.label,"26");assert.equal(g35.label,"35A");
 assert.equal(g26.candidates.length,1);assert.deepEqual(g26.candidates[0].sourceNodes,[67,68]);assert.equal(g26.candidates[0].sourceCode,"E");assert.ok(g26.candidates[0].blockers.includes("source-code-not-F"));
 assert.deepEqual(g35.candidates[0].sourceNodes,[63,65]);assert.equal(g35.candidates[0].sourceCode,"F");
 for(const row of [g26,g35])for(const c of row.candidates){
  assert.equal(c.operational,false);assert.ok(c.minimumRadiusM>=25);assert.ok(c.blockers.includes("aircraft-envelope-unverified"));
  const f=p.features.find(f=>f.id==="xp-edge/"+c.edgeIndex);assert.equal(f.xpMaxCode,c.sourceCode);assert.deepEqual(f.xpSourceNodes,c.sourceNodes);
  assert.ok(c.samples.every((s,i)=>!i||s.s>c.samples[i-1].s&&s.coordinates[1]<=c.samples[i-1].coordinates[1]+1e-10));
  assert.ok(Math.abs((c.samples[0].heading-source.stands[row.standIndex].headingTrue+540)%360-180)<1e-6);
 }
 assert.ok(p.graph.positions.every(s=>!s.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 console.log("MMMX curved heavy access",JSON.stringify(p.xpCurvedHeavyAccess.map(r=>({...r,candidates:r.candidates.map(({samples,...c})=>c)}))));
});

import {surfaceEdgeAllowed as scopedSurfaceEdgeAllowed} from "../src/airportSurfacePolicy.js";
test("MMMX Gate 26 scoped 747-8 pushback and eastbound B7 candidate sequence",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(x=>/^1\s/.test(x)),raw.findIndex(x=>/^99\s*$/.test(x))),1200),before=JSON.stringify(source);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),q=p.xpGate26Sequence;
 const f=p.features.find(f=>f.id==="xp-edge/92"),edge={wayId:f.id,from:f.nodeIds[0],to:f.nodeIds[1]},ctx={standId:"xp-stand/25",direction:"departure",purpose:"pushback"};
 assert.equal(f.xpMaxCode,"E");assert.equal(q.effectiveTowCode,"F");
 assert.ok(scopedSurfaceEdgeAllowed(p,edge,"747-8","tow",ctx));
 assert.ok(!scopedSurfaceEdgeAllowed(p,edge,"747-8","taxi",ctx));
 assert.ok(!scopedSurfaceEdgeAllowed(p,edge,"747-8","tow"));
 assert.ok(!scopedSurfaceEdgeAllowed(p,edge,"a380-800","tow",ctx));
 assert.ok(!scopedSurfaceEdgeAllowed(p,edge,"747-8","tow",{...ctx,standId:"xp-stand/33"}));
 assert.ok(!scopedSurfaceEdgeAllowed(p,{...edge,from:edge.to,to:edge.from},"747-8","tow",ctx));
 assert.ok(!scopedSurfaceEdgeAllowed({...p,eligibleForProduction:true},edge,"747-8","tow",ctx));
 assert.equal(q.straightLeadM,15);assert.ok(q.finalHeading>45&&q.finalHeading<90&&q.headingDelta<.1);
 assert.ok(q.links.every(l=>l.allowed));assert.deepEqual(q.crossings.map(x=>x.runway),["05L/23R","05R/23L"]);
 assert.ok(q.crossings.every(c=>c.clearance==="required-not-granted"));assert.equal(q.forwardAllowed,false);
 assert.ok(q.envelope.samples>100);assert.equal(q.operational,false);
 assert.ok(p.graph.positions.every(s=>!s.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 console.log("MMMX Gate 26 pushback sequence",JSON.stringify(q));
});

import {AIRCRAFT as contourCatalog,NEW_NATIVE_IDS,AIRBUS_NEW_IDS} from "../src/aircraft.js";
const addedContourIds=new Set(["a350-900ulr",...NEW_NATIVE_IDS.filter(id=>!AIRBUS_NEW_IDS.includes(id))]);
import {aircraftContour,diagnosticContourModel,contourProbePoints} from "../src/aircraftContourDiagnostics.js";
import {auditXpFleetContours} from "../src/xplaneFleetContourAudit.js";
import {previewMMMX as contourPreview} from "../src/xplanePreview.js";
test("Every aircraft catalog model has a distinct scaled diagnostic contour and tug",()=>{
 for(const model of contourCatalog){
  const m=diagnosticContourModel(model);assert.ok(m,model.id);
  const c=aircraftContour(model,{x:0,y:0,heading:0}),all=c.shapes.flatMap(s=>s.points);
  assert.ok(Math.abs(Math.max(...all.map(x=>x.x))-m.wingspanM/2)<1e-8,model.id);
  assert.ok(Math.abs(Math.max(...all.map(x=>x.y))-m.lengthM/2)<1e-8,model.id);
  const tow=aircraftContour(model,{x:100,y:200,heading:135},true);
  assert.ok(tow.tugId&&tow.shapes.some(s=>s.name==="tug"));
  assert.ok(contourProbePoints(tow).every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
  assert.equal(tow.approximate,true);
 }
 assert.equal(diagnosticContourModel({id:"unmapped"}),null);
});
test("MMMX shared-path contour stress test includes every aircraft model, not operational clearance",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),before=JSON.stringify(source);
 const p=contourPreview(source,42),q=auditXpFleetContours({code:"MMMX",source:"x-plane-apt.dat",eligibleForProduction:false,lat:19.436,lng:-99.072},p);
 assert.equal(q.total,contourCatalog.length);assert.equal(q.sampled,q.total);assert.equal(q.missing,0);
 assert.ok(q.rows.every(r=>!r.operational&&r.pushback.tugId&&r.taxiOut.tugId===null&&r.pushback.samples>0&&r.taxiOut.samples>0));
 assert.equal(JSON.stringify(source),before);
 console.log("MMMX complete fleet contour diagnostic",JSON.stringify({total:q.total,sampled:q.sampled,rows:q.rows.map(r=>({modelId:r.modelId,dimensionStatus:r.pushback.dimensionStatus,pushback:r.pushback.coupledOutside,taxiOut:r.taxiOut.coupledOutside,runway:r.pushback.runwayOverlap+r.taxiOut.runwayOverlap}))}));
});

import {auditXpCompatibleStandContours,xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
// Gate 67 is the only intentionally changed stand. Verify the added pairs
// against the former C limit, rather than weakening the historical count.
function assertGate67InventoryDelta(pack,source,eligibleRows){
 const i=source.stands.findIndex(s=>s.name==="T2 Gate 67"),standId="xp-stand/"+i;
 assert.ok(i>=0);assert.equal(source.stands[i].sourceMaxCode,"C");assert.equal(source.stands[i].maxCode,"E");
 const priorSource={...source,stands:source.stands.map((s,j)=>j===i?{...s,maxCode:"C"}:s)};
 const priorPack={...pack,standCapacities:pack.standCapacities.map(s=>s.featureId===standId?{...s,code:"C"}:s)};
 const added=contourCatalog.filter(m=>!addedContourIds.has(m.id)&&xpDiagnosticStandCompatibility(pack,source,m,i).eligible&&!xpDiagnosticStandCompatibility(priorPack,priorSource,m,i).eligible);
 assert.equal(added.length,42);
 const eligible=new Set(eligibleRows.map(r=>r.modelId+"/"+r.standId));
 for(const m of added)assert.ok(eligible.has(m.id+"/"+standId));
 assert.equal(eligibleRows.length-added.length,6224);
}

test("MMMX complete catalog stand matrix screens size, source type, chart models and individual geometry",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),before=JSON.stringify(source);
 const pack=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),preview=contourPreview(source,42);
 const q=auditXpCompatibleStandContours(pack,source,preview,contourCatalog);
 assert.equal(q.total,contourCatalog.length*source.stands.length);assertGate67InventoryDelta(pack,source,q.rows.filter(r=>!addedContourIds.has(r.modelId)&&r.status!=="excluded"));assert.ok(q.rows.some(r=>r.modelId==="a350-900ulr"&&r.status!=="excluded"));assert.equal(q.productionReady,false);
 assert.equal(q.rows.filter(r=>r.modelId==="747-8"&&r.status!=="excluded").length,7);
 assert.equal(q.rows.filter(r=>r.modelId==="a380-800"&&r.status!=="excluded").length,2);
 assert.ok(q.rows.every(r=>!r.operational&&r.arrivalStatus==="unverified"));
 assert.equal(q.rows.filter(r=>r.status==="excluded").length,q.total-q.eligible);
 assert.ok(q.rows.some(r=>r.status==="departure-sampled"));assert.ok(q.rows.some(r=>r.status==="heavy-pushback-sampled"));
 assert.ok(q.rows.filter(r=>r.taxiOut).every(r=>r.taxiOut.tugId===null&&r.pushback.tugId));
 assert.ok(pack.graph.positions.every(p=>!p.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 console.log("MMMX compatible stand contour matrix",JSON.stringify({total:q.total,eligible:q.eligible,byStatus:q.byStatus,excludedByReason:q.excludedByReason,blockedByReason:q.blockedByReason}));
 // Report compact actionable counts by aircraft and reason instead of thousands of log lines.
 for(const model of contourCatalog){
  const rows=q.rows.filter(r=>r.modelId===model.id&&r.status!=="excluded"),counts=rows.reduce((o,r)=>(o[r.status]=(o[r.status]||0)+1,o),{});
  console.log("MMMX model stand contour",JSON.stringify({modelId:model.id,counts,blocked:rows.filter(r=>r.status==="blocked"||r.status==="departure-geometry-flagged").map(r=>({standId:r.standId,reason:r.reason}))}));
 }
});

import {auditXpIndependentStandAccess,xpContourSurface as accessSurface} from "../src/xplaneFleetContourAudit.js";
import {buildXpStandAccessCandidates} from "../src/xplaneStandAccessTrial.js";
test("Independent forward stand access respects directed edges, capacity and hotzones",()=>{
 const surface={xy:c=>({x:c[0],y:c[1]}),ll:p=>[p.x,p.y],paved:p=>p.x>=-100&&p.x<=300&&p.y>=-200&&p.y<=200,runway:()=>false};
 const source={"nodes":[{"id":1,"coordinates":[0,0]},{"id":2,"coordinates":[120,0]}],"edges":[{"from":1,"to":2,"kind":"taxiway","maxCode":"C","oneway":true,"zones":[]}],"stands":[{"name":"Arrival","coordinates":[100,100],"headingTrue":0,"maxCode":"C"},{"name":"Departure","coordinates":[20,-100],"headingTrue":0,"maxCode":"C"}]};
 const [arrival]=buildXpStandAccessCandidates(source,surface,"C","arrival",[0]),[departure]=buildXpStandAccessCandidates(source,surface,"C","departure",[1]);
 assert.equal(arrival.networkSourceNode,1);assert.equal(departure.networkSourceNode,2);
 assert.deepEqual(arrival.samples.at(-1).coordinates,[100,100]);assert.deepEqual(departure.samples[0].coordinates,[20,-100]);
 assert.equal(buildXpStandAccessCandidates(source,surface,"D","arrival").length,0);
 assert.equal(buildXpStandAccessCandidates({...source,edges:[{...source.edges[0],zones:[{runways:["05"]}]}]},surface,"C","arrival").length,0);
});
test("MMMX independent forward arrival and remote departure candidates for the full compatible fleet",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(x=>/^1\s/.test(x)),raw.findIndex(x=>/^99\s*$/.test(x))),1200),before=JSON.stringify(source);
 const pack=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),preview=contourPreview(source,42),surface=accessSurface(preview,{lat:pack.lat,lng:pack.lng});
 const candidates=buildXpStandAccessCandidates(source,surface,"C","arrival");
 assert.ok(candidates.length>0);
 for(const c of candidates){const s=source.stands[c.standIndex],last=c.samples.at(-1),e=source.edges[c.edgeIndex];
  assert.ok(Math.hypot(last.coordinates[0]-s.coordinates[0],last.coordinates[1]-s.coordinates[1])<1e-8);
  assert.ok(Math.abs((last.heading-s.headingTrue+540)%360-180)<1e-6);
  assert.ok(c.samples.every((p,i)=>!i||p.s>c.samples[i-1].s));
  assert.ok(e.maxCode>="C"&&!e.zones.length);assert.equal(c.operational,false);
 }
 const q=auditXpIndependentStandAccess(pack,source,preview,contourCatalog);
 assertGate67InventoryDelta(pack,source,q.rows.filter(r=>!addedContourIds.has(r.modelId)));assert.ok(q.rows.some(r=>r.modelId==="a350-900ulr"));assert.equal(q.productionReady,false);
 assert.equal(Object.values(q.arrival).reduce((a,b)=>a+b,0),q.eligible);
 assert.equal(Object.values(q.departure).reduce((a,b)=>a+b,0),q.eligible);
 assert.ok(q.rows.every(r=>!r.operational&&r.blockers.includes("external-contour-and-obstacle-clearance")));
 assert.ok(q.rows.filter(r=>r.scope==="chart-model-match").every(r=>r.departure.status==="mandatory-procedure-pending"&&r.blockers.includes("mandatory-chart-route")));
 assert.ok(pack.graph.positions.every(p=>!p.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 console.log("MMMX independent stand access matrix",JSON.stringify({eligible:q.eligible,arrival:q.arrival,departure:q.departure}));
 const findings=summarizeXpAccessFindings(q);
 for(const direction of ["arrival","departure"]){assert.equal(Object.values(findings[direction].counts).reduce((a,b)=>a+b,0),q.eligible);console.log("MMMX access findings",JSON.stringify({direction,counts:findings[direction].counts,coverage:findings[direction].coverage}));}
 for(const m of contourCatalog){const rows=q.rows.filter(r=>r.modelId===m.id),count=k=>rows.reduce((o,r)=>(o[r[k].status]=(o[r[k].status]||0)+1,o),{});console.log("MMMX model independent access",JSON.stringify({modelId:m.id,arrival:count("arrival"),departure:count("departure"),unresolved:rows.filter(r=>r.arrival.status==="no-access-candidate").map(r=>r.standId)}));}
});

import {recoverXpStandAccessCandidates} from "../src/xplaneStandAccessTrial.js";
test("Extended stand access recovers distant candidates without relaxing size or hotzones",()=>{
 const source={"nodes":[{"id":1,"coordinates":[0,0]},{"id":2,"coordinates":[240,0]}],"edges":[{"from":1,"to":2,"kind":"taxiway","maxCode":"C","oneway":true,"zones":[]}],"stands":[{"name":"Far","coordinates":[220,220],"headingTrue":0,"maxCode":"C"}]},surface={xy:c=>({x:c[0],y:c[1]}),ll:p=>[p.x,p.y],paved:p=>p.x>=-100&&p.x<=500&&p.y>=-300&&p.y<=400,runway:()=>false};
 assert.equal(buildXpStandAccessCandidates(source,surface,"C","arrival",[0]).length,0);
 const [c]=recoverXpStandAccessCandidates(source,surface,"C","arrival",[0]);assert.equal(c.searchStage,"extended");assert.equal(c.networkSourceNode,1);assert.deepEqual(c.samples.at(-1).coordinates,[220,220]);assert.equal(c.operational,false);
 assert.equal(recoverXpStandAccessCandidates(source,surface,"D","arrival",[0]).length,0);
 assert.equal(recoverXpStandAccessCandidates({...source,edges:[{...source.edges[0],zones:[{runways:["05"]}]}]},surface,"C","arrival",[0]).length,0);
});

import {diagnosticGroundContacts} from "../src/aircraftContourDiagnostics.js";
import {auditXpContourPath} from "../src/xplaneFleetContourAudit.js";
import {buildXpObstacleProbe} from "../src/xplaneObstacleDiagnostics.js";
test("Every aircraft has explicitly estimated wheel contact probes, separate from aircraft contour",()=>{
 for(const model of contourCatalog){const a=diagnosticGroundContacts(model),b=diagnosticGroundContacts(model,true);
  assert.equal(a.verified,false);assert.equal(a.status,"estimated-contact-groups");
  assert.ok(a.contacts.length>=3&&a.contacts.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.y)));
  assert.equal(b.contacts.filter(c=>c.name==="tug-contact").length,4);
 }
});
test("Obstacle polygon crossing and interior hit detection do not certify absent coverage",()=>{
 const xy=c=>({x:c[0],y:c[1]}),shape=[{x:-1,y:-1},{x:1,y:-1},{x:1,y:1},{x:-1,y:1}];
 const probe=buildXpObstacleProbe([{id:"small",ring:[[.1,.1],[.2,.1],[.2,.2],[.1,.2]]},{id:"cross",ring:[[-2,-.1],[2,-.1],[2,.1],[-2,.1]]}],xy);
 assert.deepEqual(probe.hits(shape),["small","cross"]);assert.equal(probe.coverageVerified,false);
 assert.equal(buildXpObstacleProbe([],xy).status,"no-obstacle-data");
});
test("Contour audit separates estimated ground contact from lateral overhang and obstacle evidence",()=>{
 const model=contourCatalog.find(m=>m.id==="747-8"),samples=[{coordinates:[0,0],heading:0,s:0},{coordinates:[0,4],heading:0,s:4}],xy=c=>({x:c[0],y:c[1]});
 const surface={xy,paved:p=>Math.abs(p.x)<15,runway:()=>false,obstacles:buildXpObstacleProbe([],xy)};
 const a=auditXpContourPath(model,samples,surface,false,{includeEstimatedContacts:true});
 assert.equal(a.gearOutside,0);assert.ok(a.overhangWithContactsOnPavement>0);assert.ok(a.coupledOutside>0);
 assert.equal(a.gearClearance,"unverified");assert.equal(a.obstacleDataStatus,"no-obstacle-data");assert.equal(a.obstacleClearance,"unverified");
 const b=auditXpContourPath(model,samples,{...surface,paved:p=>Math.abs(p.x)<2,obstacles:buildXpObstacleProbe([{id:"obstacle",ring:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]}],xy)},false,{includeEstimatedContacts:true});
 assert.ok(b.gearOutside>0&&b.obstacleOverlap>0);assert.deepEqual(b.obstacleIds,["obstacle"]);assert.equal(b.operational,false);
});

import {summarizeXpAccessFindings} from "../src/xplaneFleetContourAudit.js";
test("Access findings prioritize external contour, centerline and obstacles, not estimated wheel contacts",()=>{
 const c={gearClearance:"unverified",obstacleClearance:"unverified",obstacleDataStatus:"no-obstacle-data",coupledOutside:2,overhangOnly:2,gearOutside:1,approximate:true};
 const rows=[{arrival:{status:"no-access-candidate"}},{arrival:{contour:c}},{arrival:{contour:{...c,centerlineOutside:1}}},{arrival:{contour:{...c,obstacleOverlap:1,gearOutside:1}}}].map((r,i)=>({...r,standId:"s"+i,modelId:"m",departure:{status:"pushback-procedure-required"}}));
 const f=summarizeXpAccessFindings({eligible:4,rows});
 assert.deepEqual(f.arrival.counts,{"no-access-candidate":1,"lateral-overhang-only":1,"centerline-off-pavement":1,"mapped-obstacle-overlap":1});
 assert.equal(f.arrival.coverage.obstacleDataMissing,3);assert.equal(f.arrival.coverage.contourApproximate,3);assert.equal(f.productionReady,false);
});

test("Default contour audit does not require estimated wheel geometry or drop external protection",()=>{
 const model=contourCatalog.find(m=>m.id==="747-8"),samples=[{coordinates:[0,0],heading:0,s:0},{coordinates:[0,4],heading:0,s:4}],xy=c=>({x:c[0],y:c[1]});
 const surface={xy,paved:p=>Math.abs(p.x)<15,runway:()=>false,obstacles:buildXpObstacleProbe([],xy)};
 const a=auditXpContourPath(model,samples,surface,false);
 assert.equal(a.gearContactStatus,"not-requested");assert.equal(a.gearOutside,null);assert.ok(a.overhangOnly>0&&a.coupledOutside>0);assert.equal(a.obstacleClearance,"unverified");assert.equal(a.operational,false);
 const b=auditXpContourPath(model,samples,surface,false,{includeEstimatedContacts:true});assert.equal(b.gearOutside,0);assert.equal(b.coupledOutside,a.coupledOutside);assert.equal(b.overhangOnly,a.overhangOnly);
});

import {buildXpBaselineMovement} from "../src/xplaneBaselineMovement.js";
test("MMMX first functional A320 slice joins independent stand paths to native taxi routes without enabling production",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),before=JSON.stringify(source);
 const pack=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1),preview=contourPreview(source,42),graphBefore=JSON.stringify(pack.graph);
 const result=buildXpBaselineMovement(pack,source,preview,{runwayEnd:"05R"});
 assert.equal(result.status,"baseline-paths-ready",JSON.stringify(result.failures));assert.equal(result.operational,false);
 assert.equal(result.modelId,"a320-200");assert.ok(result.departure.pushback.length>1&&result.departure.taxiOut.length>1&&result.arrival.taxiIn.length>1);
 assert.ok(result.departure.network.path.nodes.length>1&&result.arrival.network.path.nodes.length>1);
 assert.ok(result.departure.network.headingChangeDeg<=90&&result.arrival.network.headingChangeDeg<=90);
 assert.ok(result.blockers.includes("native-controller-acceptance"));
 assert.equal(JSON.stringify(pack.graph),graphBefore);assert.equal(JSON.stringify(source),before);
 // The 747-8 now has its own diagnostic profiles. Being able to build a
 // staged path must not confer controller acceptance or production admission.
 const heavy=buildXpBaselineMovement(pack,source,preview,{modelId:"747-8"});
 assert.equal(heavy.modelId,"747-8");assert.equal(heavy.operational,false);
 assert.equal(heavy.productionReady,false);
 assert.throws(()=>buildXpBaselineMovement(pack,source,preview,{modelId:"not-a-model"}),/Unsupported baseline movement model/);
 console.log("MMMX first functional slice",JSON.stringify({stand:result.standId,model:result.modelId,runway:result.runwayEnd,departureNodes:result.departure.network.path.nodes,arrivalNodes:result.arrival.network.path.nodes,blockers:result.blockers}));
});


import {stageXpPoeDeparture} from "../src/xplanePoeGround.js";
import {initLiveProgressiveDayFromOccupancy,advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
import {prepareProgressiveGround as prepareXpNativeGround} from "../src/progressiveGround.js";
test("MMMX staged A320 enters native POE tug and taxi lifecycle and stops before Tower",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const home={id:42,icao:"MMMX",ident:"MMMX",iata:"MEX",lat:19.436,lng:-99.072,type:"large_airport",zone:"UTC"};
 const pack=stageXpInfrastructure(source,home,1),preview=contourPreview(source,42),before=JSON.stringify(pack);
 const stage=stageXpPoeDeparture(pack,source,preview);
 console.log("MMMX native POE admission",JSON.stringify({status:stage.status,stand:stage.stand?.id,failures:stage.failures}));
 assert.equal(stage.status,"ready",JSON.stringify(stage.failures));
 assert.equal(stage.productionReady,false);
 const start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=start+420*minute;
 const destination={id:43,icao:"MMMY",ident:"MMMY",iata:"MTY",lat:25.778,lng:-100.107,zone:"UTC"};
 const route={id:1,origin:home,destination,flightNumber:"1001",departure:"05:00",days:[0],timeBasis:"utc",modelIds:["a320-200"],blockMinutes:110,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId:"a320-200",location:home,acquiredAt:start,registration:"XP-TEST",options:{},testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1}},runways=source.runways.map(r=>({le:r.ends[0].ident,he:r.ends[1].ident,lePoint:{lat:r.ends[0].coordinates[1],lng:r.ends[0].coordinates[0]},hePoint:{lat:r.ends[1].coordinates[1],lng:r.ends[1].coordinates[0]},surface:"ASP",closed:false}));
 const environmentAt=at=>({wall:at,runways:{42:runways},winds:{},stands:{42:[stage.stand]}});
 const ctx={profile,data:pack,mappedAirports:[home],environmentAt,towerEnabled:false,xpStagingDeparture:stage};
 assert.equal(prepareXpNativeGround({...ctx,towerEnabled:true},route,"a320-200",stage.stand,scheduled).stage,"Blocked");
 assert.equal(prepareXpNativeGround({...ctx,xpStagingDeparture:undefined},route,"a320-200",stage.stand,scheduled).stage,"Blocked");
 assert.equal(prepareXpNativeGround(ctx,route,"747-8",stage.stand,scheduled).stage,"Blocked");
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 assert.equal(Object.keys(initial.records).length,1);
 const midway=advanceLiveProgressiveDay(initial,scheduled+60*1000,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(midway)),target,ctx);
 const final=advanceLiveProgressiveDay(initial,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview;
 console.log("MMMX native POE outbound",JSON.stringify({stand:stage.stand.id,phase:final.tails[0].phase,stage:g?.stage,reason:g?.reason,actual:row.actual,pose:g?.pose,limit:g?.motion?.kind}));
 assert.equal(final.tails[0].phase,"Holding point",JSON.stringify({stage:g?.stage,reason:g?.reason,actual:row.actual}));
 assert.equal(g.motion.complete,true);assert.equal(g.motion.v,0);assert.equal(g.motion.kind,"holding point");assert.equal(g.tugService,undefined);
 assert.ok(row.actual.OUT>=scheduled);assert.equal(row.actual.OFF,undefined);assert.equal(row.actual.ON,undefined);assert.equal(row.actual.IN,undefined);
 assert.deepEqual(g.runwayIntrusion,[]);assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.deepEqual(r.groundPreview.motion,g.motion);
 assert.equal(JSON.stringify(pack),before);
});


import {xpDepartureRunways} from "../src/xplanePoeGround.js";
test("MMMX staged A320 uses native Tower line-up, takeoff and actual OFF",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const home={id:42,icao:"MMMX",ident:"MMMX",iata:"MEX",lat:19.436,lng:-99.072,elevationFt:source.elevationFt,type:"large_airport",zone:"UTC"};
 const pack=stageXpInfrastructure(source,home,1),preview=contourPreview(source,42),before=JSON.stringify(pack);
 const stage=stageXpPoeDeparture(pack,source,preview,{towerTrial:true});
 console.log("MMMX staged Tower admission",JSON.stringify({status:stage.status,stand:stage.stand?.id,node:stage.taxi?.runwayNodeId,failures:stage.failures}));
 assert.equal(stage.status,"ready",JSON.stringify(stage.failures));assert.equal(stage.productionReady,false);
 const start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=start+390*minute;
 const destination={id:43,icao:"MMMY",ident:"MMMY",iata:"MTY",lat:25.778,lng:-100.107,zone:"UTC"};
 const route={id:1,origin:home,destination,flightNumber:"1001",departure:"05:00",days:[0],timeBasis:"utc",modelIds:["a320-200"],blockMinutes:110,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId:"a320-200",location:home,acquiredAt:start,registration:"XP-TEST",options:{},testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1}},runways=xpDepartureRunways(source);
 const environmentAt=at=>({wall:at,runways:{42:runways},winds:{},stands:{42:[stage.stand]}});
 const ctx={profile,data:pack,mappedAirports:[home],environmentAt,towerEnabled:true,departureEnabled:false,landingEnabled:false,xpStagingDeparture:stage};
 assert.equal(prepareXpNativeGround({...ctx,departureEnabled:true},route,"a320-200",stage.stand,scheduled).stage,"Blocked");
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 const mid=advanceLiveProgressiveDay(initial,scheduled+60*1000,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),target,ctx),final=advanceLiveProgressiveDay(initial,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview,z=g?.tower;
 console.log("MMMX native Tower takeoff",JSON.stringify({phase:final.tails[0].phase,stage:g?.stage,reason:g?.reason,towerWait:g?.towerWait,actual:row.actual,tower:z?.stage,runway:z?.plan?.ident,pose:g?.pose}));
 assert.equal(z?.stage,"Handoff",JSON.stringify({stage:g?.stage,reason:g?.reason,towerWait:g?.towerWait}));
 assert.equal(z.plan.ident,"05R");assert.ok(row.actual.OUT>=scheduled&&z.grantedAt>row.actual.OUT&&z.linedUpAt>=z.grantedAt&&z.rollAt>=z.linedUpAt&&row.actual.OFF>z.rollAt&&z.handoffAt>row.actual.OFF);
 assert.equal(g.pose.airborne,true);assert.ok(g.pose.aglFt>=1000);
 assert.equal(row.actual.ON,undefined);assert.equal(row.actual.IN,undefined);
 assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.equal(JSON.stringify(pack),before);
});
