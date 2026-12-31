// Isolated purchases use the real released catalogue; no persistent player state.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {NEW_NATIVE_IDS,getAircraft} from "../src/aircraft.js";
const id=process.argv[2],catalogueTrial=process.argv.includes("--catalogue"),alternateTrial=process.argv.includes("--alternate"),dir=alternateTrial?"alternate-fleet-results/"+id:catalogueTrial?"full-fleet-results/"+id:"airbus-native-results",sha=x=>createHash("sha256").update(x).digest("hex");
fs.mkdirSync(dir,{recursive:true});
const result={modelId:id,revision:process.env.GITHUB_SHA??null,scope:"isolated test-only purchase and MMMX/MMMY native operations; no production admission",status:"preparing",purchase:{status:"not-run"},preflight:null,simulatedMinutes:0,expectedLegs:8,completed:0,replayVerified:false,productionReady:false,legs:[]};
const save=()=>fs.writeFileSync(dir+"/summary.json",JSON.stringify(result,null,2));
save();
try{
 const model=getAircraft(id);
 assert.ok(!alternateTrial||catalogueTrial,"Alternate route requires catalogue trial");
 let canonical=null;
 if(catalogueTrial){
  assert.ok(model,"Unknown catalogue model");
  const {xpStagedAircraftReadiness}=await import("../src/xpStagedAircraft.js");
  result.scope="Full catalogue isolated 48h; real X-Plane source, canonical airport identities, native controller; no production admission";
  result.maker=model.maker;result.role=model.role;result.marketEligible=model.marketEligible;
  result.readiness=xpStagedAircraftReadiness(id);
  if(!result.readiness.supported||!model.marketEligible){
   result.status="blocked";result.reason=[...result.readiness.missing,...(!model.marketEligible?["not-market-eligible"]:[])].join(", ");save();
   console.error("FLEET MODEL BLOCKED",id,result.reason);process.exit(1);
  }
  const {unpackAirport}=await import("../src/airportData.js");
  const {nativeCatalogueAirport}=await import("../src/nativeAirportActivation.js");
  const airports=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")).airports.map(unpackAirport);
  canonical={home:nativeCatalogueAirport(airports,alternateTrial?process.env.FLIGHTOPS_HOME_ICAO:"MMMX"),destination:nativeCatalogueAirport(airports,process.env.FLIGHTOPS_DEST_ICAO??"MMMY")};
  result.airports=[canonical.home,canonical.destination].map(a=>({id:a.id,icao:a.icao}));save();
 }
 const activeTrial=process.argv.includes("--boeing-active"),candidateTrial=activeTrial||process.argv.includes("--boeing-candidate");
 assert.ok(catalogueTrial?model.marketEligible:model?.marketEligible&&model.gamePriceUsd===model.proposedGamePriceUsd&&(candidateTrial?(activeTrial?model.boeingProfileActive===true:model.boeingCandidateTrial===true):NEW_NATIVE_IDS.includes(id)&&model.provisionalMarketRelease),"Released provisional model or explicit isolated candidate required");
 if(candidateTrial)result.scope=activeTrial?"Released Boeing calibration, isolated mapped fixture; no airport admission":"Isolated Boeing candidate overlay; no airport admission";
 const {purchaseAircraftCart,cartAction,validateFleet,validateFleetBalance}=await import("../src/fleet.js");
 const {defaultCabin}=await import("../src/cabin.js"),{defaultOptions,orderQuote}=await import("../src/aircraftOrder.js");
 if(candidateTrial){
  const old=JSON.parse(process.env.FLIGHTOPS_CANDIDATE_BASELINE||"null");
  assert.equal(old.id,id);assert.deepEqual(model.liveries,old.liveries);
  for(const field of ["maxPassengers","lengthM","wingspanM"])assert.equal(model[field],old[field]);
  assert.equal(model.gamePriceUsd,old.price);
  const restored=validateFleet(JSON.parse(JSON.stringify(old.fleet)),old.airlineIcao);
  assert.deepEqual(restored,old.fleet,"Existing saved cabin/livery/purchase changed under candidate");
  assert.equal(validateFleetBalance(old.startingCapital,old.balance,restored),old.balance);
  const {weightBalance}=await import("../src/weightBalance.js");
  assert.ok(weightBalance(model,{passengers:model.maxPassengers,cargoKg:model.cargoKg}).withinKnownLimits);
  const {performanceProfile,performancePosition,validateMotionProfile,PERFORMANCE_VERSION}=await import("../src/flightPerformance.js");
  assert.equal(PERFORMANCE_VERSION,7);for(const oldMotion of [old.oldMotion,old.preReleaseMotion]){assert.ok(oldMotion);assert.deepEqual(performanceProfile(id,oldMotion.flight.motionProfile.version),oldMotion.profile);assert.deepEqual(validateMotionProfile(oldMotion.flight.motionProfile,oldMotion.flight),oldMotion.flight.motionProfile);assert.deepEqual([60000,120000,240000].map(t=>performancePosition(oldMotion.flight,oldMotion.flight.departure+t)),oldMotion.positions);}assert.equal(performanceProfile(id,7).rotationKt,model.rotationKt);
  const {legacyPhaseSamples}=await import("./boeing-checkpoint-compatibility.mjs");assert.deepEqual(legacyPhaseSamples(id),old.oldPhaseSamples,"Saved legacy POE phase sample changed under overlay");assert.deepEqual(legacyPhaseSamples(id,6),old.preReleasePhaseSamples,"Saved revision-6 POE phase sample changed under release");
  result.legacySave={status:"passed",unchanged:true,cabin:true,livery:true,purchasePrice:true,balance:true,version5FlightDuration:true,version5Positions:true,version6FlightDuration:true,version6Positions:true,legacyPhaseSamples:true,version6PhaseSamples:true};save();
 }
 const {standTypeCompatibility}=await import("../src/gatePlanning.js");
 const {createXpEnduranceScenario}=await import("../src/xpEnduranceScenario.js");
 const {advanceLiveProgressiveDay,liveLabReport,liveLabMarkers}=await import("../src/progressiveLiveLab.js");
 const start=Date.UTC(2026,11,7),MIN=60000,base=canonical?.home??{id:42,icao:"MMMX",ident:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072,zone:"UTC",type:"large_airport"};
 const cabin=defaultCabin(model),options=defaultOptions(id),quote=orderQuote(model,cabin,options);
 const initial={airlineIcao:"TST",homebase:base,fleet:[],airlineCabins:[],startingCapital:quote.total+1000000,balance:quote.total+1000000,operatingNetUsd:0,createdAt:start,airportPreferences:[],groundProfiles:[],blockHistory:[]};
 const buy=(p,standId)=>purchaseAircraftCart(p,cartAction([{modelId:id,registrations:["XA-TST"],deliveryStandIds:[standId],liveryId:null,cabin,options,maxTaxiSpeedKt:22}]),start);
 // Cart/financial path independently exercised before airport preflight.
 const purchased=buy(initial,"isolated-test-stand");
 assert.equal(purchased.balance,1000000);assert.equal(purchased.fleet.length,1);assert.equal(purchased.fleet[0].pricePaid,quote.total);assert.equal(purchased.fleet[0].modelId,id);assert.equal(purchased.fleet[0].liveryId,null);
 const restored=validateFleet(JSON.parse(JSON.stringify(purchased.fleet)),"TST");assert.deepEqual(restored,purchased.fleet);assert.equal(validateFleetBalance(purchased.startingCapital,purchased.balance,restored),1000000);
 assert.throws(()=>buy(purchased,"isolated-test-stand"));assert.throws(()=>buy({...initial,startingCapital:0,balance:0},"isolated-test-stand"));
 assert.equal(initial.fleet.length,0);assert.equal(initial.balance,quote.total+1000000);
 result.purchase={status:"passed",quote:quote.total,seats:model.maxPassengers,registration:restored[0].registration,saveRestore:true,negativeChecks:true,delivery:"not-yet-validated"};save();
 const destinationCode=process.env.FLIGHTOPS_DEST_ICAO??"MMMY";
 assert.ok(alternateTrial||["MMMY","EDDM"].includes(destinationCode),"Unsupported test destination");
 const homeFile=alternateTrial?"public/xplane-preview/"+canonical.home.icao+".dat":"public/xplane-preview/MMMX.dat",homeRaw=fs.readFileSync(homeFile,"utf8");
 let destFile="public/xplane-preview/MMMY/MMMY.dat",destRaw,sourceEvidence={};
 if(alternateTrial){destFile="public/xplane-preview/"+canonical.destination.icao+".dat";destRaw=fs.readFileSync(destFile,"utf8");}
 else if(destinationCode==="EDDM"){
  // Use the same immutable archive revision published by Pages, verify the
  // index and the exact Git blob before the staged adapter sees any data.
  const {normalizeXpSourceIndex,verifyXpSourceBytes}=await import("../src/xpSourceAcquisition.js");
  const baseURL="https://kevinbraeunlin-sudo.github.io/FlightOps/xplane-preview/";
  async function bytes(url,limit){
   const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
   assert.ok(response.ok,"Source HTTP "+response.status+" "+url);
   const reader=response.body.getReader(),chunks=[];let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error("Source exceeds bounded size");}chunks.push(value);}
   return Buffer.concat(chunks,total);
  }
  const index=JSON.parse((await bytes(baseURL+"index.json",2*1024*1024)).toString("utf8"));
  assert.equal(index.sourceSha256,"82df60d737257f183b9a3c53aaaaf24ec5658a5f82656de7986ae9304afb6cce","Published source archive revision differs");
  const entry=normalizeXpSourceIndex(index).get(destinationCode);assert.ok(entry,"EDDM not published");
  destFile=baseURL+entry.path;
  const source=await verifyXpSourceBytes(await bytes(destFile,12*1024*1024),entry,{id:43,icao:"EDDM",lat:48.3538,lng:11.7861});
  destRaw=source.raw;sourceEvidence={gitBlobSha:source.gitBlobSha,archiveSha256:index.sourceSha256,format:source.format};
 }else destRaw=fs.readFileSync(destFile,"utf8");
 const raw=[homeRaw,destRaw];
 if(catalogueTrial){
  // Verify exact source bytes against the checked-in source index and real
  // catalogue identity before exercising the shared controller.
  const {normalizeXpSourceIndex,verifyXpSourceBytes}=await import("../src/xpSourceAcquisition.js");
  const index=normalizeXpSourceIndex(JSON.parse(fs.readFileSync("public/xplane-preview/index.json","utf8")));
  const sourceProof=[];
  for(const [i,a] of [canonical.home,canonical.destination].entries()){
   const e=index.get(a.icao);
   if(!alternateTrial&&i===1&&destinationCode==="EDDM"){assert.ok(sourceEvidence.gitBlobSha);sourceProof.push(sourceEvidence.gitBlobSha);continue;}
   assert.ok(e,"Missing local source index for "+a.icao);
   const v=await verifyXpSourceBytes(Buffer.from(raw[i],"utf8"),e,a);sourceProof.push(v.gitBlobSha);
  }
  result.sourceProof=sourceProof;
 }
 result.source=[{icao:canonical?.home.icao??"MMMX",file:homeFile,sha256:sha(homeRaw)},{icao:destinationCode,file:destFile,sha256:sha(destRaw),...sourceEvidence}];
 result.scope+=" · "+(canonical?.home.icao??"MMMX")+"–"+destinationCode+" · exact source and stand evidence";
 const homeStandRank=Number(process.env.FLIGHTOPS_HOME_STAND_RANK??0),destStandRank=Number(process.env.FLIGHTOPS_DEST_STAND_RANK??0);
 const homeStandId=process.env.FLIGHTOPS_HOME_STAND_ID??null;
 result.standSelection={homeStandRank,destStandRank,homeStandId,destinationCode};result.scenery="x-plane-apt.dat";save();
 const lab=createXpEnduranceScenario(...raw,{modelId:id,homeStandRank,destStandRank,homeStandId,destinationCode,catalogueAirports:canonical,alternateBlockMinutes:alternateTrial?Number(process.env.FLIGHTOPS_BLOCK_MINUTES):null,purchase:(p,departureStand,arrivalStand)=>{
  const purchasedAtStand=buy({...initial,homebase:p.homebase},departureStand.id);
  const compatibility=standTypeCompatibility({...p,fleet:purchasedAtStand.fleet},p.homebase.id,id,arrivalStand,false);
  assert.ok(compatibility.ok,"Delivery stand incompatible: "+compatibility.reason);
  result.purchase.delivery="compatible staged stand; initialized by native occupancy adapter";result.purchase.standId=departureStand.id;save();
  return {...p,...purchasedAtStand,routes:p.routes,unlimitedTestFunds:false};
 }});
 result.preflight=lab.preflight;result.expectedLegs=lab.expectedLegs;if(homeStandId!==null)assert.equal(lab.homeStandId,homeStandId,"Exact requested stand was substituted");
 const {scenario,ctx}=lab,packHashes=Object.fromEntries(Object.entries(ctx.groundByAirport).map(([k,p])=>[k,sha(JSON.stringify(p))]));
 result.source.forEach((s,i)=>s.stagedPackageSha256=packHashes[i===0?base.id:(canonical?.destination.id??43)]);
 let state=lab.initial,checkpoint=null,prior=new Map();const keys=["OUT","OFF","ON","IN"],finite=Number.isFinite,rowsOf=s=>Object.values(s.records).sort((a,b)=>a.scheduled-b.scheduled);
 assert.equal(rowsOf(state).length,result.expectedLegs);assert.ok(rowsOf(state).every(r=>r.aircraftId===1),"All dated legs must use the same tail: "+JSON.stringify(rowsOf(state).map(r=>({number:r.number,scheduled:r.scheduled,aircraftId:r.aircraftId,status:r.status,reason:r.activationWait}))));
 const trace=dir+"/samples.jsonl";fs.writeFileSync(trace,"");
 result.status="running";save();
 for(let m=5;m<=2880;m+=5){
  state=advanceLiveProgressiveDay(state,start+m*MIN,ctx);
  const rows=rowsOf(state),report=liveLabReport(state,scenario),markers=liveLabMarkers(state,scenario);
  result.simulatedMinutes=m;result.completed=rows.filter(r=>finite(r.actual.IN)).length;result.legs=rows.map(r=>({number:r.number,scheduled:r.scheduled,actual:r.actual,originId:r.originId,destinationId:r.destinationId,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason??r.groundPreview?.towerWait??r.activationWait,arrivalStand:r.arrivalStand?.stand?.label,arrivalStandId:r.arrivalStand?.stand?.id,departureStand:r.groundPreview?.stand?.label,departureStandId:r.groundPreview?.stand?.id,departureRunway:r.groundPreview?.taxi?.runwayEnd??r.groundPreview?.runwayEnd,arrivalRunway:r.groundPreview?.landing?.plan?.ident,exitSpeedKt:r.groundPreview?.landing?.exit?.entrySpeedKt,releaseNodeId:r.groundPreview?.landing?.exit?.releaseNodeId,rolloutDecision:r.groundPreview?.landing?.rolloutDecision,rollingTaxiInReason:r.groundPreview?.rollingTaxiInReason,arrivalReservationReason:r.arrivalStand?.reason,goArounds:r.groundPreview?.approach?.goAroundCount??0}));
  const sample={minute:m,completed:result.completed,phase:state.tails[0]?.phase,blocked:report.blocked,waiting:report.waiting,runwayIntrusions:report.runwayIntrusions,active:result.legs.find(r=>r.actual.OUT!=null&&r.actual.IN==null)??null};result.latest=sample;fs.appendFileSync(trace,JSON.stringify(sample)+"\n");
  assert.equal(state.cursor,start+m*MIN);assert.equal(state.tails.length,1);assert.equal(report.runwayIntrusions,0,"Sampled unauthorized runway intrusion");assert.ok(markers.every(x=>[x.lat,x.lng,x.heading].every(finite)));
  for(const [i,r] of rows.entries()){
   const k=r.routeId+":"+r.scheduled,old=prior.get(k)||{};
   for(const [j,key] of keys.entries()){if(finite(old[key]))assert.equal(r.actual[key],old[key]);if(finite(r.actual[key]))assert.ok(j===0?r.actual[key]>=r.scheduled:finite(r.actual[keys[j-1]])&&r.actual[key]>r.actual[keys[j-1]],"Invalid OOOI");}
   if(i&&finite(r.actual.OUT))assert.ok(finite(rows[i-1].actual.IN)&&r.actual.OUT>rows[i-1].actual.IN,"Departure before actual prior IN");prior.set(k,{...r.actual});
  }
  if(m===1440){checkpoint=JSON.parse(JSON.stringify(state));fs.writeFileSync(dir+"/checkpoint-24h.json",JSON.stringify(checkpoint));}
  if(m===1500){let restored=checkpoint;for(let n=1445;n<=1500;n+=5)restored=advanceLiveProgressiveDay(restored,start+n*MIN,ctx);assert.deepEqual(restored,state,"24h checkpoint replay diverged");result.replayVerified=true;}
  if(m===5||m%60===0){save();console.log(catalogueTrial?"FULL FLEET NATIVE":"AIRBUS NATIVE",JSON.stringify({id,...sample}));}
 }
 assert.equal(result.completed,result.expectedLegs,"Not all expected legs completed");assert.ok(result.replayVerified);
 assert.equal(state.tails[0].airportId,base.id);assert.equal(state.parkedStands?.[1]?.id,lab.homeStandId);
 for(const [i,r] of rowsOf(state).entries()){const g=r.groundPreview;assert.equal(r.arrivalStand?.stand?.id,i%2?lab.homeStandId:lab.destStandId);assert.ok(g?.landing?.vacatedAt>r.actual.ON&&g.landing.vacatedAt<r.actual.IN);assert.equal(g.taxiIn?.maxTaxiSpeedKt,22);assert.equal(g.landing.performanceVersion,7,"New flight did not retain performance revision through landing");if(i)assert.equal(r.turnaround?.onBlockAt,rowsOf(state)[i-1].actual.IN);}
 for(const [k,p] of Object.entries(ctx.groundByAirport))assert.equal(sha(JSON.stringify(p)),packHashes[k]);
 result.status="completed";save();console.log(catalogueTrial?"FULL FLEET NATIVE RESULT":"AIRBUS NATIVE RESULT",JSON.stringify(result));
}catch(e){result.status="failed";result.error=String(e?.stack??e);if(e?.preflight)result.preflight=e.preflight;save();console.error(catalogueTrial?"FULL FLEET NATIVE FAILURE":"AIRBUS NATIVE FAILURE",JSON.stringify(result));process.exitCode=1;}
