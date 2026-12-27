import {createFlightHistoryArchive} from "../src/flightHistoryArchive.js";
// This test entry is not included in the normal production build.
// Exercise the same built browser modules, real source packages and
// persistent storage as the app, without generating geometry or milestones.
import {loadState,commitPreparedAction,exportSave} from "../src/storage.js";
import {commitAutomaticCheckpoint,checkpointStorageMode} from "../src/checkpointStorageClient.js";
import {requestSimulation,simulationDiagnostics} from "../src/simulationClient.js";
import {airportDetailsByIcaosAsync} from "../src/airportClient.js";
import {flightEnvironment,ensureLocalFlightEnvironment,prepareRouteAirport,loadDeliveryInfrastructure} from "../src/flightEnvironment.js";
import {syncNetworkInfrastructure,networkStatus} from "../src/networkInfrastructure.js";
import {cachedNativePackage} from "../src/nativePackageStore.js";
import {liveLabReport} from "../src/progressiveLiveLab.js";
import {gameTime} from "../src/clockCore.js";
const START=Date.UTC(2026,11,7),MIN=60000,DAY=86400000;
let state=null,archiveParity=null;
const check=(condition,message)=>{if(!condition)throw Error(message);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function act(action,automatic=false){
 const p=state.airlineProfile,rt=state.poeOperations,wall=Date.now();
 const environment=flightEnvironment(wall,p,rt),job={type:"action",state,action,wall,player:true};
 // Compare the same real-source checkpoint with archive separation disabled.
 // Only the optimized result is committed; both use the same actual inputs.
 let reference=null,eligible=0;
 if(automatic&&!archiveParity){
  eligible=createFlightHistoryArchive(rt.lifecycle).archivedCount;
  if(eligible)reference=await requestSimulation(job,{...environment,archiveCompletedHistory:false},{key:"archive-reference",priority:100});
 }
 const next=await requestSimulation(job,environment,{key:automatic?"automatic-sync":"manual-action",priority:100});
 if(reference){
  check(same(reference.poeOperations,next.poeOperations),"Archive changed POE checkpoint, bookings or settlement history");
  check(same(reference.airlineProfile,next.airlineProfile),"Archive changed airline finances or fleet");
  archiveParity={archivedCount:eligible,fromCursor:rt.lifecycle.cursor,toCursor:next.poeOperations.lifecycle.cursor,exact:true};
 }
 state=automatic?await commitAutomaticCheckpoint(next,state.revision):await commitPreparedAction(next,state.revision,action.type);
 return state;
}
async function waitReady(airport){
 const end=Date.now()+60000;
 while(Date.now()<end){
  if(networkStatus(airport.id)?.state==="ready"&&cachedNativePackage(airport))return;
  if(networkStatus(airport.id)?.state==="error")throw Error(networkStatus(airport.id).message);
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 throw Error("Native network package timed out: "+airport.icao);
}
function network(){const p=state.airlineProfile;syncNetworkInfrastructure(p.homebase,p.routes,p.openedRoutes);}
async function setup(){
 state=await loadState();check(!state.airlineProfile,"Browser test requires fresh isolated origin");
 const found=await airportDetailsByIcaosAsync(["MMMX","MMMY"]),home={...found.MMMX.airport,zone:found.MMMX.zone},dest={...found.MMMY.airport,zone:found.MMMY.zone};
 check(home.id===4731&&dest.id===4732,"Canonical airport identity mismatch");
 await act({type:"developer"});await act({type:"setTime",time:START});
 await act({type:"selectAirline",airlineIcao:"AMX"});await act({type:"selectDifficulty",difficulty:"sandbox"});
 await act({type:"configureGame",settings:state.airlineDraft.settings,reputation:state.airlineDraft.reputation});
 await act({type:"selectDraftHomebase",homebase:home});await act({type:"foundAirline"});
 network();await waitReady(home);check(!cachedNativePackage(dest),"Uncommitted destination was acquired");
 await loadDeliveryInfrastructure(home,true);
 await act({type:"purchaseAircraft",modelId:"777-300er",registration:"XA-TST",liveryId:null,deliveryStandIds:["xp-stand/57"]});
 check(!state.airlineProfile.dispatch,"Native purchase created legacy dispatcher");
 check(same(simulationDiagnostics().lastNativeDelta,{sent:1,reused:0}),"First admitted package must be sent to the worker");
 await act({type:"openRoute",origin:home,destination:dest});network();await waitReady(dest);
 await prepareRouteAirport(home,()=>{},true);await prepareRouteAirport(dest,()=>{},true);
 const leg=(origin,destination,departure,flightNumber)=>({origin,destination,departure,flightNumber,days:[0,1,2,3,4,5,6],timeBasis:"utc",modelIds:["777-300er"],blockMinutes:95,enabled:true,motionMode:"performance"});
 await act({type:"saveSchedule",route:leg(home,dest,"05:00","101"),returnRoute:leg(dest,home,"09:00","102")});
 await act({type:"saveSchedule",route:leg(home,dest,"13:00","103"),returnRoute:leg(dest,home,"17:00","104")});
 await ensureLocalFlightEnvironment(state.airlineProfile);await act({type:"startPoeOperations",confirmed:true});
 check(state.poeOperations.scenario.nativeSourceMode==="admitted-native-v1","Native source marker missing");
 return snapshot();
}
async function snapshot(){
 const rt=state.poeOperations,raw=JSON.stringify(rt),digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,"0")).join("");
 const records=Object.values(rt.lifecycle.records).filter(r=>r.scheduled<START+2*DAY);
 const rows=records.map(r=>({routeId:r.routeId,scheduled:r.scheduled,actual:r.actual,stand:r.arrivalStand?.stand?.id,runway:r.groundPreview?.landing?.plan?.ident,destinationId:r.destinationId}));
 return {revision:state.revision,digest,sourceMode:rt.scenario.nativeSourceMode,cursor:rt.lifecycle.cursor,completed:rows.filter(r=>r.actual.IN!=null).length,rows,worker:simulationDiagnostics().mode,archiveParity,nativeTransport:{sent:simulationDiagnostics().nativeSent,reused:simulationDiagnostics().nativeReused,last:simulationDiagnostics().lastNativeDelta},storage:checkpointStorageMode(),tailAirport:rt.lifecycle.tails[0].airportId};
}
async function advanceTo(minute){
 const target=START+minute*MIN,prior=new Map();
 while(state.poeOperations.lifecycle.cursor<target){
  const before=state.poeOperations.lifecycle,at=gameTime(state,Date.now());
  check(at===before.cursor,"Test clock and actual checkpoint disagree");
  const cold=simulationDiagnostics().completed===0;
  await act({type:"advance",minutes:60});
  if(cold)check(same(simulationDiagnostics().lastNativeDelta,{sent:2,reused:0}),"Cold worker must receive both admitted packages");
  await ensureLocalFlightEnvironment(state.airlineProfile,()=>{},state.poeOperations);
  await act({type:"syncDispatcher"},true);
  check(same(simulationDiagnostics().lastNativeDelta,{sent:0,reused:2}),"Warm checkpoint retransmitted unchanged native packages");
  const rt=state.poeOperations,l=rt.lifecycle;
  check(l.cursor===before.cursor+60*MIN,"Actual clock did not advance");
  check(liveLabReport(l,rt.scenario).runwayIntrusions===0,"Sampled runway intrusion");
  for(const r of Object.values(l.records)){
   const key=r.routeId+":"+r.scheduled,old=prior.get(key)||{};
   let missing=false,last=-Infinity;
   for(const k of ["OUT","OFF","ON","IN"]){const v=r.actual[k];if(old[k]!=null)check(v===old[k],"Historical milestone changed");if(v==null){missing=true;continue;}check(!missing&&v>=last&&v<=l.cursor,"Invalid actual milestone sequence");last=v;}
   prior.set(key,{...r.actual});
  }
 }
 const persisted=await loadState();
 check(same(persisted.poeOperations,state.poeOperations),"IndexedDB committed runtime mismatch");
 check(simulationDiagnostics().mode==="worker","Real browser simulation worker not used");
 check(checkpointStorageMode()==="worker","Real browser IndexedDB worker not used");
 return snapshot();
}
async function resume(){
 state=await loadState();const rt=state.poeOperations;
 check(rt?.scenario.nativeSourceMode==="admitted-native-v1","Saved native marker not restored");
 // Cold page: read cache-only. Do not start automatic network acquisition.
 await ensureLocalFlightEnvironment({...state.airlineProfile,runtimeAirports:rt.scenario.mappedAirports},()=>{},rt);
 return snapshot();
}
globalThis.flightopsNativeBrowserTest={setup,advanceTo,resume,backup:exportSave};
