import {holdEntries} from "./groundHolds.js";
// Isolated fictional Munich test schedule, not current airline timetables.
import {advanceDispatch,startDispatch,dispatchView,flightStatus} from "./dispatcher.js";
import {standCatalog} from "./gatePlanning.js";
import {groundOccupancy} from "./groundOccupancy.js";
import {getAircraft} from "./aircraft.js";
import {adjustLabRunwayQueue} from "./labRunwayQueue.js";
import {observeFootprints} from "./footprintObservation.js";
export const DAY_START=Date.UTC(2026,11,7),DAY_END=DAY_START+86400000,MIN=60000;
const utc=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
const destinations=[
 ["CDG","LFPG","Paris",49.0097,2.5479],["AMS","EHAM","Amsterdam",52.3086,4.7639],["LHR","EGLL","London",51.47,-.4543],["BCN","LEBL","Barcelona",41.2974,2.0833],["FCO","LIRF","Rome",41.8003,12.2389],["VIE","LOWW","Vienna",48.1103,16.5697],["CPH","EKCH","Copenhagen",55.618,12.656],["ZRH","LSZH","Zurich",47.4581,8.5555],["BER","EDDB","Berlin",52.3667,13.5033],["HAM","EDDH","Hamburg",53.6304,9.9882],["BRU","EBBR","Brussels",50.9014,4.4844],["OSL","ENGM","Oslo",60.1939,11.1004],["IST","LTFM","Istanbul",41.2753,28.7519],["HEL","EFHK","Helsinki",60.3172,24.9633],["MAD","LEMD","Madrid",40.4936,-3.5668],["ATH","LGAV","Athens",37.9364,23.9445],["DUB","EIDW","Dublin",53.4213,-6.2701],["LIS","LPPT","Lisbon",38.7742,-9.1342],["JFK","KJFK","New York",40.6413,-73.7781],["BOS","KBOS","Boston",42.3656,-71.0096],["IAD","KIAD","Washington",38.9531,-77.4565],["DXB","OMDB","Dubai",25.2532,55.3657],["DOH","OTHH","Doha",25.2731,51.6081],["LAX","KLAX","Los Angeles",33.9416,-118.4085],["SFO","KSFO","San Francisco",37.6213,-122.379],["DEL","VIDP","Delhi",28.5562,77.1]
];
const remote=Object.fromEntries(destinations.map(([iata,icao,name,lat,lng],i)=>[iata,{id:9000000+i,ident:icao,icao,iata,name,lat,lng,zone:"UTC"}]));
export function createMunichDay(munich,runways,density=3){return createAirportDay(munich,runways,density,"EDDM");}
export function createAirportDay(airport,runways,density=3,code=airport.icao||airport.ident){
 if(!["EDDM","EDDS"].includes(code))throw Error("Unsupported lab airport");
 const stuttgart=code==="EDDS",munich=airport;
 if(![1,3].includes(density))throw Error("Invalid airport traffic density");
 const home={id:munich.id,ident:munich.ident||code,icao:code,iata:stuttgart?"STR":"MUC",name:munich.name||(stuttgart?"Stuttgart":"Munich"),lat:munich.lat,lng:munich.lng,zone:"UTC",...(Number.isFinite(munich.elevationFt)?{elevationFt:munich.elevationFt}:{})};
 const fleet=[],routes=[],assignments={},carriers={};
 function tail(carrier,modelId,location,legs){
  const id=fleet.length+1;fleet.push({id,modelId,location,acquiredAt:DAY_START,registration:"LAB-"+String(id).padStart(3,"0"),options:{},testFunded:true});carriers[id]=carrier;
  for(const [origin,destination,minute,blockMinutes] of legs){
   const routeId=routes.length+1;if(minute<0||minute>=1440||!origin||!destination)throw Error("Invalid lab route");
   routes.push({id:routeId,origin,destination,flightNumber:String(1000+routeId),departure:utc(minute),days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes,enabled:true,motionMode:"performance",configuredAt:DAY_START-86400000});assignments[routeId]=id;
  }
 }
 const narrow=["a320neo","a321neo","a319-100","a320-200","a321-200","a220-300"];
 const short=["CDG","AMS","LHR","BCN","FCO","VIE","CPH","ZRH","BER","HAM","BRU","OSL"];
 if(stuttgart){
  // Deliberately clustered fictional rotations for one runway, not a real timetable.
  ["BER","HAM","AMS","CDG","VIE","LHR"].forEach((dest,i)=>{const a=remote[dest],o=i*4,block=90;tail(i%2?"EWG":"DLH",narrow[i],home,[[home,a,300+o,block],[a,home,510+o,block],[home,a,750+o,block],[a,home,1000+o,block]]);});
  ["BCN","FCO"].forEach((dest,i)=>{const a=remote[dest],o=i*6;tail("EWG","a321neo",home,[[home,a,345+o,125],[a,home,765+o,125]]);});
  [["AFR","CDG","a220-300"],["KLM","AMS","a320neo"],["SWR","ZRH","a220-300"],["THY","IST","a321neo"]].forEach(([carrier,dest,model],i)=>{const a=remote[dest],o=i*5;tail(carrier,model,a,[[a,home,235+o,110],[home,a,590+o,110]]);});
 }else{
 short.forEach((code,i)=>{const a=remote[code],offset=i*9,block=["BCN","OSL"].includes(code)?125:95;tail("DLH",narrow[i%narrow.length],home,[[home,a,300+offset,block],[a,home,510+offset,block],[home,a,750+offset,block],[a,home,1020+offset,block]]);});
 ["IST","HEL","MAD","ATH","DUB","LIS"].forEach((code,i)=>{const a=remote[code],offset=i*19;tail("DLH",i%2?"a321neo":"a320neo",home,[[home,a,480+offset,175],[a,home,840+offset,175]]);});
 const foreign=[["AFR","CDG","a220-300"],["KLM","AMS","a320neo"],["BAW","LHR","a320neo"],["IBE","MAD","a321neo"],["SWR","ZRH","a220-300"],["AUA","VIE","a320-200"],["THY","IST","a321neo"],["FIN","HEL","a321-200"]];
 foreign.forEach(([carrier,code,model],i)=>{const a=remote[code],start=240+i*48;tail(carrier,model,a,[[a,home,start,135],[home,a,start+330,135]]);});
 [["DLH","JFK","a350-900",5,735,515],["DLH","BOS","a380-800",15,760,500],["UAE","DXB","a380-800",35,715,390],["QTR","DOH","a350-900",70,800,380]].forEach(([carrier,code,model,start,back,block])=>{const a=remote[code];tail(carrier,model,a,[[a,home,start,block],[home,a,back,block]]);});
 [["DLH","LAX","a380-800",610,710],["DLH","SFO","a350-900",660,690],["DLH","DEL","a350-900",720,510],["DLH","IAD","a350-900",785,565]].forEach(([carrier,code,model,start,block])=>tail(carrier,model,home,[[home,remote[code],start,block]]));
 }
 // Repeat complete tail duties, not just individual legs. Preserve baseline IDs and use
 // narrow three-minute offsets so the additional traffic hits the same waves.
 const originalFleet=[...fleet],originalRoutes=[...routes];
 for(let copy=1;copy<density;copy++)for(const a of originalFleet){
  const legs=originalRoutes.filter(r=>assignments[r.id]===a.id).map(r=>[r.origin,r.destination,Number(r.departure.slice(0,2))*60+Number(r.departure.slice(3))+copy*3,r.blockMinutes]);
  tail(carriers[a.id],a.modelId,a.location,legs);
 }
 const flows=stuttgart?["07","25"]:["08","26"],validEnd=stuttgart?/^(07|25)$/:/^(08|26)[LR]$/;
 const ends=[...new Set(runways.filter(r=>!r.closed).flatMap(r=>[r.le,r.he]).filter(x=>validEnd.test(x||"")))];
 const configurations=flows.map(flow=>({flow,runways:ends.map(end=>({end,departure:end.startsWith(flow),arrival:end.startsWith(flow)}))}));
 if(configurations.some(c=>!c.runways.some(r=>r.departure)))throw Error(code+" "+flows.join("/")+" runway catalogue incomplete");
 const profile={airlineIcao:"DLH",homebase:home,fleet,routes,airportPreferences:[{airportId:home.id,stands:[],taxiRoutes:[],operatingConfigurations:configurations}],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 return {profile,assignments,carriers,density};
}
export function labWind(at,change=true,code="EDDM"){
 const observedAt=Math.floor(at/(30*MIN))*30*MIN,base=code==="EDDS"?70:80,direction=change&&observedAt>=DAY_START+13*60*MIN?base+180:base;
 return {direction,speedKt:12,gustKt:null,observedAt,raw:"FICTIONAL LAB METAR"};
}
export function createMunichEnvironment(scenario,runways,ground,footprintReservations=false){
 const {id,icao}=scenario.profile.homebase,stands=standCatalog(ground,icao);
 if(!stands.some(s=>s.position))throw Error(icao+" package has no verified mapped stands");
 return {speedBasedDefault:true,requireMappedArrival:false,persistAssignments:false,followingTraffic:!footprintReservations,taxiDynamicsVersion:1,dynamicTaxiRouting:!footprintReservations,runwayOccupancy:true,runwayHolding:true,junctionReservations:!footprintReservations,footprintReservations,corridorReservations:!footprintReservations,stableRunwayFlow:true,munichLab:{airportId:id,airportCode:icao,assignments:scenario.assignments},runways:{[id]:runways},ground:{[id]:ground},stands:{[id]:stands},winds:{},wall:DAY_START};
}
export function labView(scenario,dispatch,at){
 const v=dispatchView({...scenario.profile,dispatch},at,dispatch),routes=new Map(scenario.profile.routes.map(r=>[r.id,r]));
 const modelIds=new Map(scenario.profile.fleet.map(a=>[a.id,a.modelId]));
 const markers=v.markers.map(m=>({...m,modelId:modelIds.get(m.id),carrier:scenario.carriers[m.id],number:m.motionFlight?scenario.carriers[m.id]+(routes.get(m.motionFlight.routeId)?.flightNumber||m.motionFlight.number):m.number}));
 return {...v,markers};
}
export function labReport(scenario,dispatch,at,environment){
 const v=labView(scenario,dispatch,at),id=scenario.profile.homebase.id,traffic=groundOccupancy(v.markers,environment.ground,v.at);
 const footprint=observeFootprints(v.markers,scenario.profile.homebase);
 const scheduled=scenario.profile.routes.filter(r=>DAY_START+Number(r.departure.slice(0,2))*60*MIN+Number(r.departure.slice(3))*MIN<=at).length;
 const flights=dispatch.flights,assigned=flights.filter(f=>f.aircraftId!=null),issues=flights.filter(f=>f.aircraftId==null||f.groundArrival?.blocked||f.origin.id===id&&!f.groundDeparture||f.destination.id===id&&!f.groundArrival);
 return {scheduled,assigned:assigned.length,arrived:assigned.filter(f=>f.arrival<=at).length,waiting:issues.filter(f=>f.aircraftId==null&&flightStatus(f,at)!=="Cancelled").length,cancelled:issues.filter(f=>flightStatus(f,at)==="Cancelled").length,mappedOut:assigned.filter(f=>f.origin.id===id&&f.groundDeparture).length,mappedIn:assigned.filter(f=>f.destination.id===id&&f.groundArrival&&!f.groundArrival.blocked).length,groundMoving:traffic.aircraft.length,conflicts:traffic.conflicts.length,footprintMovingPairs:footprint.movingPairs,footprintParkedPairs:footprint.parkedPairs,footprintUnknown:footprint.unknown,unlocated:traffic.unlocated,issues:issues.map(f=>({routeId:f.routeId,reason:f.reason||"Missing mapped "+scenario.profile.homebase.icao+" motion",status:flightStatus(f,at)}))};
}
export function initMunichDay(scenario,environment,change=true){
 const p=scenario.profile,env={...environment,wall:DAY_START,winds:{[p.homebase.id]:labWind(DAY_START,change,p.homebase.icao)}};
 return advanceDispatch(p,startDispatch(p,DAY_START),DAY_START,env);
}
export function advanceMunichDay(scenario,dispatch,target,environment,change=true,onCheckpoint=()=>{}){
 const p=scenario.profile,end=Math.min(DAY_END,Math.floor(target/MIN)*MIN);let d=dispatch;
 for(let t=d.cursor+MIN;t<=end;t+=MIN){
  const env={...environment,wall:t,winds:{[p.homebase.id]:labWind(t,change,p.homebase.icao)}};
  d=adjustLabRunwayQueue(d,env);
  d=advanceDispatch(p,d,t,env);onCheckpoint(d,t);
 }
 return d;
}

 // Distinct flights touched by traffic planning, not a count of avoided collisions.
 // Keep observations across checkpoints even if a waiting flight subsequently starts.
 export function createTrafficEvidence(){return new Map();}
 export function collectTrafficEvidence(evidence,flights,at){
  for(const f of flights){
   const key=f.routeId+":"+f.scheduled,reason=String(f.reason||""),categories=[];
   if(f.aircraftId==null){
    if(/following traffic|opposing or unknown-direction traffic|runway reserved|taxi junction reserved|aircraft protection conflict/i.test(reason))categories.push("trafficWait");
    if(/flow transition/i.test(reason))categories.push("flowWait");
    if(/no available mapped route/i.test(reason))categories.push("routeUnavailable");
   }else{
    if(f.groundDeparture?.trafficControl)categories.push("speedRegulated");
    if(f.groundDeparture?.runwayHold){const holds=holdEntries(f.groundDeparture.runwayHold);if(holds.some(h=>h.kind==="junction"))categories.push("junctionHold");if(holds.some(h=>h.kind==="runway"))categories.push("holdShort");if(holds.length>1)categories.push("multipleHolds");}
    if([f.groundDeparture,f.groundArrival].some(g=>g?.taxiRoute?.status==="traffic-alternative"))categories.push("alternativeRoute");
   }
   if(!categories.length)continue;
   let row=evidence.get(key);
   if(!row){row={routeId:f.routeId,scheduled:f.scheduled,firstAt:at,lastAt:at,categories:[],reasons:[]};evidence.set(key,row);}
   row.lastAt=at;
   for(const category of categories)if(!row.categories.includes(category))row.categories.push(category);
   if(f.aircraftId==null&&reason&&!row.reasons.includes(reason))row.reasons.push(reason);
  }
  return evidence;
 }
 export function trafficEvidenceReport(evidence){
  const events=[...evidence.values()].map(r=>({...r,categories:[...r.categories],reasons:[...r.reasons]}));
  const count=category=>events.filter(r=>r.categories.includes(category)).length;
  return {affectedFlights:events.length,trafficWait:count("trafficWait"),flowWait:count("flowWait"),routeUnavailable:count("routeUnavailable"),speedRegulated:count("speedRegulated"),holdShort:count("holdShort"),junctionHold:count("junctionHold"),multipleHolds:count("multipleHolds"),alternativeRoute:count("alternativeRoute"),events};
 }
