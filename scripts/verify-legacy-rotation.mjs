// Full production-shaped legacy rotation, isolated from the owner's save.
// Fail honestly on missing mapped phases, cancellations or broken replay.
import assert from "node:assert/strict";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createWorldLabDay,createWorldLabEnvironment,DAY_START,MIN,labWind} from "../src/airportLabScenario.js";
import {createState,transition} from "../src/clockCore.js";
import {validateState,makeExport,readExport} from "../src/storage.js";
import {runSimulationJob} from "../src/simulationJobs.js";
import {dispatchView,flightStatus} from "../src/dispatcher.js";
const [mucPack,strPack,out,modelId="a320neo"]=process.argv.slice(2);
mkdirSync(out,{recursive:true});
const report={schema:1,modelId,engine:"legacy",version:JSON.parse(readFileSync("package.json","utf8")).version,scope:"Two days of real EDDM/EDDS geometry, fictional routes, ordinary game actions and serialized saves; no private data",passed:false,checks:[],snapshots:[],error:null};
let state=null,env=null;
const write=()=>writeFileSync(join(out,"rotation.json"),JSON.stringify(report,null,2));
const check=(name,fn)=>{try{fn();report.checks.push({name,passed:true});}catch(e){report.checks.push({name,passed:false,reason:String(e)});}write();};
const fail=e=>{report.error=String(e?.stack||e);console.error(report.error);process.exitCode=1;};
try{
 const catalog=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
 const airports=["EDDM","EDDS"].map(code=>({...unpackAirport(catalog.airports.find(r=>[r[1],r[2],r[4]].includes(code))),zone:"Europe/Berlin"}));
 const packages=Object.fromEntries(airports.map((a,i)=>[a.id,{ground:normalizeStaticPack(JSON.parse(readFileSync([mucPack,strPack][i],"utf8")),a,DAY_START),runways:details.runways[a.id]}]));
 const scenario=createWorldLabDay(airports,packages,1);
 env={...createWorldLabEnvironment(scenario,packages),speedBasedDefault:true,requireMappedArrival:true,persistAssignments:true,followingTraffic:true,taxiDynamicsVersion:1,dynamicTaxiRouting:true,runwayOccupancy:true,runwayHolding:true,junctionReservations:true,corridorReservations:true,rotationStandFeasibility:true,stableRunwayFlow:true};
 const [home,remote]=airports;
 const setWeather=at=>{env.wall=at;env.winds=Object.fromEntries(airports.map(a=>[a.id,labWind(at,true,a.icao)]));};
 setWeather(DAY_START);
 state=createState(DAY_START);
 const act=(action,at=DAY_START)=>{setWeather(at);state=validateState(runSimulationJob({type:"action",state,action,wall:at},env));};
 for(const a of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])act(a);
 act({type:"configureGame",settings:state.airlineDraft.settings,reputation:state.airlineDraft.reputation});
 act({type:"selectDraftHomebase",homebase:home});act({type:"foundAirline"});
 const stand=env.stands[home.id].find(s=>s.label==="234"&&s.position);
 assert.ok(stand,"Verified Munich stand 234 required");
 act({type:"purchaseAircraft",modelId,registration:"D-TEST",liveryId:null,deliveryStandIds:[stand.id]});
 const route=(origin,destination,flightNumber,departure)=>({origin,destination,flightNumber,departure,timeBasis:"utc",days:[0,1,2,3,4,5,6],modelIds:[modelId],blockMinutes:90,enabled:true,motionMode:"performance"});
 act({type:"saveSchedule",route:route(home,remote,"9100","01:10"),returnRoute:route(remote,home,"9101","05:10")});
 if(!state.airlineProfile.dispatch)act({type:"startDispatcher"});
 const tail=state.airlineProfile.fleet[0];
 for(let minute=60;minute<=2880;minute+=60){
  const at=DAY_START+minute*MIN;act({type:"syncDispatcher"},at);
  const d=state.airlineProfile.dispatch,view=dispatchView(state.airlineProfile,d.cursor,d);
  assert.equal(d.cursor,at,"Dispatcher must catch up");
  assert.equal(d.tails.length,1);assert.equal(d.tails[0].id,tail.id);
  assert.ok(view.markers.every(m=>[m.lat,m.lng,m.heading].every(Number.isFinite)));
  report.snapshots.push({minute,cursor:d.cursor,tail:view.tails.map(t=>({id:t.id,status:t.status,airport:t.airport?.icao,stand:t.stand?.label})),flights:d.flights.map(f=>({number:f.number,scheduled:f.scheduled,departure:f.departure,arrival:f.arrival,aircraftId:f.aircraftId,status:flightStatus(f,d.cursor),reason:f.reason,departureRunway:f.runwayPlan?.departure?.ident,arrivalRunway:f.runwayPlan?.arrival?.ident,mappedOut:!!f.groundDeparture,mappedIn:!!f.groundArrival&&!f.groundArrival.blocked}))});
  if([120,1440,2880].includes(minute)){
   const original=state.airlineProfile.dispatch;
   state=readExport(JSON.parse(JSON.stringify(makeExport(state,at))),at,state.revision);
   assert.deepEqual(state.airlineProfile.dispatch,original,"Export/restore changed operations");
   report.checks.push({name:"Save restore at simulated minute "+minute,passed:true});
  }
  write();
 }
 const d=state.airlineProfile.dispatch,flights=d.flights.filter(f=>f.scheduled>=DAY_START&&f.scheduled<DAY_START+2880*MIN);
 check("Four scheduled legs recorded",()=>assert.equal(flights.length,4));
 check("All four arrive with same aircraft",()=>assert.ok(flights.length===4&&flights.every(f=>f.aircraftId===tail.id&&flightStatus(f,d.cursor)==="Arrived")));
 check("All legs have mapped taxi-out and taxi-in",()=>assert.ok(flights.length===4&&flights.every(f=>f.groundDeparture&&f.groundArrival&&!f.groundArrival.blocked)));
 check("Rotation chronology",()=>{const a=flights.filter(f=>f.aircraftId!=null).sort((a,b)=>a.departure-b.departure);for(let i=1;i<a.length;i++){assert.ok(a[i].departure>=a[i-1].arrival);assert.equal(a[i].origin.id,a[i-1].destination.id);}});
 check("Final home stand occupied by the correct aircraft",()=>{assert.equal(d.tails[0].location.id,home.id);assert.ok(d.gateState.occupied.some(o=>o.aircraftId===tail.id&&o.airportId===home.id&&o.stand.position));});
 report.passed=report.checks.every(c=>c.passed);
 if(!report.passed)process.exitCode=1;
}catch(e){fail(e);}finally{write();console.log("LEGACY FULL ROTATION",JSON.stringify({modelId,passed:report.passed,checks:report.checks,error:report.error,last:report.snapshots.at(-1)}));}
