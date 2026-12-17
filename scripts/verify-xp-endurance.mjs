// Actual native X-Plane POE endurance, not scripted milestones or production admission.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {performance} from "node:perf_hooks";
import {parseAirport,previewXpAirport,previewMMMX} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "../src/xplanePoeGround.js";
import {stageXpArrivalStands} from "../src/xplanePoeArrival.js";
import {xpBaselineDepartureTrials} from "../src/xplaneBaselineMovement.js";
import {initLiveProgressiveDayFromOccupancy,advanceLiveProgressiveDay,liveLabReport,liveLabMarkers} from "../src/progressiveLiveLab.js";
import {distance} from "../src/runwayPlanning.js";
const MIN=60000,DAY=1440*MIN,start=Date.UTC(2026,11,7),end=start+2*DAY,modelId="777-300er",dir="xp-endurance-results";
fs.mkdirSync(dir,{recursive:true});
const trace=dir+"/samples.jsonl";fs.writeFileSync(trace,"");
const started=performance.now(),summary={status:"preparing",revision:process.env.GITHUB_SHA??null,scope:"isolated staged X-Plane MMMX/MMMY single-tail endurance, no production admission",modelId,requestedHours:48,simulatedMinutes:0,expectedLegs:8,productionReady:false,source:[],checkpoints:[],replayVerified:false};
const hash=x=>createHash("sha256").update(x).digest("hex");
function save(status,extra={}){Object.assign(summary,{status,wallMs:Math.round(performance.now()-started)},extra);fs.writeFileSync(dir+"/summary.json",JSON.stringify(summary,null,2));}
function load(file,airport){
 const raw=fs.readFileSync(file,"utf8"),lines=raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s)),format=Number(lines.find(s=>/^(1130|1200)\s/.test(s))?.trim().split(/\s+/)[0]);
 assert.ok(first>=0&&last>first&&[1130,1200].includes(format),"Invalid source "+airport.icao);
 const source=parseAirport(lines.slice(first,last),format),a={...airport,ident:airport.icao,elevationFt:source.elevationFt,type:"large_airport",zone:"UTC"};
 const pack=stageXpInfrastructure(source,a,1),preview=a.icao==="MMMX"?previewMMMX(source,a.id):previewXpAirport(source,a.id,a);
 summary.source.push({icao:a.icao,file,sha256:hash(raw),stagedPackageSha:hash(JSON.stringify(pack)),format});
 return {airport:a,source,pack,preview};
}
function pair(x,preferred,runwayEnds){
 const arrivals=stageXpArrivalStands(x.pack,x.source,x.preview,modelId),trials=xpBaselineDepartureTrials(x.pack,x.source,x.preview,modelId),candidates=[...arrivals.stands].sort((a,b)=>Number(preferred(b))-Number(preferred(a))||a.id.localeCompare(b.id));
 const attempts=[];
 for(const stand of candidates){
  if(!trials.some(t=>t.standId===stand.id))continue;
  for(const runwayEnd of runwayEnds){
   const dep=stageXpPoeDeparture(x.pack,x.source,x.preview,{modelId,standId:stand.id,runwayEnd,towerTrial:true,departureTrials:trials});
   attempts.push({standId:stand.id,label:stand.label,runwayEnd,status:dep.status});
   if(dep.status==="ready"&&distance(dep.stand.position,stand.position)*1852<=.1&&Math.abs((dep.stand.heading-stand.heading+540)%360-180)<=5)return {dep,arrival:{...arrivals,stands:[stand]},stand,attempts};
  }
 }
 summary.preflightFailure={airport:x.airport.icao,attempts,arrivalExclusions:arrivals.excluded};throw Error("No bidirectional staged stand for "+x.airport.icao);
}
const finite=Number.isFinite;
const actualKeys=["OUT","OFF","ON","IN"];
function rowsOf(s){return Object.values(s.records).sort((a,b)=>a.scheduled-b.scheduled);}
function leg(r){const g=r.groundPreview;return {number:r.number,scheduled:r.scheduled,originId:r.originId,destinationId:r.destinationId,aircraftId:r.aircraftId,status:r.status,actual:r.actual,stage:g?.stage,reason:g?.reason??g?.towerWait??r.activationWait,arrivalStand:r.arrivalStand?.stand?.label,departureStand:g?.stand?.label,departureRunway:g?.taxi?.runwayEnd??g?.runwayEnd,arrivalRunway:g?.landing?.plan?.ident,runwayVacatedAt:g?.landing?.vacatedAt,rollingJoin:g?.taxiIn?.exitPrefix===true,highSpeedExit:g?.landing?.exit?.highSpeed??null,exitSpeedKt:g?.landing?.exit?.entrySpeedKt??null,goArounds:g?.approach?.goAroundCount??0,turnaroundOnBlockAt:r.turnaround?.onBlockAt};}
save("preparing");
try{
 const mex=load("public/xplane-preview/MMMX.dat",{id:42,icao:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072}),mty=load("public/xplane-preview/MMMY/MMMY.dat",{id:43,icao:"MMMY",iata:"MTY",name:"Monterrey",lat:25.778,lng:-100.107});
 const a=pair(mex,s=>/57A/i.test(s.label),["05R","23L"]),b=pair(mty,s=>s.id==="xp-stand/69",["11","29"]);
 summary.preflight=[{icao:"MMMX",stand:a.stand.label,standId:a.stand.id,departureRunway:a.dep.runwayEnd,attempts:a.attempts},{icao:"MMMY",stand:b.stand.label,standId:b.stand.id,departureRunway:b.dep.runwayEnd,attempts:b.attempts}];
 const home=mex.airport,dest=mty.airport,ground={42:mex.pack,43:mty.pack},runways={42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source)},stands={42:[a.stand],43:[b.stand]};
 const routes=["05:00","09:00","13:00","17:00"].map((departure,i)=>({id:i+1,origin:i%2?dest:home,destination:i%2?home:dest,flightNumber:String(101+i),departure,days:[0,1],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-DAY}));
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration:"XA-TST",options:{},maxTaxiSpeedKt:22,testFunded:true}],routes,airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:Object.fromEntries(routes.map(r=>[r.id,1])),carriers:{1:"TST"},mappedAirports:[home,dest]};
 const trial=(origin,destination)=>({originId:origin,destinationId:destination,destinationFetchedAt:ground[destination].fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false});
 const ctx={profile,data:mex.pack,groundByAirport:ground,mappedAirports:[home,dest],environmentAt:at=>({wall:at,runways,winds:{},stands,runwayConditions:{42:"Dry",43:"Dry"}}),towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingDepartures:{42:a.dep,43:b.dep},xpStagingArrivals:{42:a.arrival,43:b.arrival},xpStagingAirTrials:{42:trial(42,43),43:trial(43,42)}};
 let state=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:a.dep.stand}],start,end),checkpoint=null,prior=new Map();
 summary.legs=rowsOf(state).map(leg);save("running");
 assert.equal(summary.legs.length,8,"Expected eight dated legs");
 assert.ok(summary.legs.every(r=>r.aircraftId===1),"All test legs must be assigned to same tail");
 for(let minute=5;minute<=2880;minute+=5){
  const target=start+minute*MIN,t0=performance.now();
  state=advanceLiveProgressiveDay(state,target,ctx);
  const rows=rowsOf(state),report=liveLabReport(state,scenario),markers=liveLabMarkers(state,scenario);
  summary.simulatedMinutes=(state.cursor-start)/MIN;
  summary.legs=rows.map(leg);
  const counts=Object.fromEntries(actualKeys.map(k=>[k,rows.filter(r=>finite(r.actual[k])).length]));
  const sample={minute,simulatedMinutes:summary.simulatedMinutes,counts,phase:state.tails[0]?.phase,airportId:state.tails[0]?.airportId,blocked:report.blocked,runwayIntrusions:report.runwayIntrusions,waiting:report.waiting,goAroundAttempts:report.landing.goAroundAttempts,cycles:report.cycles,airports:report.airports,wallMs:Math.round(performance.now()-t0),heapMiB:Math.round(process.memoryUsage().heapUsed/1048576),active:summary.legs.find(r=>r.actual.OUT!=null&&r.actual.IN==null)??null};
  summary.latest=sample;fs.appendFileSync(trace,JSON.stringify(sample)+"\n");
  assert.equal(state.cursor,target,"Simulation clock stalled");
  assert.equal(state.tails.length,1,"Unexpected tail count");
  assert.equal(new Set(markers.map(m=>m.id)).size,markers.length,"Duplicate marker");
  assert.ok(markers.every(m=>[m.lat,m.lng,m.heading].every(finite)),"Invalid marker pose");
  assert.equal(report.runwayIntrusions,0,"Sampled unauthorized runway intrusion");
  for(const [i,r] of rows.entries()){
   const key=r.routeId+":"+r.scheduled,old=prior.get(key)||{};
   for(const [j,k] of actualKeys.entries()){
    if(finite(old[k]))assert.equal(r.actual[k],old[k],"Actual milestone changed "+key+" "+k);
    if(finite(r.actual[k]))assert.ok(j===0?r.actual[k]>=r.scheduled:finite(r.actual[actualKeys[j-1]])&&r.actual[k]>r.actual[actualKeys[j-1]],"Invalid OOOI order "+key);
   }
   if(i>0&&finite(r.actual.OUT))assert.ok(finite(rows[i-1].actual.IN)&&r.actual.OUT>rows[i-1].actual.IN,"New departure before prior on-block");
   prior.set(key,{...r.actual});
  }
  if(minute===1440){checkpoint=JSON.parse(JSON.stringify(state));fs.writeFileSync(dir+"/checkpoint-24h.json",JSON.stringify(checkpoint));summary.checkpoints.push({minute,counts});}
  if(minute===1500){let restored=checkpoint;for(let m=1445;m<=1500;m+=5)restored=advanceLiveProgressiveDay(restored,start+m*MIN,ctx);assert.deepEqual(restored,state,"24-hour serialized checkpoint diverged");summary.replayVerified=true;}
  if(minute%60===0||minute===5){save("running");console.log("XP ENDURANCE",JSON.stringify({minute,counts,phase:sample.phase,blocked:sample.blocked,waiting:sample.waiting,runwayIntrusions:sample.runwayIntrusions,goAroundAttempts:sample.goAroundAttempts,active:sample.active}));}
 }
 assert.equal(summary.simulatedMinutes,2880);
 assert.ok(summary.replayVerified,"Checkpoint replay not verified");
 const rows=rowsOf(state);
 assert.equal(rows.filter(r=>finite(r.actual.IN)).length,8,"Not all eight legs completed actual OOOI");
 assert.equal(state.tails[0].airportId,42,"Tail did not return to home airport");
 assert.equal(state.parkedStands?.[1]?.id,a.stand.id,"Tail not parked at verified home stand");
 for(const [i,r] of rows.entries()){
  const g=r.groundPreview,expected=i%2?a.stand:b.stand;
  assert.equal(r.arrivalStand?.stand?.id,expected.id,"Wrong arrival stand");
  assert.ok(finite(g?.landing?.vacatedAt)&&g.landing.vacatedAt>r.actual.ON&&g.landing.vacatedAt<r.actual.IN,"Runway vacate not evidenced");
  assert.equal(g.taxiIn?.maxTaxiSpeedKt,22,"Wrong individual taxi speed");
  if(i)assert.equal(r.turnaround?.onBlockAt,rows[i-1].actual.IN,"Turnaround not linked to actual on-block");
 }
 assert.equal(hash(JSON.stringify(mex.pack)),summary.source[0].stagedPackageSha,"MMMX source package changed");
 assert.equal(hash(JSON.stringify(mty.pack)),summary.source[1].stagedPackageSha,"MMMY source package changed");
 save("completed");console.log("XP ENDURANCE RESULT",JSON.stringify(summary));
}catch(e){save("failed",{error:String(e?.stack??e)});console.error("XP ENDURANCE FAILURE",JSON.stringify(summary));process.exitCode=1;}
