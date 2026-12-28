// External source-pinned audit, not a second movement engine or admission.
// Actual production native preflight functions, canonical catalogue identities.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {unpackAirport} from "../src/airportData.js";
import {nativeCatalogueAirport,nativeActivationCandidate} from "../src/nativeAirportActivation.js";
import {parseAirport,previewMMMX,previewXpAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "../src/xplanePoeGround.js";
import {stageXpArrivalStands} from "../src/xplanePoeArrival.js";
import {xpBaselineDepartureTrials} from "../src/xplaneBaselineMovement.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
import {xpStagedAircraftSupported} from "../src/xpStagedAircraft.js";
import {getAircraft} from "../src/aircraft.js";
import {aircraftCode} from "../src/standCodes.js";
import {surfaceRunwayAllowed,requiredDepartureTow} from "../src/airportSurfacePolicy.js";
import {normalizeXpSourceIndex,verifyXpSourceBytes} from "../src/xpSourceAcquisition.js";
import {airportAdmission} from "../src/airportAdmission.js";
import {distance} from "../src/runwayPlanning.js";
import {airportRunwayCandidates,offset} from "../src/runwayPlanning.js";
import {landingPlan,LANDING_TOUCHDOWN_M} from "../src/progressiveLanding.js";
import {performanceProfile,casToTas} from "../src/flightPerformance.js";
import {progressiveExitCandidates,exitPose} from "../src/progressiveRunwayExit.js";
import {predictedArrivalTaxiPlan} from "../src/progressiveTaxiIn.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
import {validateStand} from "../src/gatePlanning.js";
const code=process.argv[2];assert.ok(["MMMX","EDDM"].includes(code));
const models=["777-300er","787-9","a380-800"],dir="xp-network-audit";fs.mkdirSync(dir,{recursive:true});
const sha=(x)=>createHash("sha256").update(x).digest("hex");
const catalogue=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")).airports.map(unpackAirport);
const details=JSON.parse(fs.readFileSync("src/generated/airport-details.json","utf8"));
const airport=nativeCatalogueAirport(catalogue,code);
const report={schema:1,revision:process.env.GITHUB_SHA??null,icao:code,airportId:airport.id,admission:airportAdmission.entryFor(airport),scope:"actual native preflight only; no live movement or production admission",models:[],status:"preparing"};
const save=()=>fs.writeFileSync(dir+"/"+code+".json",JSON.stringify(report,null,2));save();
async function bytes(url,limit){
 const res=await fetch(url,{signal:AbortSignal.timeout(60000)});assert.ok(res.ok,"Source HTTP "+res.status);
 const reader=res.body.getReader(),chunks=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error("Source too large");}chunks.push(value);}
 return Buffer.concat(chunks,total);
}
try{
 let raw,sourceSha;
 if(code==="MMMX"){
  const b=fs.readFileSync("public/xplane-preview/MMMX.dat");
  assert.equal(sha(b),"eaacca727b64e77725e6ba30a56e73f3b14957f3fffb4eb3880c352c7023830a");
  raw=b.toString("utf8");sourceSha=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
 }else{
  const base="https://kevinbraeunlin-sudo.github.io/FlightOps/xplane-preview/";
  const index=JSON.parse((await bytes(base+"index.json",2*1024*1024)).toString("utf8"));
  assert.equal(index.sourceSha256,"82df60d737257f183b9a3c53aaaaf24ec5658a5f82656de7986ae9304afb6cce");
  const entry=normalizeXpSourceIndex(index).get(code);assert.ok(entry);
  const source=await verifyXpSourceBytes(await bytes(base+entry.path,12*1024*1024),entry,airport);
  raw=source.raw;sourceSha=source.gitBlobSha;assert.equal(sha(raw),"b3d881ef294eec754b05a678574180665fa8349ae0f8c4b18877eff454bcc2c8");
 }
 const lines=raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s)),format=Number(lines.find(s=>/^(1130|1200)\s/.test(s))?.trim().split(/\s+/)[0]);
 assert.ok(first>=0&&last>first&&[1130,1200].includes(format));
 const source=parseAirport(lines.slice(first,last),format),pack=stageXpInfrastructure(source,airport,1),preview=code==="MMMX"?previewMMMX(source,airport.id):previewXpAirport(source,airport.id,airport);
 assert.ok(details.zones[airport.id]&&details.runways[airport.id]?.some(r=>!r.closed));
 const originalHash=sha(JSON.stringify(pack)),runways=xpDepartureRunways(source),ends=runways.flatMap(r=>[r.le,r.he]);
 report.sourceSha=sourceSha;report.rawSha256=sha(raw);report.inventory={stands:source.stands.length,nodes:Object.keys(pack.graph.nodes).length,edges:pack.graph.edges.length,runwayEnds:ends};report.status="auditing";save();
 const distinctPrimary=new Set();
 const preferred=code==="MMMX"?{"777-300er":["T1 Gate 26","T2 Gate 67"],"787-9":["T2 Gate 67","T2 Gate 57A"],"a380-800":["T1 Gate 33A","T1 Gate 35A"]}:{};
 const legacy=code==="MMMX"?JSON.parse(fs.readFileSync("test/fixtures/mmmx-legacy-gate67-geometry.json","utf8")).parked:null;
 for(const modelId of models){
  const model=getAircraft(modelId),eligible=source.stands.map((s,i)=>({id:"xp-stand/"+i,label:s.name,kind:s.kind,sourceCode:s.maxCode,position:{lat:s.coordinates[1],lng:s.coordinates[0]},heading:s.headingTrue,...xpDiagnosticStandCompatibility(pack,source,model,i)}));
  const row={modelId,code:aircraftCode(model?.wingspanM),stagedSupported:xpStagedAircraftSupported(modelId),compatible:eligible.filter(x=>x.eligible&&x.kind==="gate").length,excluded:eligible.filter(x=>!x.eligible||x.kind!=="gate").reduce((o,x)=>(o[x.kind!=="gate"?"not-passenger-gate":x.reason]=(o[x.kind!=="gate"?"not-passenger-gate":x.reason]??0)+1,o),{}),attempts:[],verifiedPairs:[],compatibleStands:eligible.filter(x=>x.eligible&&x.kind==="gate")};
  report.models.push(row);save();
  if(!row.stagedSupported){row.status="blocked";row.reason="Native model scope not supported; model-specific calibration/acceptance needed";save();continue;}
  const trials=xpBaselineDepartureTrials(pack,source,preview,modelId),trialIds=new Set(trials.map(t=>t.standId));
  row.departureTrialStands=trialIds.size;
  const labels=preferred[modelId]??[],explicit=labels.map(label=>eligible.find(x=>x.label===label)).filter(Boolean);
  const rest=row.compatibleStands.filter(x=>trialIds.has(x.id)&&!explicit.some(e=>e.id===x.id)).sort((a,b)=>Number(distinctPrimary.has(a.id))-Number(distinctPrimary.has(b.id))||a.id.localeCompare(b.id));
  // Exact requested gates first; then a bounded sample of distinct real
  // compatible stands with mapped pushback candidates. No full coverage claim.
  const selected=[...explicit,...rest].slice(0,explicit.length+4);
  for(const s of selected){
   const attempt={standId:s.id,label:s.label,sourceCode:s.sourceCode,compatible:s.eligible,departure:[],arrival:[]};row.attempts.push(attempt);
   if(!s.eligible||s.kind!=="gate"){attempt.reason=s.reason??"Not passenger gate";save();continue;}
   try{
    const arrival=stageXpArrivalStands(pack,source,preview,modelId,{standIds:[s.id]});
    if(code==="MMMX"&&modelId==="a380-800"){
     attempt.arrivalDetails={excluded:arrival.excluded,connections:arrival.connections};
     attempt.actualExitHandoffs=[];
     const stand=arrival.stands[0],barriers=runwayBarriers(pack,airport);
     if(stand){
      const ctx={data:pack,profile:{homebase:airport,fleet:[],airportPreferences:[]},xpStagingArrival:arrival,xpStagingAirTrial:{destinationId:airport.id,destinationFetchedAt:pack.fetchedAt,modelId,arrivalTaxi:true,operational:false,productionReady:false}};
      const fieldFt=airport.elevationFt;
      for(const runway of airportRunwayCandidates(airport,0,"arrival",{wall:0,runways:{[airport.id]:runways},winds:{}},null,modelId)){
       const plan=landingPlan({destinationId:airport.id,runway,fieldFt},modelId,airport,barriers);if(!plan)continue;
       const pose={...offset(plan.threshold,plan.heading,LANDING_TOUCHDOWN_M/1852),heading:plan.heading,altitudeFt:fieldFt,aglFt:0,airborne:false,groundSpeedKt:casToTas(performanceProfile(modelId).approachIAS,fieldFt)};
       const landing={plan,modelId,stage:"Landing roll",touchdownAt:0,lastAt:0,routeId:1};
       const exits=progressiveExitCandidates(pack,airport,barriers,landing,pose,[],[],1);
       for(const exit of exits){
        const release=exitPose(exit,exit.durationMs,fieldFt),taxi=predictedArrivalTaxiPlan(ctx,{modelId,id:1},{groundPreview:{landing}},exit,release,barriers,stand);
        if(taxi)attempt.actualExitHandoffs.push({runway:runway.ident,exit:exit.exitRef,releaseNodeId:exit.releaseNodeId,crossingKeys:exit.crossingKeys,taxiLimit:taxi.limit.kind,distanceM:taxi.distanceM,handoff:taxi.handoff});
       }
      }
     }
    }
    attempt.arrival=Array.from(new Set((arrival.connections??[]).flatMap(x=>x.connections.map(c=>c.runwayEnd)))).filter(e=>surfaceRunwayAllowed(airport,e,modelId));
    if(!attempt.arrival.length){attempt.reason=arrival.excluded?.[0]?.reason??"No independent arrival route";save();continue;}
    if(requiredDepartureTow(airport,s,modelId)){attempt.reason="Special towing procedure required; verified release not configured";save();continue;}
    if(!trialIds.has(s.id)){attempt.reason="No mapped pushback trial";save();continue;}
    const order=(code==="MMMX"?["05R","23L","05L","23R"]:["08L","26R","08R","26L"]).filter(e=>ends.includes(e)&&surfaceRunwayAllowed(airport,e,modelId));
    for(const departure of order){
     const dep=stageXpPoeDeparture(pack,source,preview,{modelId,standId:s.id,runwayEnd:departure,towerTrial:true,departureTrials:trials});
     attempt.departure.push({runwayEnd:departure,status:dep.status,reason:dep.status==="ready"?null:dep.failures?.[0]?.reason??null});
     if(dep.status!=="ready")continue;
     // Choose one explicitly tested independent arrival direction; test
     // full candidate consistency using the existing activation validator.
     const arrivalEnd=attempt.arrival.find(e=>e===(code==="MMMX"?"23L":"08L"))??attempt.arrival[0];
     const scope=[{modelId,standId:s.id,label:s.label,departure,arrival:arrivalEnd}];
     const c=nativeActivationCandidate(airport,sourceSha,pack,[{modelId,standId:s.id,departure:dep,arrival}],scope);
     if(c.status==="candidate-ready"){
      row.verifiedPairs.push({standId:s.id,label:s.label,departure,arrival:arrivalEnd,position:dep.stand.position,heading:dep.stand.heading,combinations:c.combinations});
      break;
     }
     attempt.reason=c.blocked[0]?.reason??"Candidate verification failed";
    }
   }catch(e){attempt.reason=String(e?.message??e);}
   save();
   if(row.verifiedPairs.some(x=>!distinctPrimary.has(x.standId))&&explicit.every(x=>row.attempts.some(a=>a.standId===x.id)))break;
  }
  const primary=row.verifiedPairs.find(x=>!distinctPrimary.has(x.standId))??null;
  if(primary)distinctPrimary.add(primary.standId);
  row.distinctPrimary=primary;
  row.status=row.verifiedPairs.length?"candidate-ready":"blocked";if(!row.verifiedPairs.length)row.reason="No verified pair in bounded search";
  if(code==="MMMX"&&modelId==="a380-800"){
   // Regression from the exact published source, not a synthetic path.
   // Preserve the working independent Gate33A arrival. Gate35A may be
   // improved later; do not make its present failure a required outcome.
   const a=row.attempts.find(x=>x.standId==="xp-stand/33");
   assert.ok(a,"Exact Gate33A missing");
   for(const end of ["05R","23L"]){
    assert.ok(a.arrivalDetails?.connections?.some(x=>x.connections.some(c=>c.runwayEnd===end&&c.crossingPreflight===true)),"Gate33A crossing preflight lost for "+end);
    assert.ok(a.actualExitHandoffs?.some(x=>x.runway===end&&x.taxiLimit==="runway crossing required"),"Gate33A actual rollout/taxi handoff lost for "+end);
   }
   for(const standId of ["xp-stand/33","xp-stand/36"]){
    const special=stageXpPoeDeparture(pack,source,preview,{modelId,standId,runwayEnd:"05R",towerTrial:true,departureTrials:trials});
    assert.equal(special.status,"blocked","Unverified special tow was allowed");
    assert.ok(special.failures.some(x=>x.reason==="Special towing procedure required; verified release not configured"),"Missing explicit special tow blocker");
   }
   row.regression={gate33aIndependentArrivals:true,modeledRolloutTaxiHandoffs:true,specialDepartureBlocked:true};
  }
  if(legacy&&modelId==="787-9"){
   const gate=eligible.find(x=>x.label==="T2 Gate 67");
   if(gate){const m=distance(legacy.position,gate.position)*1852,heading=Math.abs((legacy.heading-gate.heading+540)%360-180);
    row.legacyGate67={oldStandId:legacy.id,nativeStandId:gate.id,distanceM:m,headingDifferenceDeg:heading,poseMatches:m<=.1&&heading<=5,reason:m>.1||heading>5?"Position cannot be silently replaced":"Pose match only; admission and full migration remain required"};
   }
  }
  assert.equal(sha(JSON.stringify(pack)),originalHash,"Source package changed");
  console.log("XP NETWORK MODEL",JSON.stringify({icao:code,modelId,code:row.code,compatible:row.compatible,departureTrialStands:row.departureTrialStands,status:row.status,reason:row.reason,verifiedPairs:row.verifiedPairs,distinctPrimary:row.distinctPrimary,attempts:row.attempts,legacyGate67:row.legacyGate67}));save();
 }
 report.status="audit-complete";report.productionReady=false;save();
 console.log("XP NETWORK SUMMARY",JSON.stringify({icao:code,airportId:airport.id,sourceSha,inventory:report.inventory,models:report.models.map(r=>({modelId:r.modelId,status:r.status,compatible:r.compatible,verifiedPairs:r.verifiedPairs.length,reason:r.reason}))}));
}catch(e){report.status="error";report.error=String(e?.stack??e);save();throw e;}
