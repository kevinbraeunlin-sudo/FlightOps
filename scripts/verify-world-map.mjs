// Shared world sample on published geometry, not a browser or full-day acceptance test.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createWorldLabDay,createWorldLabEnvironment,DAY_START,MIN,labWind} from "../src/airportLabScenario.js";
import {initPoeAirportLab,advancePoeAirportLab} from "../src/poeAirportLab.js";
import {queueGhostWave,processGhostQueue} from "../src/poeGhostTraffic.js";
import {liveLabReport,liveLabMarkers} from "../src/progressiveLiveLab.js";
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const airports=["EDDM","EDDS"].map(code=>unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes(code))));
const packages=Object.fromEntries(airports.map((a,i)=>[a.id,{ground:normalizeStaticPack(JSON.parse(readFileSync(process.argv[i+2],"utf8")),a,DAY_START),runways:details.runways[a.id]}]));
const scenario=createWorldLabDay(airports,packages,3),env=createWorldLabEnvironment(scenario,packages);
assert.equal(scenario.profile.fleet.length,36);assert.ok(scenario.profile.routes.every(r=>airports.some(a=>a.id===r.origin.id)&&airports.some(a=>a.id===r.destination.id)));
env.runwayConditions=Object.fromEntries(airports.map(a=>[a.id,"Dry"]));
let s=initPoeAirportLab(scenario,env);
assert.equal(s.tails.length,36);
for(const a of airports)s=queueGhostWave(s,{direction:"arrival",carrier:a.icao==="EDDM"?"DLH":"EWG",modelId:"a320neo",count:1,intervalSeconds:120,airportId:a.id});
processGhostQueue(s,scenario,{...env,wall:s.cursor,winds:Object.fromEntries(airports.map(a=>[a.id,labWind(s.cursor,false,a.icao)]))});
const spawned=s.ghostLog.filter(e=>e.type==="spawn");assert.equal(spawned.length,2,JSON.stringify(s.ghostQueue));assert.equal(new Set(spawned.map(e=>e.airportId)).size,2);
const mid=advancePoeAirportLab(s,scenario,env,DAY_START+4*MIN,false),end=advancePoeAirportLab(mid,scenario,env,DAY_START+8*MIN,false),replay=advancePoeAirportLab(JSON.parse(JSON.stringify(mid)),scenario,env,DAY_START+8*MIN,false);
assert.deepEqual(end,replay);
const report=liveLabReport(end,scenario),markers=liveLabMarkers(end,scenario);
assert.equal(end.cursor,DAY_START+8*MIN);assert.equal(report.airports.length,2);assert.equal(report.runwayIntrusions,0);
assert.ok(markers.every(m=>[m.lat,m.lng,m.heading].every(Number.isFinite)));
for(const r of Object.values(end.records).filter(r=>r.ghost?.direction==="arrival")){
 assert.equal(r.actual.OUT,undefined);assert.equal(r.actual.OFF,undefined);if(r.actual.IN!=null)assert.ok(r.actual.ON<=r.actual.IN);
}
console.log("Shared world mapped smoke",JSON.stringify({airports:report.airports,ghosts:Object.values(end.records).filter(r=>r.ghost).map(r=>({airport:r.destinationId,actual:r.actual,stage:r.groundPreview?.stage})),report}));

import {activateDueAirports,activationDemands} from "../src/airportActivation.js";
// Same published packs, but initially only Munich is active. The second
// airport becomes active through actual scheduled-route demand, not camera.
const lazy=createWorldLabDay(airports,packages,1),lazyEnv=createWorldLabEnvironment(lazy,packages);
const [munich,stuttgart]=airports;lazy.dynamicActivation=true;lazy.mappedAirports=[munich];
delete lazyEnv.ground[stuttgart.id];delete lazyEnv.stands[stuttgart.id];
let world=initPoeAirportLab(lazy,lazyEnv);
const startClock=world.cursor,initialTailIds=world.tails.map(t=>t.id);
assert.equal(activationDemands(world,lazy).length,0);
let fetches=0;
const loader=async a=>{fetches++;assert.equal(a.id,stuttgart.id);return packages[a.id];};
assert.equal(await activateDueAirports(world,lazy,lazyEnv,loader),false);
assert.equal(fetches,0);
for(let i=1;i<=3;i++)world=advancePoeAirportLab(world,lazy,lazyEnv,startClock+i*60*MIN,false);
assert.ok(activationDemands(world,lazy).some(d=>d.airport.id===stuttgart.id));
const priorActual=Object.fromEntries(Object.entries(world.records).map(([k,r])=>[k,r.actual]));
const checkpoint=world.cursor;
assert.equal(await activateDueAirports(world,lazy,lazyEnv,loader),true,JSON.stringify(world.airportActivation));
assert.equal(world.cursor,checkpoint);assert.equal(fetches,1);assert.deepEqual(world.tails.map(t=>t.id),initialTailIds);
assert.deepEqual(Object.fromEntries(Object.entries(world.records).map(([k,r])=>[k,r.actual])),priorActual);
assert.equal(lazy.mappedAirports.length,2);
assert.ok(world.tails.filter(t=>t.airportId===stuttgart.id).some(t=>world.parkedStands[t.id]?.position));
assert.equal(await activateDueAirports(world,lazy,lazyEnv,loader),false);
assert.equal(fetches,1);
const next=advancePoeAirportLab(world,lazy,lazyEnv,checkpoint+MIN,false);
assert.equal(next.cursor,checkpoint+MIN);
console.log("Demand-driven real airport activation",JSON.stringify({before:munich.icao,activated:stuttgart.icao,at:checkpoint,fetches,airportActivation:next.airportActivation,airports:liveLabReport(next,lazy).airports}));

// Real geometry, isolated scheduled two-leg tail. This diagnostic intentionally
// does not fabricate movement when the current controller cannot finish.
// A complete round trip is a separately reported acceptance outcome.
import {prepareProgressiveGround} from "../src/progressiveGround.js";
import {liveGroundPath,liveRunwayLimit,runwayBarriers} from "../src/liveAircraftGround.js";
import {initialStandOccupancy} from "../src/gatePlanning.js";
import {initAirlinePilot,advanceAirlinePilot,airlinePilotView} from "../src/airlinePilot.js";
import {startSavedAirlineTrial,restoreSavedAirlineTrial,advanceSavedAirlineTrial} from "../src/savedAirlineTrial.js";
const rotation=createWorldLabDay(airports,packages,1),rotationEnv=createWorldLabEnvironment(rotation,packages);
const tail=rotation.profile.fleet.find(t=>t.location.id===munich.id&&t.modelId==="a320neo");
const legs=rotation.profile.routes.filter(r=>rotation.assignments[r.id]===tail.id).slice(0,2).map((r,i)=>({...r,departure:i?"03:40":"01:10",blockMinutes:75}));
assert.equal(legs.length,2);
rotation.profile={...rotation.profile,fleet:[tail],routes:legs};rotation.assignments=Object.fromEntries(legs.map(r=>[r.id,tail.id]));
const preflight={profile:rotation.profile,data:packages[munich.id].ground,environmentAt:at=>({...rotationEnv,wall:at,winds:{[munich.id]:labWind(at,false,munich.icao)}})};
const barrier=runwayBarriers(preflight.data,munich);
let chosen=null;
for(const stand of rotationEnv.stands[munich.id]){
 const entry=initialStandOccupancy(rotation.profile,DAY_START,{[munich.id]:[stand]})[0];
 if(!entry)continue;
 const g=prepareProgressiveGround(preflight,legs[0],tail.modelId,entry.stand,DAY_START+70*MIN);
 if(g.stage==="Blocked")continue;
 try{
  const path=liveGroundPath(g.stage==="Pushback"?g.reverse:g.taxi.points,tail.modelId,g.stage==="Pushback"?g.speedKt:g.taxi.speedKt,g.stage==="Pushback");
  const limit=liveRunwayLimit(path,barrier,munich,g.stage==="Pushback"?null:g.taxi.runwayEnd);
  if(limit.distance<.1||g.stage==="Pushback"&&limit.kind!=="pushback complete")continue;
  chosen=stand;break;
 }catch{}
}
assert.ok(chosen,"No verified first-leg stand for isolated real geometry test");
rotationEnv.stands[munich.id]=[chosen];
// Run the ordinary airline-profile integration boundary rather than a fixed
// fictional tail assignment. Do not write to the legacy production save.
const stopAt=DAY_START+6*60*MIN,profileBefore=JSON.stringify(rotation.profile);
let pilot=initAirlinePilot(rotation.profile,rotationEnv,DAY_START,stopAt),round=pilot.lifecycle;
assert.equal(round.tails.length,1);assert.equal(Object.keys(round.records).length,2);
assert.equal(pilot.scenario.assignments,undefined);
assert.equal(round.tails[0].id,tail.id);
assert.equal(JSON.stringify(rotation.profile),profileBefore);
rotationEnv.stands[munich.id]=env.stands[munich.id];
while(round.cursor<stopAt){
 const next=Math.min(stopAt,round.cursor+60*MIN);
 rotationEnv.winds=Object.fromEntries(airports.map(a=>[a.id,labWind(round.cursor,false,a.icao)]));
 pilot=advanceAirlinePilot(pilot,rotationEnv,next);round=pilot.lifecycle;
 if(Object.values(round.records).every(r=>r.actual.IN!=null))break;
}
assert.equal(JSON.stringify(rotation.profile),profileBefore);
assert.deepEqual(airlinePilotView(pilot).flights.map(f=>f.aircraftId),[tail.id,tail.id]);
console.log("Production-shaped POE pilot",JSON.stringify({at:round.cursor,flights:airlinePilotView(pilot).flights}));
// Check a persisted isolated trial at an intermediate real-geometry checkpoint.
// The profile here is the compact fixture; full save validation is tested separately.
const trialEnv={...rotationEnv,winds:Object.fromEntries(airports.map(a=>[a.id,labWind(DAY_START,false,a.icao)])),stands:{...rotationEnv.stands,[munich.id]:[chosen]}};
const initialTrial=startSavedAirlineTrial(rotation.profile,trialEnv,DAY_START);
const firstHour=advanceSavedAirlineTrial(initialTrial,trialEnv,DAY_START+60*MIN);
const firstTrial=advanceSavedAirlineTrial(firstHour,trialEnv,DAY_START+90*MIN);
assert.ok(Object.values(firstTrial.lifecycle.records).some(r=>r.actual.OUT!=null),"Checkpoint must include a real flight already underway");
const restoredTrial=restoreSavedAirlineTrial(JSON.parse(JSON.stringify(firstTrial)),p=>p);
const checkpointTarget=DAY_START+100*MIN;
assert.deepEqual(advanceSavedAirlineTrial(restoredTrial,trialEnv,checkpointTarget),advanceSavedAirlineTrial(firstTrial,trialEnv,checkpointTarget));
assert.throws(()=>advanceSavedAirlineTrial(restoredTrial,{...trialEnv,ground:{}},checkpointTarget),/Missing mapped infrastructure/);
const invalid=JSON.parse(JSON.stringify(firstTrial));invalid.lifecycle.tails[0].modelId="747-8";
assert.throws(()=>restoreSavedAirlineTrial(invalid,p=>p),/Invalid saved airline trial/);
console.log("Saved airline trial real-pack checkpoint replay passed");

const ordered=Object.values(round.records).sort((a,b)=>a.scheduled-b.scheduled),[outbound,returnLeg]=ordered;
for(const r of ordered){let last=-Infinity,missing=false;for(const k of ["OUT","OFF","ON","IN"]){const v=r.actual[k];if(v==null){missing=true;continue;}assert.ok(!missing&&v>=last&&v<=round.cursor);last=v;}}
assert.equal(round.tails[0].id,tail.id);
assert.ok(outbound.actual.OUT!=null,"First scheduled flight did not leave its verified stand");
if(returnLeg.actual.OUT!=null){assert.ok(outbound.actual.IN!=null);assert.ok(returnLeg.actual.OUT>=returnLeg.readyAt);assert.ok(returnLeg.turnaround.onBlockAt===outbound.actual.IN);assert.equal(returnLeg.turnaround.previousFlightKey,outbound.routeId+":"+outbound.scheduled);assert.equal(outbound.arrivalStand.status,"Released");assert.equal(returnLeg.departureStand.id,outbound.arrivalStand.stand.id);}
const completed=returnLeg.actual.IN!=null;
console.log("Real mapped scheduled rotation",JSON.stringify({completed,tail:tail.id,initialStand:chosen.label,phase:round.tails[0].phase,legs:ordered.map(r=>({number:r.number,actual:r.actual,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason??r.groundPreview?.landing?.reason??r.groundPreview?.approach?.reason??r.reason,turnaround:r.turnaround,arrivalStand:r.arrivalStand?.stand?.label,departureStand:r.departureStand})),report:liveLabReport(round,rotation)}));
if(!completed)console.warn("Real mapped round-trip acceptance remains open; see actual milestones and current controller state.");

// A new dated duty crosses UTC midnight while physically airborne. Preserve
// the same record and pose on restore, then exercise the next-day horizon.
const midnight=DAY_START+24*60*MIN,startNight=midnight-120*MIN;
const nightProfile={...rotation.profile,routes:legs.map((r,i)=>({...r,departure:i?"02:30":"23:50",days:i?[1,2]:[0,1]}))};
const nightEnv={...trialEnv,winds:Object.fromEntries(airports.map(a=>[a.id,labWind(startNight,false,a.icao)]))};
let night=startSavedAirlineTrial(nightProfile,nightEnv,startNight);
nightEnv.stands={...rotationEnv.stands};
while(night.lifecycle.cursor<midnight)night=advanceSavedAirlineTrial(night,nightEnv,midnight);
const nightKey=legs[0].id+":"+(midnight-10*MIN),atMidnight=night.lifecycle.records[nightKey];
assert.ok(atMidnight.actual.OFF!=null&&atMidnight.actual.IN==null,"Expected actual airborne leg across UTC midnight");
assert.equal(night.lifecycle.tails[0].phase,"Airborne");
const midnightBackup=restoreSavedAirlineTrial(JSON.parse(JSON.stringify(night)),p=>p);
const resumed=advanceSavedAirlineTrial(midnightBackup,nightEnv,midnight+60*MIN);
assert.deepEqual(resumed,advanceSavedAirlineTrial(night,nightEnv,midnight+60*MIN));
night=resumed;
const extension=startNight+12*60*MIN;
while(night.lifecycle.cursor<extension)night=advanceSavedAirlineTrial(night,nightEnv,extension);
assert.equal(night.scenario.to,startNight+2*86400000);
assert.equal(Object.keys(night.lifecycle.records).length,4);
assert.ok(night.lifecycle.records[nightKey].actual.IN>=midnight);
assert.equal(night.lifecycle.records[nightKey].actual.OFF,atMidnight.actual.OFF);
assert.equal(night.lifecycle.tails[0].id,tail.id);
const nextDayReturn=night.lifecycle.records[legs[1].id+":"+(midnight+150*MIN)];
assert.ok(nextDayReturn.actual.IN!=null,"Expected next-day return to finish on mapped geometry");
assert.equal(nextDayReturn.departureStand.id,night.lifecycle.records[nightKey].arrivalStand.stand.id);
console.log("Rolling trial midnight and next-day actual rotation passed",JSON.stringify({at:night.lifecycle.cursor,plannedUntil:night.scenario.to,first:night.lifecycle.records[nightKey].actual,return:nextDayReturn.actual,records:Object.keys(night.lifecycle.records).length}));

// Full application state transition, not just a trial wrapper. A new
// airline explicitly selects POE, purchases a plane at a verified stand,
// saves a real timetable, and advances through the ordinary sync action.
import {createState,transition} from "../src/clockCore.js";
import {makeExport,readExport,validateState} from "../src/storage.js";
import {runSimulationJob} from "../src/simulationJobs.js";
import {poeOperationsView} from "../src/poeOperations.js";
let actual=createState(DAY_START);
for(const action of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])actual=transition(actual,action,DAY_START);
actual=transition(actual,{type:"configureGame",settings:actual.airlineDraft.settings,reputation:actual.airlineDraft.reputation},DAY_START);
actual=transition(actual,{type:"selectDraftHomebase",homebase:{...munich,zone:"Europe/Berlin"}},DAY_START);
actual=transition(actual,{type:"foundAirline"},DAY_START);
actual=transition(actual,{type:"selectPoeEngine",enabled:true,confirmed:true},DAY_START);
const actualEnv={...trialEnv,stands:rotationEnv.stands};
actual=transition(actual,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-TEST",liveryId:null,deliveryStandIds:[chosen.id]},DAY_START,actualEnv);
const normalRoute=r=>({...r,id:undefined,origin:{...r.origin,zone:"Europe/Berlin"},destination:{...r.destination,zone:"Europe/Berlin"}});
actual=transition(actual,{type:"saveSchedule",route:normalRoute(legs[0]),returnRoute:normalRoute(legs[1])},DAY_START,actualEnv);
assert.equal(actual.airlineProfile.dispatch.flights.length,0);
const own=actual.airlineProfile.fleet[0],initial=actual.airlineProfile.dispatch.gateState.occupied[0].stand;
assert.equal(initial.id,chosen.id);
actual=validateState(transition(actual,{type:"startPoeOperations",confirmed:true},DAY_START,actualEnv));
assert.equal(actual.airlineProfile.dispatch,undefined);
assert.equal(actual.poeOperations.lifecycle.initialStands[own.id].id,initial.id);
assert.equal(poeOperationsView(actual.poeOperations,DAY_START).markers[0].registration,own.registration);
let liveEditState=null;
for(let minute=60;minute<=360;minute+=60){
 actual=validateState(runSimulationJob({type:"action",state:actual,action:{type:"syncDispatcher"},wall:DAY_START+minute*MIN},actualEnv));
 assert.equal(actual.airlineProfile.dispatch,undefined);
 if(minute===60)liveEditState=validateState(runSimulationJob({type:"action",state:actual,action:{type:"syncDispatcher"},wall:DAY_START+80*MIN},actualEnv));
 if(minute===120)actual=readExport(JSON.parse(JSON.stringify(makeExport(actual,DAY_START+minute*MIN))),DAY_START+minute*MIN,actual.revision);
}
const actualView=poeOperationsView(actual.poeOperations,DAY_START+360*MIN);
assert.equal(actualView.flights.length,2);
assert.ok(actualView.flights.every(f=>f.actual.IN!=null&&f.aircraftId===own.id),"Authoritative POE must complete both mapped legs");
assert.equal(actualView.tails[0].airport.id,munich.id);
assert.equal(actualView.gateState.occupied[0].aircraftId,own.id);
assert.equal(actualView.markers[0].registration,own.registration);
console.log("Authoritative POE normal save and worker sync passed",JSON.stringify({completed:actualView.flights.length,tail:own.registration,at:actualView.at,flights:actualView.flights.map(f=>({number:f.number,actual:f.actual}))}));

// Live expansion while the first aircraft is physically airborne. The same
// dated record, pose and active task ownership must survive both edits.
const editAt=DAY_START+80*MIN,editBefore=liveEditState,oldTail=editBefore.poeOperations.lifecycle.tails[0],oldKey=oldTail.flightKey,oldFlight=editBefore.poeOperations.lifecycle.records[oldKey];
assert.ok(oldFlight.actual.OFF!=null&&oldFlight.actual.IN==null);
let purchased=null,lastError=null;
for(const stand of actualEnv.stands[munich.id].filter(s=>s.id!==chosen.id).slice(0,100)){
 try{purchased=validateState(transition(editBefore,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-TESA",liveryId:null,deliveryStandIds:[stand.id]},editAt,actualEnv));break;}catch(e){lastError=e;}
}
assert.ok(purchased,"Live purchase failed: "+lastError);
assert.equal(purchased.airlineProfile.dispatch,undefined);
assert.equal(purchased.airlineProfile.fleet.length,2);
assert.deepEqual(purchased.poeOperations.lifecycle.records[oldKey],oldFlight);
assert.deepEqual(purchased.poeOperations.lifecycle.tails[0].tasks,oldTail.tasks);
const newTail=purchased.airlineProfile.fleet.at(-1);
const newLeg={...normalRoute(legs[0]),departure:"02:40",flightNumber:"2999"};
let expanded=validateState(transition(purchased,{type:"saveSchedule",route:newLeg},editAt,actualEnv));
assert.deepEqual(expanded.poeOperations.lifecycle.records[oldKey],oldFlight);
assert.equal(expanded.poeOperations.lifecycle.tails[0].airportId,null);
const added=Object.values(expanded.poeOperations.lifecycle.records).find(r=>r.number==="2999");
assert.equal(added.aircraftId,newTail.id);
assert.equal(added.actual.OUT,undefined);
expanded=readExport(JSON.parse(JSON.stringify(makeExport(expanded,editAt))),editAt,expanded.revision);
assert.deepEqual(expanded.poeOperations.lifecycle.records[oldKey],oldFlight);
assert.equal(poeOperationsView(expanded.poeOperations,editAt).markers.find(m=>m.id===newTail.id).registration,newTail.registration);
console.log("Live POE expansion preserves airborne tail and assigns new aircraft",JSON.stringify({old:oldFlight.actual,newFlight:added.number,newTail:newTail.registration,aircraft:expanded.airlineProfile.fleet.length}));

import {aircraftSeatCapacity,routeDailyDemand} from "../src/passengerDemand.js";
assert.equal(actual.poeOperations.demandVersion,1);
for(const f of actualView.flights){
 assert.deepEqual(f.demand.seatsByClass,aircraftSeatCapacity(own));
 assert.equal(f.demand.potentialServed+f.demand.potentialUnserved,f.demand.scenarioRequests);
}
const expandedView=poeOperationsView(expanded.poeOperations,editAt),sameDirection=expandedView.flights.filter(f=>f.originId===oldFlight.originId&&f.destinationId===oldFlight.destinationId);
assert.equal(sameDirection.reduce((n,f)=>n+f.demand.scenarioRequests,0),routeDailyDemand(expanded.airlineProfile,munich,stuttgart,editAt).scenario);
assert.deepEqual(expanded.poeOperations.lifecycle.records[oldKey].demand,oldFlight.demand);
assert.deepEqual(expandedView.flights.find(f=>f.number==="2999").demand.seatsByClass,aircraftSeatCapacity(newTail));
const corruptDemand=JSON.parse(JSON.stringify(expanded));corruptDemand.poeOperations.lifecycle.records[oldKey].demand.seats++;
assert.throws(()=>validateState(corruptDemand),/Invalid flight demand snapshot/);
console.log("Authoritative POE directional demand and capacity save integration passed");

import {bookingTotals} from "../src/passengerBookings.js";
assert.equal(actual.poeOperations.bookingVersion,1);
for(const f of actualView.flights){
 const b=bookingTotals(f.booking);
 assert.equal(f.booking.status,"completed");
 assert.ok(b.booked>0&&b.booked<=f.demand.seats);
 assert.equal(b.boarded,b.booked);assert.equal(b.transported,b.boarded);
 assert.equal(b.booked+b.denied,b.requested);
}
const airborneBooking=bookingTotals(oldFlight.booking);
assert.equal(oldFlight.booking.status,"departed");
assert.equal(airborneBooking.boarded,airborneBooking.booked);
assert.equal(airborneBooking.transported,null);
assert.deepEqual(expanded.poeOperations.lifecycle.records[oldKey].booking,oldFlight.booking);
const futureBooking=expandedView.flights.find(f=>f.number==="2999").booking;
assert.equal(futureBooking.boarded,null);assert.equal(futureBooking.transported,null);
const corruptBooking=JSON.parse(JSON.stringify(expanded));corruptBooking.poeOperations.lifecycle.records[oldKey].booking.boarded.economy++;
assert.throws(()=>validateState(corruptBooking),/Invalid passenger booking snapshot/);
console.log("Authoritative POE bookings and actual OUT/IN manifests verified",JSON.stringify(actualView.flights.map(f=>({number:f.number,...bookingTotals(f.booking)}))));

import {operatingNet} from "../src/flightEconomy.js";
assert.equal(actual.poeOperations.economyVersion,1);
for(const f of actualView.flights){
 assert.ok(f.settlement&&f.settlement.at===f.actual.IN);
 assert.equal(f.settlement.revenue,Object.entries(f.booking.transported).reduce((n,[k,v])=>n+v*f.fares[k],0));
 assert.equal(f.settlement.net,f.settlement.revenue-Object.values(f.settlement.costs).reduce((n,v)=>n+v,0));
}
assert.equal(actual.airlineProfile.operatingNetUsd,operatingNet(actual.poeOperations));
assert.equal(oldFlight.settlement,undefined);
assert.deepEqual(expanded.poeOperations.lifecycle.records[oldKey].fares,oldFlight.fares);
const savedEconomy=readExport(JSON.parse(JSON.stringify(makeExport(actual,DAY_START+360*MIN))),DAY_START+360*MIN,actual.revision);
assert.equal(savedEconomy.airlineProfile.operatingNetUsd,actual.airlineProfile.operatingNetUsd);
const corruptLedger=JSON.parse(JSON.stringify(savedEconomy));Object.values(corruptLedger.poeOperations.lifecycle.records)[0].settlement.net++;
assert.throws(()=>validateState(corruptLedger),/Invalid flight settlement/);
console.log("Authoritative POE actual arrival economy and ledger verified",JSON.stringify(actualView.flights.map(f=>({number:f.number,...f.settlement}))));

// Normal finite-cash playthrough. Force a cheap outbound and standard-priced
// return to verify both profit signs without relying on a particular demand seed.
import {routeProfitability} from "../src/routeProfitability.js";
let economic=createState(DAY_START);
for(const action of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"easy"}])economic=transition(economic,action,DAY_START);
economic=transition(economic,{type:"configureGame",settings:economic.airlineDraft.settings,reputation:economic.airlineDraft.reputation},DAY_START);
economic=transition(economic,{type:"selectDraftHomebase",homebase:{...munich,zone:"Europe/Berlin"}},DAY_START);
economic=transition(economic,{type:"foundAirline"},DAY_START);
economic=transition(economic,{type:"selectPoeEngine",enabled:true,confirmed:true},DAY_START);
const initialCash=economic.airlineProfile.balance;
economic=transition(economic,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-ECOA",liveryId:null,deliveryStandIds:[chosen.id]},DAY_START,actualEnv);
const firstCost=economic.airlineProfile.fleet[0].pricePaid;
assert.equal(economic.airlineProfile.balance,initialCash-firstCost);
const flatFare=n=>({economy:n,premium:n,business:n,first:n});
economic=transition(economic,{type:"saveSchedule",route:{...normalRoute(legs[0]),fares:flatFare(1)},returnRoute:{...normalRoute(legs[1])}},DAY_START,actualEnv);
economic=validateState(transition(economic,{type:"startPoeOperations",confirmed:true},DAY_START,actualEnv));
for(let minute=60;minute<=360;minute+=60){
 economic=validateState(runSimulationJob({type:"action",state:economic,action:{type:"syncDispatcher"},wall:DAY_START+minute*MIN},actualEnv));
 if(minute===120)economic=readExport(JSON.parse(JSON.stringify(makeExport(economic,DAY_START+minute*MIN))),DAY_START+minute*MIN,economic.revision);
}
const endEconomic=DAY_START+360*MIN,economicRows=Object.values(economic.poeOperations.lifecycle.records);
assert.equal(economicRows.length,2);
assert.ok(economicRows.every(r=>r.actual.IN!=null&&r.settlement));
assert.ok(economicRows[0].settlement.net<0);
assert.ok(economicRows[1].settlement.net>0);
assert.ok(economicRows.every(r=>r.pricing?.version===1));
const eNet=operatingNet(economic.poeOperations),cash=economic.airlineProfile.balance;
assert.equal(cash,initialCash-firstCost+eNet);
assert.equal(routeProfitability(economicRows).reduce((n,r)=>n+r.net,0),eNet);
economic=validateState(runSimulationJob({type:"action",state:economic,action:{type:"syncDispatcher"},wall:endEconomic},actualEnv));
assert.equal(economic.airlineProfile.balance,cash);
const economicBackup=readExport(JSON.parse(JSON.stringify(makeExport(economic,endEconomic))),endEconomic,economic.revision);
assert.equal(economicBackup.airlineProfile.balance,cash);
assert.throws(()=>transition(economicBackup,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-ECOB",liveryId:null,deliveryStandIds:[chosen.id]},endEconomic,actualEnv),/Insufficient funds/);
let reinvested=null,reinvestmentError=null;
for(const stand of actualEnv.stands[munich.id].filter(s=>s.id!==chosen.id).slice(0,100)){
 try{reinvested=validateState(transition(economicBackup,{type:"purchaseAircraft",modelId:"a318-100",registration:"D-ECOC",liveryId:null,deliveryStandIds:[stand.id]},endEconomic,actualEnv));break;}catch(e){reinvestmentError=e;}
}
assert.ok(reinvested,"Finite cash reinvestment failed: "+reinvestmentError);
assert.equal(reinvested.airlineProfile.balance,cash-reinvested.airlineProfile.fleet.at(-1).pricePaid);
assert.equal(reinvested.airlineProfile.operatingNetUsd,eNet);
assert.deepEqual(routeProfitability(Object.values(reinvested.poeOperations.lifecycle.records)),routeProfitability(economicRows));
console.log("Finite cash playable economy loop passed",JSON.stringify({initialCash,firstCost,net:eNet,cash,reinvestment:reinvested.airlineProfile.fleet.at(-1).pricePaid,remaining:reinvested.airlineProfile.balance,results:routeProfitability(economicRows)}));

// Pricing is in the authoritative booking path, not only a UI calculator.
import {flightBooking as pricedBooking,bookingTotals as priceTotals} from "../src/passengerBookings.js";
const priced=economicRows[1],referenceFare=priced.pricing.reference;
const lowFare=Object.fromEntries(Object.entries(referenceFare).map(([k,v])=>[k,Math.max(1,Math.round(v*.65))]));
const highFare=Object.fromEntries(Object.entries(referenceFare).map(([k,v])=>[k,Math.round(v*2)]));
const forecastAt=priced.scheduled-30*MIN;
const quote=fares=>priceTotals(pricedBooking({...priced,actual:{},fares},forecastAt,DAY_START));
assert.ok(quote(lowFare).requested>quote(highFare).requested);
assert.ok(quote(lowFare).booked>=quote(highFare).booked);
assert.ok(economicRows.every(r=>r.pricing?.version===1&&r.settlement));
assert.deepEqual(Object.values(economicBackup.poeOperations.lifecycle.records).map(r=>r.pricing),economicRows.map(r=>r.pricing));
console.log("Authoritative fare-sensitive requests and priced ledger verified",JSON.stringify({discount:quote(lowFare),premium:quote(highFare),settlements:economicRows.map(r=>({number:r.number,net:r.settlement.net}))}));
