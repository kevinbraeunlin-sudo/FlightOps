import {canSelectPoe,restorePoeOperations} from "./poeOperations.js";
import {restoreSavedAirlineTrial} from "./savedAirlineTrial.js";
import {validateAirportPreferences,sharedAirportPreferences,attachSharedAirportPreferences,mergeAirportLibraries} from "./airportPreferences.js";
import {createDatabaseConnection} from "./databaseConnection.js";
import {runSaveTransaction,PRIMARY_SAVE_KEY,UNDO_SAVE_KEY} from "./saveTransaction.js";
import {FLIGHT_ARCHIVE_KEY,hydrateStoredFlightArchive} from "./durableFlightArchive.js";
import {validateDraft,validateProfile,getAirline} from "./airlines.js";
import {validateZone} from "./timezone.js";
import {VERSION,createState,transition,gameTime,validTime,validRate,MAX_LOG} from "./clock.js";
const DB_NAME="flightops-local",STORE="saves",KEY=PRIMARY_SAVE_KEY,SCHEMA=1,DB_VERSION=3,MAX_HISTORY=5;
const connection=createDatabaseConnection({name:DB_NAME,version:DB_VERSION,upgrade:db=>{if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE);}});
export function validateState(s){
 if(!s||s.version!==VERSION||!Number.isSafeInteger(s.revision)||s.revision<0||!["real","developer"].includes(s.mode)||typeof s.paused!=="boolean"||(s.mode==="real"&&s.paused)||!validTime(s.anchorReal)||!validTime(s.anchorGame))throw Error("Invalid or unsupported save.");
 if(s.timeRate!=null&&(!validRate(s.timeRate)||s.mode==="real"&&s.timeRate!==1))throw Error("Invalid simulation speed.");
 if(typeof s.airlineName!=="string"||!s.airlineName.trim()||s.airlineName.length>80||typeof s.airportZone!=="string"||s.airportZone.length>80)throw Error("Invalid settings.");
 validateZone(s.airportZone);
 const airlineDraft=validateDraft(s.airlineDraft),validatedProfile=validateProfile(s.airlineProfile);
 const airportLibrary=s.airportLibrary==null?sharedAirportPreferences(validatedProfile?.airportPreferences):validateAirportPreferences(s.airportLibrary);
 if(airportLibrary.some(p=>p.taxiRoutes.some(t=>t.routeId!=null)))throw Error("Shared airport library cannot contain flight-specific taxi routes");
 const attached=attachSharedAirportPreferences(validatedProfile,airportLibrary);
 const airlineProfile=attached?{...attached,airportPreferences:validateAirportPreferences(attached.airportPreferences,attached.fleet)}:null;
 const poeTrial=s.poeTrial==null?null:restoreSavedAirlineTrial(s.poeTrial,validateProfile);
 if(poeTrial&&(!airlineProfile||poeTrial.scenario.profile.airlineIcao!==airlineProfile.airlineIcao||poeTrial.scenario.profile.createdAt!==airlineProfile.createdAt))throw Error("Saved trial belongs to a different airline");
 if(s.poeMode!=null&&s.poeMode!==true)throw Error("Invalid POE engine selection");
 const poeOperations=s.poeOperations==null?null:restorePoeOperations(s.poeOperations,airlineProfile,validateProfile);
 if(!poeOperations&&(airlineProfile?.operatingNetUsd??0)!==0)throw Error("Operating ledger missing");
 if(s.poeMode&&(!airlineProfile||poeTrial||!poeOperations&&!canSelectPoe(airlineProfile))||poeOperations&&!s.poeMode)throw Error("Conflicting operations engines");
 if(airlineDraft&&airlineProfile)throw Error("Conflicting airline setup and profile");
 if(airlineProfile&&s.airlineName!==getAirline(airlineProfile.airlineIcao).name)throw Error("Airline identity mismatch");
 if(!Array.isArray(s.logs)||s.logs.length>MAX_LOG||s.logs.some(l=>!l||!validTime(l.at)||!validTime(l.gameAt)||typeof l.type!=="string"||l.type.length>40||typeof l.detail!=="string"||l.detail.length>200))throw Error("Invalid event log.");
 return {version:s.version,revision:s.revision,mode:s.mode,paused:s.paused,...(s.mode==="developer"&&s.timeRate>1?{timeRate:s.timeRate}:{}),anchorReal:s.anchorReal,anchorGame:s.anchorGame,airlineName:s.airlineName.trim(),airportZone:s.airportZone,airlineDraft,airlineProfile,airportLibrary,...(poeTrial?{poeTrial}:{}),...(s.poeMode?{poeMode:true}:{}),...(poeOperations?{poeOperations}:{}),logs:s.logs.map(({at,gameAt,type,detail})=>({at,gameAt,type,detail}))};
}
export function makeExport(s,now){return {format:"flightops-save",schema:SCHEMA,exportedAt:now,state:validateState(s)};}
export function readExport(b,now,revision){
 if(!b||b.format!=="flightops-save"||b.schema!==SCHEMA)throw Error("Unsupported FlightOps backup format.");
 const s=validateState(b.state);
 const restored={...s,revision:revision+1};
 restored.logs=[{at:now,gameAt:gameTime(restored,now),type:"restore",detail:"Local backup"},...s.logs].slice(0,MAX_LOG);
 return validateState(restored);
}
async function transaction(fn,needsHistory=true){
 const tx=await connection.start(STORE,"readwrite");
 return runSaveTransaction(tx,STORE,fn,()=>({schema:SCHEMA,state:createState(Date.now()),history:[]}),{needsHistory,schema:SCHEMA});
}
function replace(current,next){return {schema:SCHEMA,state:validateState(next),history:[current.state,...current.history].slice(0,MAX_HISTORY)};}
function checkRevision(current,revision){if(current.state.revision!==revision)throw Error("Save changed in another tab. Reload and retry.");}
export const loadState=()=>transaction(current=>{const state=validateState(current.state);return Object.prototype.hasOwnProperty.call(current.state,"airportLibrary")&&Object.prototype.hasOwnProperty.call(current.state,"airlineDraft")&&Object.prototype.hasOwnProperty.call(current.state,"airlineProfile")&&(!current.state.airlineProfile||(Array.isArray(current.state.airlineProfile.fleet)&&Array.isArray(current.state.airlineProfile.routes)&&Array.isArray(current.state.airlineProfile.blockHistory)&&Array.isArray(current.state.airlineProfile.groundProfiles)&&Array.isArray(current.state.airlineProfile.airportPreferences)&&typeof current.state.airlineProfile.operationsMode==="string"&&current.state.airlineProfile.routes.every(r=>Object.prototype.hasOwnProperty.call(r,"operationsMode")&&Object.prototype.hasOwnProperty.call(r,"predecessorId"))&&current.state.airlineProfile.fleet.every(a=>a.cabinVersion===2)))?current:{...current,state};},false);
export const applyAction=(action,revision)=>transaction(current=>{checkRevision(current,revision);const next=transition(validateState(current.state),action,Date.now());return ["syncDispatcher","syncAirlineTrial"].includes(action.type)?{...current,state:validateState(next)}:replace(current,next);},!["syncDispatcher","syncAirlineTrial"].includes(action.type));
// Worker-computed transitions are committed exactly once, under the same revision lease.
export function preparedSaveRecord(current,next,revision,actionType){
 checkRevision(current,revision);if(next?.revision!==revision+1)throw Error("Invalid prepared save revision");
 const state=validateState(next);
 return ["syncDispatcher","syncAirlineTrial"].includes(actionType)?{...current,state}:{schema:SCHEMA,state,history:[current.state,...current.history].slice(0,MAX_HISTORY)};
}
export const commitPreparedAction=(next,revision,actionType)=>transaction(current=>preparedSaveRecord(current,next,revision,actionType),!["syncDispatcher","syncAirlineTrial"].includes(actionType));
export const exportSave=async()=>makeExport(await loadState(),Date.now());
export const restoreSave=(b,revision)=>transaction(current=>{checkRevision(current,revision);const local=validateState(current.state),incoming=readExport(b,Date.now(),revision);return replace(current,{...incoming,airportLibrary:mergeAirportLibraries(local.airportLibrary,incoming.airportLibrary)});});
export const recoverPrevious=revision=>transaction(current=>{checkRevision(current,revision);if(!current.history.length)throw Error("No earlier snapshot available.");const local=validateState(current.state),incoming=readExport(makeExport(current.history[0],Date.now()),Date.now(),revision);return replace(current,{...incoming,airportLibrary:local.airportLibrary});});

// Read-only emergency export: no domain validation, migration, reset or write.
// If the physical archive is damaged, preserve both raw keys and undo data
// in a distinctly labelled recovery bundle, never a partial importable save.
export async function exportRecoverySave(){
 const tx=await connection.start(STORE,"readonly");
 return new Promise((resolve,reject)=>{
  const store=tx.objectStore(STORE),req=store.get(KEY),exportedAt=Date.now();
  let result,failure;
  const fail=e=>{failure=e;try{tx.abort();}catch{reject(e);}};
  req.onsuccess=()=>{
   try{
    const raw=req.result;
    if(!raw?.state)return fail(Error("No local save found"));
    const complete=archive=>({format:"flightops-save",schema:raw.schema,exportedAt,state:hydrateStoredFlightArchive(raw,archive)});
    if(!Object.hasOwn(raw,"flightArchive")){result=complete(null);return;}
    const archived=store.get(FLIGHT_ARCHIVE_KEY);
    archived.onsuccess=()=>{
     try{result=complete(archived.result??null);}
     catch(e){
      const undo=store.get(UNDO_SAVE_KEY);
      undo.onsuccess=()=>{result={format:"flightops-storage-recovery",schema:raw.schema,exportedAt,error:String(e.message||e),primary:raw,archive:archived.result??null,undo:undo.result??null};};
     }
    };
   }catch(e){fail(e);}
  };
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(failure||tx.error||Error("Local backup read failed"));
  tx.onerror=()=>{};
 });
}
