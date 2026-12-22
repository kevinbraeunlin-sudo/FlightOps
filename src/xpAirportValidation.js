// Versioned source-only diagnostics; never create an operational ground pack.
// Bump when airport audit, movement rules or native aircraft profiles change.
import {createDatabaseConnection} from './databaseConnection.js';
import {normalizeXpTaxiwayCorrections,readXpTaxiwayCorrections,xpTaxiwayCorrectionKey} from './xpTaxiwayCorrections.js';
export const XP_AUDIT_VERSION=9;
const recentReports=new Map();
export function summarizeXpAirportAudit(report,icao){
 if(report?.airport!==icao||report.productionReady!==false||report.operational!==false||!Array.isArray(report.rows)||!Array.isArray(report.gates)||!Array.isArray(report.remoteAccess)||report.coverage?.cases!==report.rows.length||report.coverage.gates!==report.gates.length||report.coverage.stands*report.coverage.models!==report.rows.length)throw Error('Incomplete X-Plane audit report');
 const count=(rows,p)=>rows.filter(p).length,passed=new Set(report.rows.filter(r=>r.status==='passed').map(r=>r.standId));
 return {stands:report.coverage.stands,gates:report.coverage.gates,models:report.coverage.models,cases:report.rows.length,gatesWithPass:count(report.gates,g=>passed.has(g.standId)),passedCases:count(report.rows,r=>r.status==='passed'),blockedCases:count(report.rows,r=>r.status==='blocked'),missingModelCases:count(report.rows,r=>r.reason==='Native aircraft dimensions or movement profile missing'),remoteCases:report.remoteAccess.length,remoteArrivalSampled:count(report.remoteAccess,r=>r.arrival?.status==='sampled'),remoteDepartureSampled:count(report.remoteAccess,r=>r.departure?.status==='sampled'),productionReady:false};
}
export function createXpAirportValidator({run,read=async()=>null,write=async()=>false}){
 const pending=new Map(),session=new Map();let queue=Promise.resolve();
 return function validate(airport,source,progress=()=>{}){
  const icao=source?.icao;
  if(icao!==[airport.icao,airport.ident,airport.gps].find(c=>typeof c==='string'&&/^[A-Z][A-Z0-9]{3}$/.test(c))||!Number.isSafeInteger(airport.id)||![airport.lat,airport.lng].every(Number.isFinite)||!/^[a-f0-9]{40}$/.test(source?.gitBlobSha||'')||source.eligibleForProduction!==false)throw Error('Invalid audit source identity');
  const corrections=normalizeXpTaxiwayCorrections(source.taxiwayCorrections??[]),correctionKey=xpTaxiwayCorrectionKey(corrections);
  const key=JSON.stringify([XP_AUDIT_VERSION,icao,source.gitBlobSha,airport.id,airport.lat,airport.lng,source.format,correctionKey]);
  const memory=session.get(icao);if(memory?.key===key)return Promise.resolve(memory.result);
  if(pending.has(key))return pending.get(key);
  // One worker at a time on mobile, even if both route endpoints are new.
  progress("Validating "+icao+" · waiting for audit worker…");
  const task=queue.then(async()=>{
   let cached=null;try{cached=await read(icao);}catch{}
   let summary,persistent=false;
   if(cached?.key===key){try{summary=summarizeXpAirportAudit(cached.report,icao);persistent=true;}catch{}}
   if(!summary){
    progress('Validating '+icao+' gates and stand access…');
    const report=await run(airport,{...source,taxiwayCorrections:corrections},progress);summary=summarizeXpAirportAudit(report,icao);
    progress("Validating "+icao+" · saving audit results…");
    try{persistent=await write({icao,key,report});}catch{}
    if(!persistent){recentReports.delete(icao);recentReports.set(icao,{icao,key,report});while(recentReports.size>2)recentReports.delete(recentReports.keys().next().value);}
    else recentReports.delete(icao);
   }
   const result={status:'audited',summary,persistent,productionReady:false,correctionKey};
   session.set(icao,{key,result});return result;
  }).finally(()=>pending.delete(key));
  pending.set(key,task);queue=task.catch(()=>{});return task;
 };
}
const DB=createDatabaseConnection({name:'flightops-xplane-audit',version:1,upgrade:db=>db.createObjectStore('audits',{keyPath:'icao'})});
async function read(icao){const tx=await DB.start('audits');return new Promise((resolve,reject)=>{const req=tx.objectStore('audits').get(icao);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function write(record){const tx=await DB.start('audits','readwrite');return new Promise((resolve,reject)=>{tx.objectStore('audits').put(record);tx.oncomplete=()=>resolve(true);tx.onabort=()=>reject(tx.error);tx.onerror=()=>{};});}
function run(airport,source,progress=()=>{}){return new Promise((resolve,reject)=>{
 const worker=new Worker(new URL('./xpAirportValidationWorker.js',import.meta.url),{type:'module'});
 const finish=(error,report)=>{clearTimeout(timer);worker.terminate();error?reject(error):resolve(report);};
 const timer=setTimeout(()=>finish(Error('Airport audit timed out; retry validation')),300000);
 worker.onmessage=e=>{if(typeof e.data?.progress==="string"){progress("Validating "+source.icao+" · "+e.data.progress);return;}e.data?.ok===true?finish(null,e.data.report):finish(Error(e.data?.error||'Airport audit failed'));};
 worker.onerror=e=>finish(Error(e.message||'Airport audit worker failed'));
 worker.onmessageerror=()=>finish(Error('Airport audit response unreadable'));
 try{worker.postMessage({airport,source});}catch(e){finish(e);}
});}
const validateLocalAirport=createXpAirportValidator({run,read,write});
export function validateXpAirport(airport,source,progress){return validateLocalAirport(airport,{...source,taxiwayCorrections:readXpTaxiwayCorrections(source)},progress);}

// Reports contain source/stand/aircraft diagnostics, never the player's save.
export async function readXpAirportAudit(airport){
 const icao=[airport.icao,airport.ident,airport.gps].find(c=>typeof c==='string'&&/^[A-Z][A-Z0-9]{3}$/.test(c));
 let record=recentReports.get(icao);if(!record)record=await read(icao);
 if(!record)throw Error('No airport audit available. Retry automatic validation.');
 const [version,code,sha,id,lat,lng,format,correctionKey]=JSON.parse(record.key);
 if(version!==XP_AUDIT_VERSION||code!==icao||id!==airport.id||lat!==airport.lat||lng!==airport.lng||!/^[a-f0-9]{40}$/.test(sha)||![1130,1200].includes(format))throw Error('Airport audit is outdated. Retry automatic validation.');
 const current=xpTaxiwayCorrectionKey(readXpTaxiwayCorrections({icao,gitBlobSha:sha,eligibleForProduction:false}));
 if(correctionKey!==current)throw Error('Taxiway corrections changed. Recheck airport.');
 summarizeXpAirportAudit(record.report,icao);
 return {version,icao,sourceSha:sha,format,airportId:id,correctionKey,report:record.report};
}
