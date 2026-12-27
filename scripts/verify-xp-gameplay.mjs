// Real source and catalogue, synthetic airline/timetable only. Use actual
// production state transitions, dynamic dispatch, economic ledger and
// checkpoint validation. No injected actual events or fixed tail assignments.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {unpackAirport} from "../src/airportData.js";
import {nativeCatalogueAirport} from "../src/nativeAirportActivation.js";
import {createState,transition} from "../src/clockCore.js";
import {playerAction} from "../src/playerOperations.js";
import {decodeNativePackage,admittedNativeStands} from "../src/nativePackageStore.js";
import {makeExport,readExport,preparedSaveRecord} from "../src/storage.js";
import {liveLabReport} from "../src/progressiveLiveLab.js";
import {Worker} from "node:worker_threads";
import {groundDelta,rememberGround,splitNativeWorkerEnvironment} from "../src/simulationJobs.js";
const dir="xp-activation-candidates",summary=JSON.parse(fs.readFileSync(dir+"/summary.json","utf8")),catalogue=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")).airports.map(unpackAirport);
const files={MMMX:"public/xplane-preview/MMMX.dat",MMMY:"public/xplane-preview/MMMY/MMMY.dat"};
const packages=[],ground={},stands={},runways={},airports={};
const result={scope:"canonical catalogue + real apt.dat + regular POE state/dispatcher/save",revision:process.env.GITHUB_SHA??null,status:"preparing",packages:[],completed:0,expected:8,replayVerified:false};
const save=()=>fs.writeFileSync(dir+"/gameplay-summary.json",JSON.stringify(result,null,2));
save();
try{
 for(const code of ["MMMX","MMMY"]){
  const raw=fs.readFileSync(dir+"/"+code+".json"),candidate=JSON.parse(raw),entry=summary.find(x=>x.icao===code);
  const packageSha=createHash("sha256").update(raw).digest("hex"),source=fs.readFileSync(files[code]),sourceSha=createHash("sha1").update("blob "+source.length+"\0").update(source).digest("hex");
  const airport={...nativeCatalogueAirport(catalogue,code),zone:candidate.zone};
  assert.equal(candidate.airportId,airport.id);assert.equal(entry.packageSha,packageSha);assert.equal(candidate.sourceSha,sourceSha);assert.equal(candidate.status,"candidate-ready");
  const item=await decodeNativePackage(airport,raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  packages.push(item);ground[airport.id]=item.candidate.pack;runways[airport.id]=item.candidate.runways;stands[airport.id]=admittedNativeStands(item);airports[code]=airport;
  result.packages.push({icao:code,airportId:airport.id,sourceSha,packageSha});
 }
 const home=airports.MMMX,dest=airports.MMMY,modelId="777-300er",start=Date.UTC(2026,11,7),DAY=86400000,MIN=60000;
 const env={ground,runways,stands,winds:{},runwayConditions:{},nativeValidation:{kind:"admitted-native-v1",packages}};
 let state=createState(start);
 const act=action=>{state=transition(state,playerAction(state,action),start,env);};
 act({type:"selectAirline",airlineIcao:"AMX"});act({type:"selectDifficulty",difficulty:"sandbox"});
 act({type:"configureGame",settings:state.airlineDraft.settings,reputation:state.airlineDraft.reputation});
 act({type:"selectDraftHomebase",homebase:home});act({type:"foundPoeAirline"});
 act({type:"purchaseAircraft",modelId,registration:"XA-TST",liveryId:null,deliveryStandIds:["xp-stand/57"]});
 const leg=(origin,destination,departure,flightNumber)=>({origin,destination,departure,flightNumber,days:[0,1,2,3,4,5,6],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance"});
 act({type:"saveSchedule",route:leg(home,dest,"05:00","101"),returnRoute:leg(dest,home,"09:00","102")});
 act({type:"saveSchedule",route:leg(home,dest,"13:00","103"),returnRoute:leg(dest,home,"17:00","104")});
 // Setup and sync both exercise the actual player-action admission boundary.
 act({type:"startPoeOperations",confirmed:true});
 assert.equal(state.poeOperations.scenario.assignments,undefined);assert.equal(state.poeOperations.scenario.nativeSourceMode,"admitted-native-v1");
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
  result.minute=m;result.legs=rows.map(r=>({routeId:r.routeId,scheduled:r.scheduled,aircraftId:r.aircraftId,actual:r.actual,reason:r.activationWait??r.groundPreview?.reason??null,departureRunway:r.groundPreview?.taxi?.runwayEnd,arrivalRunway:r.groundPreview?.landing?.plan?.ident,stand:r.arrivalStand?.stand?.id}));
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
 assert.ok(result.replayVerified);assert.equal(state.poeOperations.lifecycle.tails[0].airportId,home.id);
 for(const leg of result.legs){
  const c=packages.find(p=>p.candidate.airportId===state.airlineProfile.routes.find(r=>r.id===leg.routeId).destination.id).candidate;
  assert.ok(c.combinations.some(x=>x.direction==="arrival"&&x.modelId===modelId&&x.standId===leg.stand&&x.runwayEnd===leg.arrivalRunway),"Actual arrival outside selected native scope");
 }
 result.workerCheckpoints=serial;result.status="completed";save();console.log("CANONICAL GAMEPLAY RESULT",JSON.stringify(result));
 }finally{await worker.terminate();}
}catch(e){result.status="failed";result.error=String(e?.stack??e);save();console.error("CANONICAL GAMEPLAY FAILURE",JSON.stringify(result));process.exitCode=1;}
