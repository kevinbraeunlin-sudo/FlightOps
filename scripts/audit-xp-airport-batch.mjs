// Uses the same staging adapter/native audit as the app. No production pack.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {verifyXpSourceBytes} from "../src/xpSourceAcquisition.js";
import {parseAirport,previewXpAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {auditXpAirportPushbacks} from "../src/xplaneAirportPushbackReport.js";
import {summarizeXpAirportAudit,XP_AUDIT_VERSION} from "../src/xpAirportValidation.js";
import {auditXpAirportInventory} from "../src/xplaneTaxiNetworkAudit.js";
import {AIRCRAFT,getAircraft} from "../src/aircraft.js";
import {aircraftCode} from "../src/standCodes.js";
import {xpBaselineDepartureTrials} from "../src/xplaneBaselineMovement.js";
import {stageXpPoeDeparture} from "../src/xplanePoeGround.js";
import {stageXpArrivalAccess} from "../src/xplanePoeArrival.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
const [code]=process.argv.slice(2);
if(!/^[A-Z][A-Z0-9]{3}$/.test(code??""))throw Error("Expected ICAO");
const root="xp-audit-input",plan=JSON.parse(fs.readFileSync(root+"/plan.json","utf8")),entry=plan.entries.find(e=>e.icao===code);
if(!entry)throw Error("ICAO not in batch");
const dir=path.join("xp-audit-results",code);fs.mkdirSync(dir,{recursive:true});
const report={schema:1,icao:code,commit:plan.commit,sourceArchiveSha:plan.sourceArchiveSha,sourceSha:entry.source?.gitBlobSha??null,auditVersion:XP_AUDIT_VERSION,airport:entry.airport??null,status:"started",stages:{},productionReady:false,operational:false,blockers:["Production package activation and per-combination enforcement pending","Actual native OOOI, replay and owner acceptance not established by this batch"]};
const save=()=>fs.writeFileSync(dir+"/summary.json",JSON.stringify(report,null,2));
const write=(name,value)=>fs.writeFileSync(dir+"/"+name+".json",JSON.stringify(value));
const stage=(name,status,extra={})=>{report.stages[name]={status,...extra};save();console.log(code,name,JSON.stringify(report.stages[name]));};
save();
if(entry.status!=="ready-for-audit"){report.status=entry.status;report.blockers.push(entry.reason);save();console.log(code,entry.status,entry.reason);process.exit(0);}
try{
 const bytes=new Uint8Array(fs.readFileSync(path.join(root,entry.source.path))),verified=await verifyXpSourceBytes(bytes,entry.source,entry.airport);
 const lines=verified.raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
 const source=parseAirport(lines.slice(first,last),verified.format),airport={...entry.airport,icao:code};
 stage("source","passed",{summary:verified.summary,format:verified.format});
 const pack=stageXpInfrastructure(source,airport,1),preview=previewXpAirport(source,airport.id,airport);
 const fingerprint=()=>createHash("sha256").update(JSON.stringify(pack)).digest("hex"),before=fingerprint();
 report.stagedPackageSha=before;
 stage("staging","passed",{features:pack.features.length,edges:pack.graph.edges.length,sourceIssues:source.issues});
 try{
  const inventory=auditXpAirportInventory(pack,AIRCRAFT.filter(m=>aircraftCode(m.wingspanM)).map(m=>m.id));write("network-inventory",inventory);
  stage("network-inventory","diagnostic",{stands:inventory.total,byKind:inventory.byKind,byCode:inventory.bySourceCode,modelCount:inventory.models.length,ambiguousNames:inventory.ambiguousNames});
 }catch(e){stage("network-inventory","blocked",{reason:String(e?.message??e)});}
 try{
  stage("pushback","running");
  const audit=auditXpAirportPushbacks(pack,source,preview,undefined,m=>{if(/Testing stand (1|[0-9]*0)\//.test(m))console.log(code,m);});
  write("all-model-stand-audit",audit);
  const summary=summarizeXpAirportAudit(audit,code);stage("pushback","diagnostic",summary);
 }catch(e){stage("pushback","blocked",{reason:String(e?.message??e)});}
 const supported=["a320-200","777-300er"],ends=source.runways.flatMap(r=>r.ends.map(e=>e.ident));
 report.nativePreflightUnsupportedModels=AIRCRAFT.filter(m=>!supported.includes(m.id)).map(m=>m.id);save();
 for(const modelId of supported){
  const key="native-preflight-"+modelId,model=getAircraft(modelId),rows=[];
  try{
   stage(key,"running");
   const trials=xpBaselineDepartureTrials(pack,source,preview,modelId),arr=stageXpArrivalAccess(pack,source,preview,{modelId}),arrBy=new Map(arr.candidates.map(c=>[c.standId,c])),excluded=new Map(arr.excluded.map(c=>[c.standId,c.reason]));
   for(const [i,s] of source.stands.entries()){
    const standId="xp-stand/"+i,match=xpDiagnosticStandCompatibility(pack,source,model,i),a=arrBy.get(standId),arrivalEnds=new Set(a?.connections.map(c=>c.runwayEnd)??[]);
    const row={standId,label:s.name,kind:s.kind,sourceCode:s.maxCode,eligible:match.eligible,reason:match.reason??null,runways:[],operational:false};
    for(const runwayEnd of ends){
     if(!match.eligible||s.kind!=="gate"){const status=match.eligible?"not-exercised":"excluded";row.runways.push({runwayEnd,arrival:{status},departure:{status}});continue;}
     let departure;
     try{const d=stageXpPoeDeparture(pack,source,preview,{standId,modelId,runwayEnd,towerTrial:true,departureTrials:trials});departure={status:d.status==="ready"?"preflight-ready":"blocked",takeoff:d.takeoff??null,failures:d.failures};}catch(e){departure={status:"blocked",reason:String(e?.message??e)};}
     row.runways.push({runwayEnd,arrival:{status:arrivalEnds.has(runwayEnd)?"preflight-ready":"blocked",reason:arrivalEnds.has(runwayEnd)?null:excluded.get(standId)??"No directed arrival access for runway end"},departure});
    }
    rows.push(row);
    if(i%10===0)write(key,{modelId,complete:false,rows,productionReady:false});
   }
   write(key,{modelId,complete:true,rows,productionReady:false});
   stage(key,"diagnostic",{stands:rows.length,runwayEnds:ends,arrivalReady:rows.reduce((n,r)=>n+r.runways.filter(x=>x.arrival.status==="preflight-ready").length,0),departureReady:rows.reduce((n,r)=>n+r.runways.filter(x=>x.departure.status==="preflight-ready").length,0),bidirectionalStands:rows.filter(r=>r.runways.some(x=>x.arrival.status==="preflight-ready")&&r.runways.some(x=>x.departure.status==="preflight-ready")).length});
  }catch(e){write(key,{modelId,complete:false,rows,productionReady:false});stage(key,"blocked",{reason:String(e?.message??e)});}
 }
 if(fingerprint()!==before)throw Error("Staging package mutated during audit");
 report.status="diagnostics-complete";report.blockers.push("Native per-runway preflight currently limited to A320-200 and B777-300ER; remaining models and remote procedures not fully exercised");save();
}catch(e){report.status="blocked";report.blockers.push(String(e?.message??e));save();console.error(code,String(e));process.exitCode=1;}
