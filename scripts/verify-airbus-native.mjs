// Test-only virtual catalogue: exactly one pending model is offered in this
// process. Never writes source files or enables an offer in the shipped app.
// Node >=22.15 registerHooks; no third-party dependency.
import fs from "node:fs";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {AIRBUS_PENDING_IDS,getAircraft} from "../src/aircraft.js";
const id=process.argv[2],dir="airbus-native-results",sha=x=>createHash("sha256").update(x).digest("hex");
fs.mkdirSync(dir,{recursive:true});
const result={modelId:id,revision:process.env.GITHUB_SHA??null,scope:"isolated test-only purchase and MMMX/MMMY native operations; no production admission",status:"preparing",purchase:{status:"not-run"},preflight:null,simulatedMinutes:0,expectedLegs:8,completed:0,replayVerified:false,productionReady:false,legs:[]};
const save=()=>fs.writeFileSync(dir+"/summary.json",JSON.stringify(result,null,2));
save();
try{
 const original=getAircraft(id);
 assert.ok(AIRBUS_PENDING_IDS.includes(id)&&original?.integrationPending&&!original.marketEligible&&original.gamePriceUsd===null,"Pending model required");
 // A query-qualified module is used for the real catalogue in this isolated
 // process; redirect dependencies to it without altering the file on disk.
 const target=new URL("../src/aircraft.js",import.meta.url).href,virtual=target+"?isolated-airbus-test="+encodeURIComponent(id);
 registerHooks({
  resolve(specifier,context,nextResolve){const r=nextResolve(specifier,context);if(r.url===target&&context.parentURL!==import.meta.url)return {...r,url:virtual};return r;},
  load(url,context,nextLoad){
   if(url!==virtual)return nextLoad(url,context);
   const raw=fs.readFileSync(fileURLToPath(target),"utf8"),anchor="marketEligible:price!==null,gamePriceUsd:price===null?null:price*1000000";
   assert.ok(raw.includes(anchor),"Catalogue test adapter no longer matches");
   const selected=JSON.stringify(id),source=raw.replace(anchor,"marketEligible:id==="+selected+"||price!==null,gamePriceUsd:id==="+selected+"?AIRCRAFT_PROFILES[id].proposedGamePriceUsd:price===null?null:price*1000000");
   return {format:"module",source,shortCircuit:true};
  }
 });
 const {getAircraft:labModel}=await import(virtual),model=labModel(id);
 assert.ok(model.marketEligible&&model.gamePriceUsd===original.proposedGamePriceUsd);
 assert.ok(!getAircraft(id).marketEligible,"Original catalogue changed");
 const {purchaseAircraftCart,cartAction,validateFleet,validateFleetBalance}=await import("../src/fleet.js");
 const {defaultCabin}=await import("../src/cabin.js"),{defaultOptions,orderQuote}=await import("../src/aircraftOrder.js");
 const {standTypeCompatibility}=await import("../src/gatePlanning.js");
 const {createXpEnduranceScenario}=await import("../src/xpEnduranceScenario.js");
 const {advanceLiveProgressiveDay,liveLabReport,liveLabMarkers}=await import("../src/progressiveLiveLab.js");
 const start=Date.UTC(2026,11,7),MIN=60000,base={id:42,icao:"MMMX",ident:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072,zone:"UTC",type:"large_airport"};
 const cabin=defaultCabin(model),options=defaultOptions(id),quote=orderQuote(model,cabin,options);
 const initial={airlineIcao:"TST",homebase:base,fleet:[],airlineCabins:[],startingCapital:quote.total+1000000,balance:quote.total+1000000,operatingNetUsd:0,createdAt:start,airportPreferences:[],groundProfiles:[],blockHistory:[]};
 const buy=(p,standId)=>purchaseAircraftCart(p,cartAction([{modelId:id,registrations:["XA-TST"],deliveryStandIds:[standId],liveryId:null,cabin,options,maxTaxiSpeedKt:22}]),start);
 // Cart/financial path independently exercised before airport preflight.
 const purchased=buy(initial,"isolated-test-stand");
 assert.equal(purchased.balance,1000000);assert.equal(purchased.fleet.length,1);assert.equal(purchased.fleet[0].pricePaid,quote.total);assert.equal(purchased.fleet[0].modelId,id);assert.equal(purchased.fleet[0].liveryId,null);
 const restored=validateFleet(JSON.parse(JSON.stringify(purchased.fleet)),"TST");assert.deepEqual(restored,purchased.fleet);assert.equal(validateFleetBalance(purchased.startingCapital,purchased.balance,restored),1000000);
 assert.throws(()=>buy(purchased,"isolated-test-stand"));assert.throws(()=>buy({...initial,startingCapital:0,balance:0},"isolated-test-stand"));
 assert.equal(initial.fleet.length,0);assert.equal(initial.balance,quote.total+1000000);
 result.purchase={status:"passed",quote:quote.total,seats:model.maxPassengers,registration:restored[0].registration,saveRestore:true,negativeChecks:true,delivery:"not-yet-validated"};save();
 const files=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"],raw=files.map(f=>fs.readFileSync(f,"utf8"));
 result.source=files.map((file,i)=>({file,sha256:sha(raw[i])}));
 const lab=createXpEnduranceScenario(...raw,{modelId:id,purchase:(p,departureStand,arrivalStand)=>{
  const purchasedAtStand=buy({...initial,homebase:p.homebase},departureStand.id);
  const compatibility=standTypeCompatibility({...p,fleet:purchasedAtStand.fleet},p.homebase.id,id,arrivalStand,false);
  assert.ok(compatibility.ok,"Delivery stand incompatible: "+compatibility.reason);
  result.purchase.delivery="compatible staged stand; initialized by native occupancy adapter";result.purchase.standId=departureStand.id;save();
  return {...p,...purchasedAtStand,routes:p.routes,unlimitedTestFunds:false};
 }});
 result.preflight=lab.preflight;
 const {scenario,ctx}=lab,packHashes=Object.fromEntries(Object.entries(ctx.groundByAirport).map(([k,p])=>[k,sha(JSON.stringify(p))]));
 let state=lab.initial,checkpoint=null,prior=new Map();const keys=["OUT","OFF","ON","IN"],finite=Number.isFinite,rowsOf=s=>Object.values(s.records).sort((a,b)=>a.scheduled-b.scheduled);
 assert.equal(rowsOf(state).length,8);assert.ok(rowsOf(state).every(r=>r.aircraftId===1),"Eight legs not assigned");
 const trace=dir+"/samples.jsonl";fs.writeFileSync(trace,"");
 result.status="running";save();
 for(let m=5;m<=2880;m+=5){
  state=advanceLiveProgressiveDay(state,start+m*MIN,ctx);
  const rows=rowsOf(state),report=liveLabReport(state,scenario),markers=liveLabMarkers(state,scenario);
  result.simulatedMinutes=m;result.completed=rows.filter(r=>finite(r.actual.IN)).length;result.legs=rows.map(r=>({number:r.number,scheduled:r.scheduled,actual:r.actual,originId:r.originId,destinationId:r.destinationId,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason??r.groundPreview?.towerWait??r.activationWait,arrivalStand:r.arrivalStand?.stand?.label,departureStand:r.groundPreview?.stand?.label,arrivalRunway:r.groundPreview?.landing?.plan?.ident,exitSpeedKt:r.groundPreview?.landing?.exit?.entrySpeedKt,goArounds:r.groundPreview?.approach?.goAroundCount??0}));
  const sample={minute:m,completed:result.completed,phase:state.tails[0]?.phase,blocked:report.blocked,waiting:report.waiting,runwayIntrusions:report.runwayIntrusions,active:result.legs.find(r=>r.actual.OUT!=null&&r.actual.IN==null)??null};result.latest=sample;fs.appendFileSync(trace,JSON.stringify(sample)+"\n");
  assert.equal(state.cursor,start+m*MIN);assert.equal(state.tails.length,1);assert.equal(report.runwayIntrusions,0,"Sampled unauthorized runway intrusion");assert.ok(markers.every(x=>[x.lat,x.lng,x.heading].every(finite)));
  for(const [i,r] of rows.entries()){
   const k=r.routeId+":"+r.scheduled,old=prior.get(k)||{};
   for(const [j,key] of keys.entries()){if(finite(old[key]))assert.equal(r.actual[key],old[key]);if(finite(r.actual[key]))assert.ok(j===0?r.actual[key]>=r.scheduled:finite(r.actual[keys[j-1]])&&r.actual[key]>r.actual[keys[j-1]],"Invalid OOOI");}
   if(i&&finite(r.actual.OUT))assert.ok(finite(rows[i-1].actual.IN)&&r.actual.OUT>rows[i-1].actual.IN,"Departure before actual prior IN");prior.set(k,{...r.actual});
  }
  if(m===1440){checkpoint=JSON.parse(JSON.stringify(state));fs.writeFileSync(dir+"/checkpoint-24h.json",JSON.stringify(checkpoint));}
  if(m===1500){let restored=checkpoint;for(let n=1445;n<=1500;n+=5)restored=advanceLiveProgressiveDay(restored,start+n*MIN,ctx);assert.deepEqual(restored,state,"24h checkpoint replay diverged");result.replayVerified=true;}
  if(m===5||m%60===0){save();console.log("AIRBUS NATIVE",JSON.stringify({id,...sample}));}
 }
 assert.equal(result.completed,8,"Not all eight legs completed");assert.ok(result.replayVerified);
 assert.equal(state.tails[0].airportId,42);assert.equal(state.parkedStands?.[1]?.id,lab.homeStandId);
 for(const [i,r] of rowsOf(state).entries()){const g=r.groundPreview;assert.equal(r.arrivalStand?.stand?.id,i%2?lab.homeStandId:lab.destStandId);assert.ok(g?.landing?.vacatedAt>r.actual.ON&&g.landing.vacatedAt<r.actual.IN);assert.equal(g.taxiIn?.maxTaxiSpeedKt,22);if(i)assert.equal(r.turnaround?.onBlockAt,rowsOf(state)[i-1].actual.IN);}
 for(const [k,p] of Object.entries(ctx.groundByAirport))assert.equal(sha(JSON.stringify(p)),packHashes[k]);
 result.status="completed";save();console.log("AIRBUS NATIVE RESULT",JSON.stringify(result));
}catch(e){result.status="failed";result.error=String(e?.stack??e);if(e?.preflight)result.preflight=e.preflight;save();console.error("AIRBUS NATIVE FAILURE",JSON.stringify(result));process.exitCode=1;}
