import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {parseAirport,previewXpAirport,previewMMMX} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "../src/xplanePoeGround.js";
import {stageXpArrivalAccess,stageXpArrivalStands} from "../src/xplanePoeArrival.js";
import {xpBaselineDepartureTrials} from "../src/xplaneBaselineMovement.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
import {getAircraft} from "../src/aircraft.js";
import {aircraftCode} from "../src/standCodes.js";
import {initLiveProgressiveDayFromOccupancy,advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
const modelId="777-300er",model=getAircraft(modelId),registration="XA-TST";
function load(path,airport){
 const raw=fs.readFileSync(new URL(path,import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const a={...airport,ident:airport.icao,elevationFt:source.elevationFt,type:"large_airport",zone:"UTC"};
 const pack=stageXpInfrastructure(source,a,1),preview=a.icao==="MMMX"?previewMMMX(source,a.id):previewXpAirport(source,a.id,a);
 return {airport:a,source,pack,preview};
}
const mex=load("../public/xplane-preview/MMMX.dat",{id:42,icao:"MMMX",iata:"MEX",lat:19.436,lng:-99.072});
const mty=load("../public/xplane-preview/MMMY/MMMY.dat",{id:43,icao:"MMMY",iata:"MTY",lat:25.778,lng:-100.107});
const report={registration,modelId,code:aircraftCode(model.wingspanM),productionReady:false,fullFlightAccepted:false};
function save(){fs.writeFileSync("b77w-trial-report.json",JSON.stringify(report,null,2));}
test("XA-TST Code E source inventory and independent arrival access MMMY",()=>{
 assert.equal(report.code,"E");
 const gates=x=>x.source.stands.flatMap((s,i)=>s.kind==="gate"&&xpDiagnosticStandCompatibility(x.pack,x.source,model,i).eligible?[{id:"xp-stand/"+i,label:s.name,code:s.maxCode}]:[]);
 const a=stageXpArrivalAccess(mty.pack,mty.source,mty.preview,{modelId});
 report.inventory={MMMX:gates(mex),MMMY:gates(mty)};
 report.arrival={status:a.status,candidates:a.candidates.map(c=>({id:c.standId,label:c.label,code:c.standCode,runwayEnds:[...new Set(c.connections.map(r=>r.runwayEnd))]})),excluded:a.excluded,actualON:false,actualIN:false};
 save();console.log("B77W arrival",JSON.stringify(report.arrival));
 assert.equal(a.productionReady,false);
 assert.equal(a.status,"arrival-candidates-ready",JSON.stringify(a.excluded));
});
for(const runwayEnd of ["05R","23L"])test("XA-TST actual native POE departure MMMX "+runwayEnd,()=>{
 const before=JSON.stringify(mex.pack),trials=xpBaselineDepartureTrials(mex.pack,mex.source,mex.preview,modelId);
 report.localDepartureTrials=trials.map(t=>({id:t.standId,stand:t.trial.name,towCode:t.trial.towSourceCode,taxiCodes:[...new Set(t.trial.taxiOut.sourceEdges.map(e=>e.code))]}));
 const stage=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd,towerTrial:true});
 report.departures??={};const departure=report.departures[runwayEnd]={runwayEnd,status:stage.status,stand:stage.stand?.label,takeoff:stage.takeoff,failures:stage.failures,actualOFF:false};save();
 console.log("B77W departure admission",JSON.stringify(departure));
 assert.equal(stage.status,"ready","No verified Code E native Tower departure on "+runwayEnd+"; see failure report");
 assert.ok(stage.takeoff.remainingM>stage.takeoff.modeledRollM);
 const home=mex.airport,destination=mty.airport,start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=start+390*minute;
 const route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration,options:{},testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1}},environmentAt=at=>({wall:at,runways:{42:xpDepartureRunways(mex.source)},winds:{},stands:{42:[stage.stand]}});
 const ctx={profile,data:mex.pack,mappedAirports:[home],environmentAt,towerEnabled:true,departureEnabled:false,landingEnabled:false,xpStagingDeparture:stage};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 const mid=advanceLiveProgressiveDay(initial,scheduled+60*1000,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),target,ctx),final=advanceLiveProgressiveDay(initial,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview,z=g?.tower;
 Object.assign(departure,{stand:stage.stand.label,runway:stage.runwayEnd,stage:g?.stage,reason:g?.reason,towerWait:g?.towerWait,actual:row.actual,pose:g?.pose,actualOFF:Number.isFinite(row.actual.OFF),handoff:z?.stage});save();
 console.log("B77W native departure",JSON.stringify({stand:stage.stand.label,runway:stage.runwayEnd,stage:g?.stage,reason:g?.reason,towerWait:g?.towerWait,actual:row.actual,pose:g?.pose}));
 assert.equal(z?.stage,"Handoff");assert.ok(row.actual.OUT>=scheduled&&row.actual.OFF>row.actual.OUT);assert.ok(g.pose.airborne&&g.pose.aglFt>=1000);
 assert.equal(row.actual.ON,undefined);assert.equal(row.actual.IN,undefined);
 assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.equal(JSON.stringify(mex.pack),before);
 departure.replayVerified=true;save();
});


import {mappedLineUp} from "../src/xplanePoeGround.js";
import {towerPlan,towerTakeoffProfile} from "../src/progressiveTower.js";
import {liveGroundPath,liveRunwayLimit,runwayBarriers} from "../src/liveAircraftGround.js";
import {offset} from "../src/runwayPlanning.js";
test("Generic intersection departure requires sufficient remaining runway",()=>{
 const origin={id:1,lat:48.69,lng:9.22,elevationFt:1200,icao:"TEST"},p=m=>offset(origin,90,m/1852),opposite=p(3000);
 const source={runways:[{surface:"1",ends:[{ident:"09",coordinates:[origin.lng,origin.lat]},{ident:"27",coordinates:[opposite.lng,opposite.lat]}]}]};
 const runway={id:"xp-runway/0",kind:"runway",ref:"09/27",nodeIds:[1,2,3,4,5],geometry:[origin,p(500),p(900),p(2500),opposite].map(q=>({lat:q.lat,lon:q.lng}))};
 const nodes=Object.fromEntries(runway.geometry.map((q,i)=>[i+1,q]));
 const data={features:[runway],graph:{nodes,edges:[1,2,3,4].map(from=>({kind:"runway",from,to:from+1,oneway:"no"}))}};
 const ctx={profile:{homebase:origin},environmentAt:at=>({wall:at,runways:{1:xpDepartureRunways(source)},winds:{}})};
 const route={origin,destination:p(50000)},barriers=runwayBarriers(data,origin);
 const perf=towerTakeoffProfile(modelId),required=perf.rollM+model.lengthM/2+15;
 // The active B77W calibration changed after this fixture was authored.
 // Retain the former 900 m entry as a rejection, and add an earlier valid
 // intersection. Assert independent physical distance before Tower admission.
 for(const [node,entryM,allowed] of [[2,500,true],[3,900,false],[4,2500,false]]){
  assert.equal(3000-entryM-85>=required,allowed,"Fixture must bracket the current modeled roll plus footprint margin");
  const n=nodes[node],entry={lat:n.lat,lng:n.lon},south=offset(entry,180,200/1852);
  const points=mappedLineUp(data,{runwayId:runway.id},{runwayNodeId:node},[south,entry],source,"09");
  const path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,barriers,origin,"09");
  const plan=towerPlan(ctx,route,{modelId},{taxi:{runwayEnd:"09"},motion:{s:limit.distance,v:0,complete:true,kind:limit.kind}},path,barriers,0);
  assert.equal(!!plan,allowed,`B77W entry ${entryM} m; modeled required ${required.toFixed(1)} m`);
  if(plan)assert.ok(plan.perf.rollM+model.lengthM/2+15<=3000-entryM-85+1);
 }
});


test("XA-TST MMMX to MMMY native departure, cruise and approach handoff",()=>{
 const before=JSON.stringify([mex.pack,mty.pack]);
 const stage=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd:"05R",towerTrial:true});
 assert.equal(stage.status,"ready");
 const home=mex.airport,destination=mty.airport,start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=scheduled+180*minute;
 const route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration,options:{},testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1}},environmentAt=at=>({wall:at,runways:{42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source)},winds:{},stands:{42:[stage.stand],43:[]}});
 const ctx={profile,data:mex.pack,groundByAirport:{42:mex.pack,43:mty.pack},mappedAirports:[home,destination],environmentAt,towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:false,earlyStandEnabled:false,xpStagingDeparture:stage,xpStagingAirTrial:{originId:42,destinationId:43,destinationFetchedAt:mty.pack.fetchedAt,modelId,operational:false,productionReady:false}};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 const mid=advanceLiveProgressiveDay(initial,scheduled+45*minute,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),target,ctx),final=advanceLiveProgressiveDay(initial,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview;
 report.airFlight={actual:row.actual,stage:g?.stage,reason:g?.reason,tower:g?.tower?.stage,departure:g?.departure?.stage,center:g?.center?.stage,approach:g?.approach?.stage,approachReason:g?.approach?.reason,runway:g?.approach?.runway?.ident,landingHandoff:g?.landingHandoff,pose:g?.pose,fullFlightAccepted:false};save();
 console.log("B77W air flight",JSON.stringify(report.airFlight));
 assert.ok(row.actual.OUT>=scheduled&&row.actual.OFF>row.actual.OUT);
 assert.equal(g.departure?.stage,"Complete");assert.equal(g.center?.stage,"Complete");
 assert.equal(g.approach?.stage,"Complete");assert.equal(g.landingHandoff?.destinationId,43);
 assert.ok(g.pose.airborne);assert.equal(row.actual.ON,undefined);assert.equal(row.actual.IN,undefined);
 assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.equal(JSON.stringify([mex.pack,mty.pack]),before);
 report.airFlight.replayVerified=true;save();
});


import {landingOwners,landingPlan} from "../src/progressiveLanding.js";
import {liveRunwayIntrusion} from "../src/liveAircraftGround.js";
test("XA-TST MMMY native touchdown and complete runway clearance to Ground",()=>{
 const before=JSON.stringify([mex.pack,mty.pack]);
 const stage=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd:"05R",towerTrial:true});
 assert.equal(stage.status,"ready");
 const home=mex.airport,destination=mty.airport,start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=scheduled+180*minute;
 const route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration,options:{},testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 // MMMY source has zero displaced thresholds on both runways. Do not reuse
 // departure endpoints for landing at airports with displaced thresholds.
 assert.ok(mty.source.runways.every(r=>r.ends.every(e=>Number(e.displacedM??e.displacedThresholdM??0)===0)));
 const scenario={profile,assignments:{1:1}},environmentAt=at=>({wall:at,runways:{42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source)},winds:{},stands:{42:[stage.stand],43:[]},runwayConditions:{43:"Dry"}});
 const ctx={profile,data:mex.pack,groundByAirport:{42:mex.pack,43:mty.pack},mappedAirports:[home,destination],environmentAt,towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:false,earlyStandEnabled:false,xpStagingDeparture:stage,xpStagingAirTrial:{originId:42,destinationId:43,destinationFetchedAt:mty.pack.fetchedAt,modelId,landingAndExit:true,operational:false,productionReady:false}};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 const mid=advanceLiveProgressiveDay(initial,scheduled+45*minute,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),target,ctx),final=advanceLiveProgressiveDay(initial,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview,l=g?.landing;
 const barriers=runwayBarriers(mty.pack,destination),intrusion=g?.pose&&!g.pose.airborne?liveRunwayIntrusion(g.pose,modelId,destination,barriers):null;
 const owners=landingOwners(final,43,destination).filter(o=>o.id===1);
 report.landingTrial={actual:row.actual,lastMissedApproach:g?.lastMissedApproach,approachReason:g?.approach?.reason,approachGoAroundReason:g?.approach?.goAroundReason,goAroundCount:g?.approach?.goAroundCount,decisionEvidence:l?.decisionEvidence,clearance:l?.clearance,phase:final.tails[0].phase,stage:g?.stage,reason:g?.reason,landing:l?.stage,landingReason:l?.reason,exitReason:l?.exitReason,runway:l?.plan?.ident,touchdownAt:l?.touchdownAt,vacatedAt:l?.vacatedAt,releaseAt:l?.releaseAt,exit:l?.exit?{ref:l.exit.exitRef,releaseNodeId:l.exit.releaseNodeId,entrySpeedKt:l.exit.entrySpeedKt,highSpeed:l.exit.highSpeed,chain:l.exit.chain,crossingKeys:l.exit.crossingKeys,brakeMode:l.exit.brake.mode,peakDecel:l.exit.brake.peakDecel,normalCap:l.plan.braking.normal,crossingReleasedAt:l.exit.crossingReleasedAt}:null,pose:g?.pose,intrusion,owners:owners.map(o=>({key:o.key,stage:o.stage})),actualIN:false,fullFlightAccepted:false};save();
 console.log("B77W landing trial",JSON.stringify(report.landingTrial));
 // Capture the first actual missed-approach decision before a later retry
 // can replace its controller state. No altered separation or landing rules.
 if(!Number.isFinite(row.actual.ON)){
  let trace=advanceLiveProgressiveDay(initial,scheduled+65*minute,ctx);
  for(let at=scheduled+65*minute+5000;at<=scheduled+100*minute;at+=5000){
   trace=advanceLiveProgressiveDay(trace,at,ctx);
   const rr=Object.values(trace.records)[0],gg=rr?.groundPreview,ll=gg?.landing;
   if(ll?.stage==="Go-around"||gg?.lastMissedApproach||gg?.approach?.stage==="Go-around"){
    report.landingTrial.firstMissed={at,stage:gg.stage,pose:gg.pose,landingReason:ll?.reason,decisionEvidence:ll?.decisionEvidence,clearance:ll?.clearance,lastMissedApproach:gg.lastMissedApproach,approachReason:gg.approach?.goAroundReason,approachSequence:gg.approach?.sequence};save();
    console.log("B77W first missed",JSON.stringify(report.landingTrial.firstMissed));break;
   }
  }
 }
 assert.ok(row.actual.OUT>=scheduled&&row.actual.OFF>row.actual.OUT&&row.actual.ON>row.actual.OFF,"Missing actual touchdown");
 assert.equal(l?.plan?.ident,"29");assert.ok(Number.isFinite(l.vacatedAt)&&l.vacatedAt>row.actual.ON,"Runway not fully cleared");
 assert.equal(final.tails[0].phase,"Taxi-in");assert.equal(final.tails[0].airportId,43);
 assert.equal(l.stage,"Vacated");assert.deepEqual(intrusion,[]);assert.equal(owners.length,0);
 assert.ok(l.exit?.brake.mode==="Normal"||l.exit?.brake.mode==="Comfort"||l.exit?.brake.mode==="Taxi from stop","No traffic pressure: normal braking preferred");
 if(l.exit?.brake.version===1)assert.ok(l.exit.brake.peakDecel<=l.plan.braking.normal+1e-6);
 if(l.exit?.highSpeed)assert.ok(l.exit.entrySpeedKt<=30.01);
 for(const key of l.exit?.crossingKeys??[])assert.ok(l.exit.crossingReleasedAt?.[key]>row.actual.ON&&l.exit.crossingReleasedAt[key]<=l.vacatedAt,"Crossing must be released by actual clearance");
 assert.equal(row.actual.IN,undefined);assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.equal(JSON.stringify([mex.pack,mty.pack]),before);
 report.landingTrial.replayVerified=true;save();
});


import {bearing,distance} from "../src/runwayPlanning.js";
test("Physical runway protection extends beyond taxi graph without inventing connections",()=>{
 const before=JSON.stringify(mty.pack),origin=mty.airport,source=mty.source.runways.find(r=>r.ends.some(e=>e.ident==="29"));
 const point=e=>({lat:e.coordinates[1],lng:e.coordinates[0]}),threshold=point(source.ends.find(e=>e.ident==="29")),opposite=point(source.ends.find(e=>e.ident==="11"));
 const runway={ident:"29",threshold,opposite,heading:bearing(threshold,opposite),lengthFt:distance(threshold,opposite)*6076.12};
 const h={runway,destinationId:origin.id,fieldFt:origin.elevationFt};
 const withoutPhysical={...mty.pack,xpRunways:[]};
 assert.equal(landingPlan(h,modelId,origin,runwayBarriers(withoutPhysical,origin),"Dry"),null,"Reproduce prior threshold protection rejection");
 const barriers=runwayBarriers(mty.pack,origin),plan=landingPlan(h,modelId,origin,barriers,"Dry");
 assert.ok(plan,"Physical source runway should cover the entire landing plan");
 const invalid={...mty.pack,xpRunways:mty.pack.xpRunways.map(r=>({...r,ends:r.ends.map(e=>({...e,position:{...e.position,lat:e.position.lat+.02}}))}))};
 assert.equal(landingPlan(h,modelId,origin,runwayBarriers(invalid,origin),"Dry"),null,"Mismatched physical geometry must not be accepted");
 assert.equal(JSON.stringify(mty.pack),before);
 console.log("B77W physical runway preflight",JSON.stringify({runway:"29",lengthM:plan.lengthM,stoppingM:plan.stoppingM,oldProtectionRejected:true,physicalProtectionAccepted:true}));
});


import {canReserveLanding} from "../src/progressiveLanding.js";
test("Crossing runway ownership blocks landing until independently released",()=>{
 const shape={x:1000,y:1000,u:{x:1,y:0},v:{x:0,y:1},halfLength:50,halfWidth:40};
 const own={...shape,x:0,y:0};
 const plan={airportId:43,key:"11/29",ident:"29",shapes:[own],fullShapes:[own]};
 const crossing={airportId:43,key:"16/34",ident:"34",shapes:[shape]};
 const exit={shapes:[own],crossingKeys:["16/34"],crossingProtection:[{key:"16/34",shapes:[shape]}],startedAt:10};
 const l={stage:"Landing roll",plan,exit,lastAt:20,touchdownAt:10};
 const state={records:{one:{aircraftId:1,groundPreview:{landing:l}}}};
 let owners=landingOwners(state,43);
 assert.ok(owners.some(o=>o.key==="16/34"&&o.stage==="Runway crossing"));assert.equal(canReserveLanding(crossing,2,owners),false);
 l.exit.crossingReleasedAt={"16/34":21};owners=landingOwners(state,43);
 assert.equal(owners.some(o=>o.key==="16/34"),false);assert.equal(canReserveLanding(crossing,2,owners),true);
 assert.equal(canReserveLanding(plan,2,owners),false);
});


test("XA-TST actual native on-block MMMY 207-208 with individual 22 kt taxi setting",()=>{
 const before=JSON.stringify([mex.pack,mty.pack]);
 const stage=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd:"05R",towerTrial:true});
 assert.equal(stage.status,"ready");
 const arrival=stageXpArrivalStands(mty.pack,mty.source,mty.preview,modelId);
 const stand=arrival.stands.find(s=>s.id==="xp-stand/69"&&s.label==="207-208");
 assert.ok(stand,JSON.stringify(arrival.excluded));
 const home=mex.airport,destination=mty.airport,start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=scheduled+120*minute;
 const route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration,options:{},maxTaxiSpeedKt:22,testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1}},environmentAt=at=>({wall:at,runways:{42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source)},winds:{},stands:{42:[stage.stand],43:[stand]},runwayConditions:{43:"Dry"}});
 const ctx={profile,data:mex.pack,groundByAirport:{42:mex.pack,43:mty.pack},mappedAirports:[home,destination],environmentAt,towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingDeparture:stage,xpStagingArrival:arrival,xpStagingAirTrial:{originId:42,destinationId:43,destinationFetchedAt:mty.pack.fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false}};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 const mid=advanceLiveProgressiveDay(initial,scheduled+60*minute,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),target,ctx),final=advanceLiveProgressiveDay(mid,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview;
 report.onBlock={actual:row.actual,phase:final.tails[0].phase,stage:g?.stage,reason:g?.reason,arrivalStand:row.arrivalStand?.status,stand:row.arrivalStand?.stand?.label,standReason:row.arrivalStand?.reason,landing:g?.landing?.stage,exit:g?.landing?.exit?{ref:g.landing.exit.exitRef,releaseNodeId:g.landing.exit.releaseNodeId,chain:g.landing.exit.chain}:null,rollingJoin:g?.taxiIn?.exitPrefix===true,rollingReason:g?.rollingTaxiInReason,taxiSpeedKt:g?.taxiIn?.maxTaxiSpeedKt,pose:g?.pose,parked:final.parkedStands?.[1],productionReady:false};save();
 console.log("B77W on-block trial",JSON.stringify(report.onBlock));
 assert.ok(row.actual.OUT>=scheduled&&row.actual.OFF>row.actual.OUT&&row.actual.ON>row.actual.OFF&&row.actual.IN>row.actual.ON,"Actual OUT/OFF/ON/IN required");
 assert.equal(g.taxiIn.stand.id,stand.id);assert.equal(g.taxiIn.maxTaxiSpeedKt,22);
 assert.equal(g.pose.groundSpeedKt,0);assert.ok(distance(g.pose,stand.position)*1852<=.1);
 assert.equal(row.arrivalStand.status,"Occupied");assert.equal(final.parkedStands[1].id,stand.id);
 assert.deepEqual(liveRunwayIntrusion(g.pose,modelId,destination,runwayBarriers(mty.pack,destination)),[]);
 assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.equal(JSON.stringify([mex.pack,mty.pack]),before);
 report.onBlock.replayVerified=true;report.fullFlightAccepted=true;save();
});


test("XA-TST return departure preflight from exact MMMY 207-208",()=>{
 const arrival=stageXpArrivalStands(mty.pack,mty.source,mty.preview,modelId),stand=arrival.stands.find(s=>s.id==="xp-stand/69");
 assert.ok(stand);
 const departures=["29","11"].map(runwayEnd=>stageXpPoeDeparture(mty.pack,mty.source,mty.preview,{modelId,standId:stand.id,runwayEnd,towerTrial:true}));
 const ready=departures.find(s=>s.status==="ready");
 const mexArrival=stageXpArrivalStands(mex.pack,mex.source,mex.preview,modelId);
 report.returnPreflight={departures:departures.map(s=>({runway:s.runwayEnd,status:s.status,failures:s.failures,takeoff:s.takeoff})),destinationStands:mexArrival.stands.map(s=>({id:s.id,label:s.label,code:s.standCode})),destinationExcluded:mexArrival.excluded,ready:!!ready,actualReturn:false};save();
 console.log("B77W return preflight",JSON.stringify(report.returnPreflight));
 if(!ready||!mexArrival.stands.length){assert.fail("Return preflight blocked: no verified exact-stand departure or destination arrival");}
 assert.equal(ready.stand.id,stand.id);
 assert.ok(distance(ready.stand.position,stand.position)*1852<.1);
 const home=mex.airport,destination=mty.airport,start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=scheduled+390*minute;
 const out=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd:"05R",towerTrial:true});assert.equal(out.status,"ready");
 const route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const back={...route,id:2,origin:destination,destination:home,flightNumber:"102",departure:"09:00"};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration,options:{},maxTaxiSpeedKt:22,testFunded:true}],routes:[route,back],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1,2:1},mappedAirports:[home,destination]},environmentAt=at=>({wall:at,runways:{42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source)},winds:{},stands:{42:mexArrival.stands,43:[stand]},runwayConditions:{42:"Dry",43:"Dry"}});
 const ctx={profile,data:mex.pack,groundByAirport:{42:mex.pack,43:mty.pack},mappedAirports:[home,destination],environmentAt,towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingDepartures:{42:out,43:ready},xpStagingArrivals:{42:mexArrival,43:arrival},xpStagingAirTrials:{42:{originId:42,destinationId:43,destinationFetchedAt:mty.pack.fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false},43:{originId:43,destinationId:42,destinationFetchedAt:mex.pack.fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false}}};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:out.stand}],start,target);
 const first=advanceLiveProgressiveDay(initial,scheduled+180*minute,ctx);
 const final=advanceLiveProgressiveDay(first,target,ctx),replay=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(first)),target,ctx);
 const rows=Object.values(final.records).sort((a,b)=>a.scheduled-b.scheduled),[a,b]=rows;
 report.rotation={legs:rows.map(r=>({number:r.number,actual:r.actual,aircraftId:r.aircraftId,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason,stand:r.arrivalStand?.stand?.label,rollingJoin:r.groundPreview?.taxiIn?.exitPrefix===true,rollingReason:r.groundPreview?.rollingTaxiInReason,turnaround:r.turnaround?.onBlockAt})),productionReady:false};save();
 console.log("B77W rotation",JSON.stringify(report.rotation));
 assert.ok(a.actual.IN&&b?.actual.OUT>a.actual.IN&&b.actual.OFF>b.actual.OUT&&b.actual.ON>b.actual.OFF&&b.actual.IN>b.actual.ON,"Actual two-leg rotation required");
 assert.equal(a.aircraftId,b.aircraftId);assert.equal(b.turnaround.onBlockAt,a.actual.IN);assert.equal(final.tails[0].airportId,42);
 for(const row of rows){assert.equal(row.groundPreview?.taxiIn?.exitPrefix,true,"Expected continuous exit to taxi-in: "+row.number+" · "+row.groundPreview?.rollingTaxiInReason);assert.equal(row.groundPreview.taxiIn.maxTaxiSpeedKt,22);}
 assert.deepEqual(replay,final);
 assert.deepEqual(Object.values(replay.records).map(r=>r.actual),Object.values(final.records).map(r=>r.actual));
 report.returnPreflight.actualReturn=true;save();
});
