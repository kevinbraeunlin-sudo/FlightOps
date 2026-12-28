import {createFlightHistoryArchive} from "../src/flightHistoryArchive.js";
// This test entry is not included in the normal production build.
// Exercise the same built browser modules, real source packages and
// persistent storage as the app, without generating geometry or milestones.
import {loadState,commitPreparedAction,exportSave,exportRecoverySave,restoreSave,recoverPrevious} from "../src/storage.js";
import {FLIGHT_ARCHIVE_KEY,splitStoredFlightArchive} from "../src/durableFlightArchive.js";
import {archiveChunkKey,readArchiveLayout,hydrateArchiveLayout} from "../src/chunkedFlightArchive.js";
import {PRIMARY_SAVE_KEY,UNDO_SAVE_KEY} from "../src/saveTransaction.js";
import {commitAutomaticCheckpoint,checkpointStorageMode} from "../src/checkpointStorageClient.js";
import {requestSimulation,simulationDiagnostics} from "../src/simulationClient.js";
import {airportDetailsByIcaosAsync} from "../src/airportClient.js";
import {flightEnvironment,ensureLocalFlightEnvironment,prepareRouteAirport,loadDeliveryInfrastructure} from "../src/flightEnvironment.js";
import {syncNetworkInfrastructure,networkStatus} from "../src/networkInfrastructure.js";
import {cachedNativePackage} from "../src/nativePackageStore.js";
import {liveLabReport} from "../src/progressiveLiveLab.js";
import {gameTime} from "../src/clockCore.js";
const START=Date.UTC(2026,11,7),MIN=60000,DAY=86400000;
let state=null,archiveParity=null,quietCenterParity=null;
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
 // Compare the same complete authoritative checkpoint, without changing
 // the clock, source, archived history policy or one-second reference.
 if(automatic&&!quietCenterParity){
  const optimized=simulationDiagnostics(),skipped=optimized.lastJobCounts["poe-ground-preparation-skipped"]??0;
  if(skipped>0){
   const seconds=await requestSimulation(job,{...environment,quietCenterGround:false},{key:"quiet-center-reference",priority:100}),baseline=simulationDiagnostics();
   check(same(seconds,next),"Quiet Center changed complete reference checkpoint");
   check((baseline.lastJobCounts["poe-ground-preparation-skipped"]??0)===0,"Reference skipped Ground preparation");
   const before=baseline.lastJobCounts["poe-ground-preparation-passes"],after=optimized.lastJobCounts["poe-ground-preparation-passes"];
   check(before===after+skipped,"Ground preparation count parity failed");
   quietCenterParity={exact:true,fromCursor:rt.lifecycle.cursor,toCursor:next.poeOperations.lifecycle.cursor,referencePasses:before,optimizedPasses:after,skipped,referenceComputeMs:baseline.lastMs,optimizedComputeMs:optimized.lastMs};
  }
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
 return {revision:state.revision,digest,sourceMode:rt.scenario.nativeSourceMode,cursor:rt.lifecycle.cursor,completed:rows.filter(r=>r.actual.IN!=null).length,rows,worker:simulationDiagnostics().mode,archiveParity,quietCenterParity,nativeTransport:{sent:simulationDiagnostics().nativeSent,reused:simulationDiagnostics().nativeReused,last:simulationDiagnostics().lastNativeDelta},storage:checkpointStorageMode(),tailAirport:rt.lifecycle.tails[0].airportId};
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
// Test-only raw IndexedDB inspection. Never part of the production UI.
function openSaveDB(version,create=false){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open("flightops-local",version);
  req.onupgradeneeded=()=>{if(create)req.result.createObjectStore("saves");else req.transaction.abort();};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("Test database blocked"));
 });
}
async function rawStorage(){
 const db=await openSaveDB(4);
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction("saves","readonly"),store=tx.objectStore("saves"),primary=store.get(PRIMARY_SAVE_KEY),undo=store.get(UNDO_SAVE_KEY);
  let layout;
  primary.onsuccess=()=>readArchiveLayout(store,primary.result,value=>{layout=value;});
  tx.oncomplete=()=>{if(layout.error){reject(layout.error);return;}resolve({primary:primary.result,archive:layout.archive,chunks:Object.fromEntries(layout.chunks),undo:undo.result});};
  tx.onabort=()=>reject(tx.error||Error("Test raw read aborted"));
 });}finally{db.close();}
}
async function verifyDurableArchive(){
 const initial=await rawStorage(),p=initial.primary,m=p.flightArchive;
 check(m?.version===2&&m.archivedKeys.length>0&&initial.archive?.generation===m.generation&&Object.keys(initial.chunks).length>0,"Expected nonempty chunked archive");
 check(same(hydrateArchiveLayout(p,initial),state),"Raw storage rejoin differs from acknowledged checkpoint");
 const backup=await exportSave(),emergency=await exportRecoverySave();
 check(same(backup.state,state)&&same(emergency.state,state),"Full backup lost archive rows");
 const before=state;
 // Same valid runtime, next revision: unchanged archive must not be rewritten.
 state=await commitAutomaticCheckpoint({...state,revision:state.revision+1},state.revision);
 const unchanged=await rawStorage();
 check(unchanged.primary.flightArchive.generation===m.generation&&same(unchanged.archive,initial.archive)&&same(unchanged.chunks,initial.chunks),"Unchanged archive was rewritten");
 let staleRejected=false;
 try{await commitPreparedAction({...before,revision:before.revision+1},before.revision,"syncDispatcher");}catch(e){staleRejected=String(e).includes("Save changed in another tab");}
 check(staleRejected,"Stale checkpoint was accepted");
 const db=await openSaveDB(4);
 try{await new Promise((resolve,reject)=>{
  const id=m.chunks[0].id,chunk=unchanged.chunks[id],tx=db.transaction("saves","readwrite"),req=tx.objectStore("saves").put({...chunk,generation:chunk.generation+1},archiveChunkKey(id));
  req.onsuccess=()=>tx.abort();tx.onabort=()=>resolve();tx.oncomplete=()=>reject(Error("Aborted archive write was committed"));
 });}finally{db.close();}
 check(same(await rawStorage(),unchanged),"Aborted archive write changed stored checkpoint");
 state=await restoreSave(backup,state.revision);
 check(same(state.poeOperations,before.poeOperations)&&same(state.airlineProfile,before.airlineProfile),"Backup import changed operations or cash");
 state=await recoverPrevious(state.revision);
 check(same(state.poeOperations,before.poeOperations)&&same(state.airlineProfile,before.airlineProfile),"Undo lost history or cash");
 const last=await rawStorage();
 check(same(hydrateArchiveLayout(last.primary,last),state),"Undo stored an incomplete checkpoint");
 return {archivedCount:m.archivedKeys.length,liveCount:Object.keys(p.state.poeOperations.lifecycle.records).length,unchangedGeneration:true,abortVerified:true,staleRejected,backupAndUndo:true};
}
// Seed an actual full, source-bound checkpoint from the separate completed
// browser run into a fresh v2 database. This context is discarded afterwards.
async function verifyVersion2Upgrade(backup,version=2){
 const db=await openSaveDB(version,true);
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction("saves","readwrite"),store=tx.objectStore("saves");
  if(version===3){
   const split=splitStoredFlightArchive(backup.state);
   check(split.manifest?.archivedKeys.length>0,"v3 migration fixture lacks archive");
   store.put({schema:backup.schema,state:split.state,historySeparated:true,flightArchive:split.manifest},PRIMARY_SAVE_KEY);
   store.put(split.archive,FLIGHT_ARCHIVE_KEY);
  }else store.put({schema:backup.schema,state:backup.state,historySeparated:true},PRIMARY_SAVE_KEY);
  store.put([],UNDO_SAVE_KEY);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
 const loaded=await loadState();
 check(same(loaded,backup.state),"v2 upgrade altered full checkpoint");
 const before=await rawStorage();check(version===3?before.primary.flightArchive?.version===1&&Object.keys(before.chunks).length===0:!before.primary.flightArchive&&!before.archive,"Read unexpectedly rewrote old save");
 state=await commitPreparedAction({...loaded,revision:loaded.revision+1},loaded.revision,"syncDispatcher");
 const stored=await rawStorage();
 check(stored.primary.flightArchive?.archivedKeys.length>0&&same(hydrateArchiveLayout(stored.primary,stored),state),"v2 checkpoint failed atomic archive write");
 const broken=await openSaveDB(4);
 try{await new Promise((resolve,reject)=>{
  const tx=broken.transaction("saves","readwrite");tx.objectStore("saves").delete(archiveChunkKey(stored.primary.flightArchive.chunks[0].id));tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
 });}finally{broken.close();}
 let rejected=false;try{await loadState();}catch(e){rejected=String(e).includes("Invalid local flight archive");}
 const recovery=await exportRecoverySave();
 const missing=stored.primary.flightArchive.chunks[0].id,remaining=Object.fromEntries(Object.entries(stored.chunks).filter(([id])=>id!==missing).map(([id,c])=>[archiveChunkKey(id),c]));
 check(rejected&&recovery.format==="flightops-storage-recovery"&&same(recovery.primary,stored.primary)&&Object.keys(recovery.archiveEntries).length===Object.keys(remaining).length&&Object.entries(remaining).every(([key,c])=>same(recovery.archiveEntries[key],c))&&same(recovery.undo,stored.undo),"Damaged archive was silently accepted or raw recovery incomplete");
 return {fullCheckpointPreserved:true,archivedCount:stored.primary.flightArchive.archivedKeys.length,missingArchiveRejected:true,rawRecoveryVerified:true};
}
// Differential replay from the same real admitted saved airline. The only
// new code exercised is the production adaptive worker job. Neither result
// is committed here; the ordinary player UI test separately commits batches.
async function verifyAdaptiveReplay(){
 const base=state,wall=Date.now(),environment=flightEnvironment(wall,base.airlineProfile,base.poeOperations);
 const request=(s,action,adaptiveReplay,key)=>requestSimulation({type:"action",state:s,action,wall,player:true,...(adaptiveReplay===undefined?{}:{adaptiveReplay})},environment,{key,priority:100});
 const advancedClock=await request(base,{type:"advance",minutes:480},undefined,"adaptive-clock");
 const target=gameTime(advancedClock,wall);
 let adaptive=advancedClock,reference=advancedClock,batches=0,slices=0,maxSlices=0,adaptiveMs=0,referenceMs=0;
 while(adaptive.poeOperations.lifecycle.cursor<target){
  const before=adaptive,action={type:"syncDispatcher"};
  adaptive=await request(before,action,4,"adaptive-parity");
  const d=simulationDiagnostics(),count=d.lastJobCounts["poe-replay-slices"];
  check(Number.isSafeInteger(count)&&count>=1&&count<=4,"Invalid adaptive work count");
  adaptiveMs+=d.lastMs;batches++;slices+=count;maxSlices=Math.max(maxSlices,count);
  check(adaptive.revision===before.revision+1,"Adaptive job must publish exactly one new revision");
  for(let i=0;i<count;i++){
   reference=await request(reference,action,undefined,"adaptive-hour-reference");
   referenceMs+=simulationDiagnostics().lastMs;
  }
  reference={...reference,revision:adaptive.revision};
  check(same(adaptive,reference),"Adaptive batch changed authoritative state versus hourly reference");
 }
 check(slices===8&&maxSlices>1&&batches<slices,"Adaptive multi-hour path not exercised");
 const rows=Object.values(adaptive.poeOperations.lifecycle.records).filter(r=>r.actual?.IN!=null);
 check(rows.length>0&&rows.some(r=>r.actual.OUT>=base.poeOperations.lifecycle.cursor),"Real native completed movement not exercised");
 check(same(await loadState(),base),"Uncommitted adaptive replay changed persisted state");
 return {exact:true,uncommitted:true,from:base.poeOperations.lifecycle.cursor,to:target,referenceSlices:slices,adaptiveBatches:batches,maxSlices,completedFlights:rows.length,referenceComputeMs:referenceMs,adaptiveComputeMs:adaptiveMs};
}
globalThis.flightopsNativeBrowserTest={setup,advanceTo,resume,backup:exportSave,verifyDurableArchive,verifyVersion2Upgrade,verifyAdaptiveReplay};
