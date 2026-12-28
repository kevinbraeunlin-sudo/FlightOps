// Real source and catalogue, synthetic airline/timetable only. Use actual
// production state transitions, dynamic dispatch, economic ledger and
// checkpoint validation. No injected actual events or fixed tail assignments.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {unpackAirport} from "../src/airportData.js";
import {nativeCatalogueAirport,nativeActivationCandidate,NATIVE_MUNICH_VERIFICATION_SCOPE,NATIVE_MUNICH_VERIFICATION_SOURCES} from "../src/nativeAirportActivation.js";
import {airportAdmission} from "../src/airportAdmission.js";
import {createState,transition} from "../src/clockCore.js";
import {playerAction} from "../src/playerOperations.js";
import {decodeNativePackage,admittedNativeStands} from "../src/nativePackageStore.js";
import {makeExport,readExport,preparedSaveRecord} from "../src/storage.js";
import {liveLabReport} from "../src/progressiveLiveLab.js";
import {Worker} from "node:worker_threads";
import {groundDelta,rememberGround,splitNativeWorkerEnvironment} from "../src/simulationJobs.js";
const munich=process.argv.includes("--munich"),destinationCode=munich?"EDDM":"MMMY",models=munich?["777-300er","787-9"]:["777-300er"];
const dir=munich?"xp-munich-verification":"xp-activation-candidates",summary=JSON.parse(fs.readFileSync(dir+"/summary.json","utf8")),catalogue=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")).airports.map(unpackAirport);
const files={MMMX:"public/xplane-preview/MMMX.dat",MMMY:"public/xplane-preview/MMMY/MMMY.dat"};
const packages=[],ground={},stands={},runways={},airports={};
const result={scope:"canonical catalogue + real apt.dat + regular POE state/dispatcher/save",revision:process.env.GITHUB_SHA??null,status:"preparing",packages:[],completed:0,expected:munich?4:8,replayVerified:false,admittedPlayerSetup:!munich};
const save=()=>fs.writeFileSync(dir+"/gameplay-summary.json",JSON.stringify(result,null,2));
save();
try{
 for(const code of ["MMMX",destinationCode]){
  const raw=fs.readFileSync(dir+"/"+code+".json"),candidate=JSON.parse(raw),entry=summary.find(x=>x.icao===code);
  const packageSha=createHash("sha256").update(raw).digest("hex"),source=code==="EDDM"?null:fs.readFileSync(files[code]),sourceSha=source?createHash("sha1").update("blob "+source.length+"\0").update(source).digest("hex"):NATIVE_MUNICH_VERIFICATION_SOURCES.EDDM.sourceSha;
  const airport={...nativeCatalogueAirport(catalogue,code),zone:candidate.zone};
  assert.equal(candidate.airportId,airport.id);assert.equal(entry.packageSha,packageSha);assert.equal(candidate.sourceSha,sourceSha);assert.equal(candidate.status,"candidate-ready");
  let item;
  if(munich){
   const checked=nativeActivationCandidate(airport,sourceSha,candidate.pack,candidate.procedures,NATIVE_MUNICH_VERIFICATION_SCOPE[code]);
   assert.equal(checked.status,"candidate-ready");assert.deepEqual(checked.combinations,candidate.combinations);
   assert.equal(candidate.productionReady,false);item={candidate,packageSha};
  }else item=await decodeNativePackage(airport,raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  packages.push(item);ground[airport.id]=item.candidate.pack;runways[airport.id]=item.candidate.runways;stands[airport.id]=munich?candidate.procedures.flatMap(p=>p.arrival.stands):admittedNativeStands(item);airports[code]=airport;
  result.packages.push({icao:code,airportId:airport.id,sourceSha,packageSha});
 }
 const home=airports.MMMX,dest=airports[destinationCode],modelId="777-300er",start=Date.UTC(2026,11,7),DAY=86400000,MIN=60000;
 const env={ground,runways,stands,winds:{},runwayConditions:{},nativeValidation:{kind:munich?"canonical-native-verification":"admitted-native-v1",packages}};
 let state=createState(start);
 const act=action=>{state=transition(state,playerAction(state,action),start,env);};
 act({type:"selectAirline",airlineIcao:"AMX"});act({type:"selectDifficulty",difficulty:"sandbox"});
 act({type:"configureGame",settings:state.airlineDraft.settings,reputation:state.airlineDraft.reputation});
 act({type:"selectDraftHomebase",homebase:home});act({type:"foundPoeAirline"});
 if(munich){
  assert.equal(airportAdmission.isAdmitted(dest),false);
  for(const [i,id] of models.entries())act({type:"purchaseAircraft",modelId:id,registration:i===0?"XA-TST":"XA-TSU",liveryId:null});
  const config=(airport,flow,dep,arr)=>act({type:"saveOperatingConfiguration",airportId:airport.id,config:{flow,name:"Verified simulation scope",runways:runways[airport.id].flatMap(r=>[r.le,r.he]).map(end=>({end,departure:end===dep,arrival:end===arr}))}});
  config(home,"05","05R","23L");config(dest,"08","08L","08L");
  const leg=(origin,destination,departure,flightNumber,modelId,day)=>({origin,destination,departure,flightNumber,days:[day],timeBasis:"utc",modelIds:[modelId],blockMinutes:840,enabled:true,motionMode:"performance"});
  for(const [i,id] of models.entries()){
   // A 14-hour published block plus normal turnaround must fall on the
   // next calendar day for the paired return, per the actual schedule editor.
   const outboundTime=i===0?"10:30":"12:30",returnTime=i===0?"05:00":"07:00";
   const action={type:"saveSchedule",route:leg(home,dest,outboundTime,String(101+i*2),id,0),returnRoute:leg(dest,home,returnTime,String(102+i*2),id,1)};
   // EDDM is intentionally NOT admitted yet. Exercise the exact underlying
   // production save transition in this external acceptance runner only.
   // Assert that the public action still refuses this not-yet-admitted route.
   assert.throws(()=>playerAction(state,action),/admission pending/);
   state=transition(state,action,start,env);
  }
 }else{
  act({type:"purchaseAircraft",modelId,registration:"XA-TST",liveryId:null,deliveryStandIds:["xp-stand/57"]});
  const leg=(origin,destination,departure,flightNumber)=>({origin,destination,departure,flightNumber,days:[0,1,2,3,4,5,6],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance"});
  act({type:"saveSchedule",route:leg(home,dest,"05:00","101"),returnRoute:leg(dest,home,"09:00","102")});
  act({type:"saveSchedule",route:leg(home,dest,"13:00","103"),returnRoute:leg(dest,home,"17:00","104")});
 }
 // Setup and sync both exercise the actual player-action admission boundary.
 act({type:"startPoeOperations",confirmed:true});
 assert.equal(state.poeOperations.scenario.assignments,undefined);assert.equal(state.poeOperations.scenario.nativeSourceMode,munich?undefined:"admitted-native-v1");
 if(munich)assert.equal(Object.keys(state.poeOperations.lifecycle.initialStands).length,2);
 const worker=new Worker(new URL("./xp-gameplay-worker.mjs",import.meta.url)),sent=new Map();let serial=0;
 const sync=async(s,wall)=>{
  const {ground,...environment}=splitNativeWorkerEnvironment(env),delta=groundDelta(sent,ground);
  if(serial>0)assert.equal(Object.keys(delta.patch).length,0,"Repeated checkpoint must reuse cached native geometry");
  const id=++serial;
  const next=await new Promise((resolve,reject)=>{
   const error=e=>{worker.off("message",receive);reject(e);};
   const receive=m=>{worker.off("error",error);if(m.id!==id||!m.ok)reject(Error(m.error??"Unexpected worker reply"));else resolve(m.value);};
   worker.once("error",error);worker.once("message",receive);
   worker.postMessage({id,job:{type:"action",state:s,action:{type:"syncDispatcher"},wall,player:true},environment,delta});
   rememberGround(sent,ground);
  });
  return preparedSaveRecord({schema:1,state:s,history:[]},next,s.revision,"syncDispatcher").state;
 };
 // Terminate on every outcome so the verification job cannot remain alive.
 try {
 let restored=null;const before=new Map();
 for(let m=60;m<=2880;m+=60){
  const at=start+m*MIN;state=await sync(state,at);
  const p=state.poeOperations,l=p.lifecycle,report=liveLabReport(l,p.scenario);
  assert.equal(l.cursor,at);assert.equal(report.runwayIntrusions,0);
  const rows=Object.values(l.records).filter(r=>r.scheduled<start+2*DAY);
  for(const r of rows){
   const key=r.routeId+":"+r.scheduled,old=before.get(key)||{};
   let last=-Infinity,missing=false;
   for(const k of ["OUT","OFF","ON","IN"]){const v=r.actual[k];if(old[k]!=null)assert.equal(v,old[k]);if(v==null){missing=true;continue;}assert.ok(!missing&&v>=last&&v<=at);last=v;}
   before.set(key,{...r.actual});
  }
  result.completed=rows.filter(r=>r.actual.IN!=null).length;
  result.minute=m;result.legs=rows.map(r=>({routeId:r.routeId,scheduled:r.scheduled,aircraftId:r.aircraftId,modelId:state.airlineProfile.fleet.find(a=>a.id===r.aircraftId)?.modelId,actual:r.actual,settled:r.settlement!=null,reason:r.activationWait??r.groundPreview?.reason??null,departureRunway:r.groundPreview?.taxi?.runwayEnd,arrivalRunway:r.groundPreview?.landing?.plan?.ident,stand:r.arrivalStand?.stand?.id}));
  if(m===1440){
   const backup=JSON.parse(JSON.stringify(makeExport(state,at)));
   fs.writeFileSync(dir+"/gameplay-checkpoint.json",JSON.stringify(backup));
   restored=readExport(backup,at,state.revision);
   assert.deepEqual(restored.poeOperations,state.poeOperations);
  }else if(m===1500){
   restored=await sync(restored,at);assert.deepEqual(restored.poeOperations,state.poeOperations);result.replayVerified=true;
  }
  save();console.log("CANONICAL GAMEPLAY",JSON.stringify({minute:m,completed:result.completed,blocked:report.blocked,cycles:report.cycles,replayVerified:result.replayVerified}));
 }
 assert.equal(result.legs.length,result.expected);assert.equal(result.completed,result.expected);
 assert.ok(result.replayVerified);assert.ok(state.poeOperations.lifecycle.tails.every(t=>t.airportId===home.id));
 if(munich){assert.ok(result.legs.every(r=>r.settled),"Every completed leg must be settled");for(const id of models){const legs=result.legs.filter(r=>r.modelId===id);assert.equal(legs.length,2);assert.equal(legs[0].aircraftId,legs[1].aircraftId,"Return must use the same tail");}}
 for(const leg of result.legs){
  const c=packages.find(p=>p.candidate.airportId===state.airlineProfile.routes.find(r=>r.id===leg.routeId).destination.id).candidate;
  assert.ok(c.combinations.some(x=>x.direction==="arrival"&&x.modelId===(leg.modelId??modelId)&&x.standId===leg.stand&&x.runwayEnd===leg.arrivalRunway),"Actual arrival outside selected native scope");
 }
 result.workerCheckpoints=serial;result.status="completed";save();console.log("CANONICAL GAMEPLAY RESULT",JSON.stringify(result));
 }finally{await worker.terminate();}
}catch(e){result.status="failed";result.error=String(e?.stack??e);save();console.error("CANONICAL GAMEPLAY FAILURE",JSON.stringify(result));process.exitCode=1;}
