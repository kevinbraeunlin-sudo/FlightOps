import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {parseAirport,previewXpAirport,previewMMMX} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "../src/xplanePoeGround.js";
import {stageXpArrivalAccess} from "../src/xplanePoeArrival.js";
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
test("XA-TST native POE outbound MMMX 05R or explicit alternate, no fabricated OFF",()=>{
 const before=JSON.stringify(mex.pack),trials=xpBaselineDepartureTrials(mex.pack,mex.source,mex.preview,modelId);
 report.localDepartureTrials=trials.map(t=>({id:t.standId,stand:t.trial.name,towCode:t.trial.towSourceCode,taxiCodes:[...new Set(t.trial.taxiOut.sourceEdges.map(e=>e.code))]}));
 const attempted=[];
 let stage=null;
 // Report the requested 05R separately; alternate 23L is a different
 // scenario, not an assertion that the requested runway worked.
 for(const runwayEnd of ["05R","23L"]){
  const s=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd,towerTrial:true});
  attempted.push({runwayEnd,status:s.status,stand:s.stand?.label,failures:s.failures});
  if(s.status==="ready"){stage=s;break;}
 }
 report.departure={attempted,actualOFF:false};save();
 console.log("B77W departure admission",JSON.stringify(report.departure));
 assert.ok(stage,"No verified Code E native Tower departure; see failure report");
 const home=mex.airport,destination=mty.airport,start=Date.UTC(2026,11,7),minute=60000,scheduled=start+300*minute,target=start+390*minute;
 const route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:start-86400000};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration,options:{},testFunded:true}],routes:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:{1:1}},environmentAt=at=>({wall:at,runways:{42:xpDepartureRunways(mex.source)},winds:{},stands:{42:[stage.stand]}});
 const ctx={profile,data:mex.pack,mappedAirports:[home],environmentAt,towerEnabled:true,departureEnabled:false,landingEnabled:false,xpStagingDeparture:stage};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:stage.stand}],start,target);
 const mid=advanceLiveProgressiveDay(initial,scheduled+60*1000,ctx);
 const restored=advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),target,ctx),final=advanceLiveProgressiveDay(initial,target,ctx);
 const row=Object.values(final.records)[0],r=Object.values(restored.records)[0],g=row.groundPreview,z=g?.tower;
 Object.assign(report.departure,{stand:stage.stand.label,runway:stage.runwayEnd,stage:g?.stage,reason:g?.reason,towerWait:g?.towerWait,actual:row.actual,pose:g?.pose,actualOFF:Number.isFinite(row.actual.OFF),handoff:z?.stage});save();
 console.log("B77W native departure",JSON.stringify({stand:stage.stand.label,runway:stage.runwayEnd,stage:g?.stage,reason:g?.reason,towerWait:g?.towerWait,actual:row.actual,pose:g?.pose}));
 assert.equal(z?.stage,"Handoff");assert.ok(row.actual.OUT>=scheduled&&row.actual.OFF>row.actual.OUT);assert.ok(g.pose.airborne&&g.pose.aglFt>=1000);
 assert.equal(row.actual.ON,undefined);assert.equal(row.actual.IN,undefined);
 assert.deepEqual(r.actual,row.actual);assert.deepEqual(r.groundPreview.pose,g.pose);assert.equal(JSON.stringify(mex.pack),before);
 report.departure.replayVerified=true;save();
});
