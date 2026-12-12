// Independent deterministic reference day; does NOT access private browser saves.
// Uses the same legacy dispatcher and actual published home-airport geometry.
import {readFileSync,mkdirSync,writeFileSync,renameSync,appendFileSync} from "node:fs";
import {join} from "node:path";
import {performance} from "node:perf_hooks";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createAirportDay,createMunichEnvironment,initMunichDay,advanceMunichDay,labView,labReport,createTrafficEvidence,collectTrafficEvidence,trafficEvidenceReport,DAY_START,MIN} from "../src/munichDayLab.js";
import {newTestRecording,observeTestRecording,recorderIssue,stopTestRecording,testRecordingReport} from "../src/testRecorder.js";
const [code,pack,out,minutesRaw="1440"]=process.argv.slice(2),minutes=Number(minutesRaw);
if(!["EDDM","EDDS"].includes(code)||!Number.isInteger(minutes)||minutes<1||minutes>1440||!pack||!out)throw Error("Invalid reference test arguments");
mkdirSync(out,{recursive:true});
const started=Date.now(),profileKey="reference:"+code;
const report=newTestRecording({wall:started,gameAt:DAY_START,profileKey,version:JSON.parse(readFileSync("package.json","utf8")).version,engine:"legacy-reference"});
let d=null,scenario=null,env=null,lastSummary=null,completed=false,error=null;
const evidence=createTrafficEvidence(),target=DAY_START+minutes*MIN;
function write(){
 const payload={...testRecordingReport(report),reference:{airport:code,requestedMinutes:minutes,completed,simulationStart:DAY_START,simulationCursor:d?.cursor??null,elapsedWallMs:Date.now()-started,summary:lastSummary,error,traffic:trafficEvidenceReport(evidence),limitations:["Fictional timetable; not the owner's private airline.","Only home-airport ground geometry is mapped in this reference fixture.","No real iPhone rendering or actual user interactions; no dedicated tow scenario."]}};
 const file=join(out,"report.json");writeFileSync(file+".tmp",JSON.stringify(payload,null,2));renameSync(file+".tmp",file);
}
write();
try{
 const catalog=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
 const row=catalog.airports.find(r=>[r[1],r[2],r[4]].includes(code));if(!row)throw Error("Airport absent from catalogue");
 const home=unpackAirport(row),runways=details.runways[home.id],ground=normalizeStaticPack(JSON.parse(readFileSync(pack,"utf8")),home,DAY_START);
 scenario=createAirportDay(home,runways,1,code);env=createMunichEnvironment(scenario,runways,ground);
 report.fleet=scenario.profile.fleet.map(a=>({id:a.id,registration:a.registration,modelId:a.modelId}));
 report.routes=scenario.profile.routes.map(r=>({id:r.id,number:r.flightNumber,origin:r.origin.icao,destination:r.destination.icao,departure:r.departure}));
 d=initMunichDay(scenario,env,true);
 let last=performance.now();
 function observe(next,t){
  const now=performance.now(),ms=now-last;last=now;
  const view=labView(scenario,next,t);observeTestRecording(report,view,{wall:Date.now(),cursor:next.cursor,gameAt:t,profileKey,performance:{"reference-step":{max:Math.round(ms),p95:Math.round(ms)}},visible:false});
  collectTrafficEvidence(evidence,next.flights,t);
 }
 observe(d,d.cursor);
 for(let t=DAY_START+MIN;t<=target;t+=MIN){
  d=advanceMunichDay(scenario,d,t,env,true,observe);
  if((t-DAY_START)%(15*MIN)===0||t===target){
   lastSummary=labReport(scenario,d,d.cursor,env);
   const line={simulationAt:d.cursor,elapsedWallMs:Date.now()-started,summary:lastSummary};
   appendFileSync(join(out,"checkpoints.jsonl"),JSON.stringify(line)+"\n");
   console.log(code,new Date(d.cursor).toISOString(),JSON.stringify({scheduled:lastSummary.scheduled,assigned:lastSummary.assigned,arrived:lastSummary.arrived,cancelled:lastSummary.cancelled,conflicts:lastSummary.conflicts}));
   write();
  }
 }
 if(d.cursor<target)throw Error("Reference simulation did not reach target");
 completed=true;
}catch(e){error=String(e?.stack||e);recorderIssue(report,"reference-error",Date.now(),d?.cursor??DAY_START,error);process.exitCode=1;console.error(error);}
finally{stopTestRecording(report,Date.now(),completed?"reference completed":"reference interrupted");write();}
