import {marketPotential} from "./airportMarket.js";
import {ROUTE_CLASS_MODEL,routeClassDemand,legacyClassDemand,classPoolAt,sumClasses,validClassPool} from "./routeClassDemand.js";
// BASE-03: game estimates, not measured airport traffic or ticket bookings.
// One directional market per UTC date, independent of flight count/capacity.
import {distanceNm} from "./schedule.js";
import {departuresBetween} from "./scheduledFlights.js";
import {DAY,flightKey} from "./dispatchConstants.js";
import {getAircraft} from "./aircraft.js";
import {CABIN_CLASSES,defaultCabin} from "./cabin.js";
export const DEMAND_VERSION=1;
export const demandDay=at=>Math.floor(at/DAY)*DAY;
const unit=key=>{let h=2166136261;for(const c of String(key)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;return (h>>>0)/4294967296;};
const marketKey=(a,b)=>a.id+":"+b.id;
const groupKey=(r)=>r.originId+":"+r.destinationId+":"+demandDay(r.scheduled);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function routeDailyDemand(profile,origin,destination,at,{legacy=false,classModel=legacy?0:ROUTE_CLASS_MODEL}={}){
 if(!origin||!destination||origin.id===destination.id||!Number.isFinite(at))throw Error("Invalid demand market");
 const day=demandDay(at),d=new Date(day),weekday=(d.getUTCDay()+6)%7,month=d.getUTCMonth();
 const pair=[origin.id,destination.id].sort((a,b)=>a-b).join(":"),key=marketKey(origin,destination);
 const nm=distanceNm(origin,destination),market=marketPotential(origin,destination,nm),leisure=legacy?unit(pair+":segment"):market.leisure;
 // Broad synthetic market prior; no passenger census or population data.
 const base=(legacy?(110+460*unit(pair+":volume"))*(nm<120?.60:nm>2500?.76:1):market.base*(.90+.20*unit(pair+":volume")))*(legacy?.80+.40*unit(key+":direction"):.90+.20*unit(key+":direction"));
 const reputation=.55+.45*clamp((profile.reputation??70)/100,0,1);
 const dynamic=profile.settings?.dynamicDemand!==false;
 const business=[1.20,.95,.83,.97,1.20,.65,.90],holiday=[.88,.75,.80,.96,1.15,1.30,1.16];
 const week=dynamic?business[weekday]*(1-leisure)+holiday[weekday]*leisure:1;
 const hemisphere=(origin.lat+destination.lat)/2<0?6:0;
 const summer=(1+Math.cos((month-(legacy?6+hemisphere:market.peakMonth))*Math.PI/6))/2;
 const season=dynamic?1+(summer-.5)*(.15+.65*leisure):1;
 const expected=Math.max(0,Math.round(base*reputation*week*season));
 const variation=dynamic?.82+.36*unit(key+":"+day+":"+(profile.createdAt??0)+":"+profile.airlineIcao):1;
 const scenario=Math.round(expected*variation),mix=n=>classModel===ROUTE_CLASS_MODEL?routeClassDemand(n,origin,destination,nm,day,dynamic):legacyClassDemand(n);
 return {version:DEMAND_VERSION,day,weekday,expected,scenario,expectedByClass:mix(expected),scenarioByClass:mix(scenario),classModel,low:Math.floor(expected*(dynamic?.82:1)),high:Math.ceil(expected*(dynamic?1.18:1)),source:legacy?"synthetic-market-v1":"airport-market-v2",marketModel:legacy?1:2};
}
export function aircraftSeatCapacity(a){
 const m=getAircraft(a?.modelId);
 const cabin=m?(a.cabin??defaultCabin(m)):null;
 return Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,cabin?.[c.id]?.count??0]));
}
// Integer allocation conserves the directional daily pool, independent of
// flight ordering, and does not allocate the entire pool to every departure.
function split(total,keys){
 const n=keys.length;if(!n)return new Map();
 return new Map(keys.map((k,i)=>[k,Math.floor(total/n)+(i<total%n?1:0)]));
}
export function attachPassengerDemand(runtime,previous=null){
 const {scenario,lifecycle}=runtime,p=scenario.profile,records=lifecycle.records;
 const airports=new Map(scenario.mappedAirports.map(a=>[a.id,a])),fleet=new Map(p.fleet.map(a=>[a.id,a])),groups=new Map(),old=previous?.lifecycle?.records??{};
 for(const [key,r] of Object.entries(records)){
  const g=groupKey(r);if(!groups.has(g))groups.set(g,[]);groups.get(g).push({key,r});
 }
 const next={...records},eventsByDay=new Map();
 for(const group of groups.values()){
  const first=group[0].r,day=demandDay(first.scheduled),a=airports.get(first.originId),b=airports.get(first.destinationId);
  // A fully locked market-date has no rows to redistribute. Copy exactly
  // the existing locked demand before any market or timetable calculations.
  // Mixed groups still deduct locked demand from the remaining daily pool.
  if(previous&&a&&b&&a.id!==b.id&&Number.isFinite(day)&&group.every(({key,r})=>old[key]?.demand&&(r.actual.OUT!=null||old[key].scheduled<=previous.lifecycle.cursor))){
   for(const {key,r} of group)next[key]={...r,demand:old[key].demand};
   continue;
  }
  // Keep each already published market-date on its original model.
  const prior=group.map(({key})=>old[key]?.demand).find(Boolean);
  const daily=routeDailyDemand(p,a,b,day,{legacy:!!prior&&(prior.marketModel??1)===1,classModel:prior?(prior.classModel??0):ROUTE_CLASS_MODEL});
  if(!eventsByDay.has(day))eventsByDay.set(day,departuresBetween(p.routes,day-1,day+DAY-1));
  // Include all scheduled departures of this date, including the portion
  // outside the rolling horizon. Never consume a full day at a partial edge.
  const possible=new Map(eventsByDay.get(day).filter(e=>e.r.origin.id===a.id&&e.r.destination.id===b.id&&!(e.r.configuredAt>e.scheduled)).map(e=>[flightKey({routeId:e.r.id,scheduled:e.scheduled}),e.scheduled]));
  const locked=new Map();
  for(const {key,r} of group){
   const prev=old[key];
   if(prev?.demand&&(r.actual.OUT!=null||prev.scheduled<=previous.lifecycle.cursor)){locked.set(key,prev.demand);possible.delete(key);}
   else possible.set(key,r.scheduled);
  }
  const remaining=[...possible].sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).map(([k])=>k);
  const used=field=>[...locked.values()].reduce((s,d)=>s+d[field],0);
  const forecast=split(Math.max(0,daily.expected-used("expectedRequests")),remaining);
  const requests=split(Math.max(0,daily.scenario-used("scenarioRequests")),remaining);
  const classActive=daily.classModel===ROUTE_CLASS_MODEL;
  const residual=field=>Object.fromEntries(CABIN_CLASSES.map(({id})=>[id,Math.max(0,daily[field][id]-[...locked.values()].reduce((s,d)=>s+(d[field]?.[id]??0),0))]));
  const expectedPool=classActive?residual("expectedByClass"):null,scenarioPool=classActive?residual("scenarioByClass"):null;
  const indices=new Map(remaining.map((k,i)=>[k,i]));
  for(const {key,r} of group){
   if(locked.has(key)){next[key]={...r,demand:locked.get(key)};continue;}
   const seatsByClass=aircraftSeatCapacity(fleet.get(r.aircraftId)),seats=Object.values(seatsByClass).reduce((s,n)=>s+n,0);
   const i=indices.get(key),expectedByClass=classActive?classPoolAt(expectedPool,i,remaining.length):null,scenarioByClass=classActive?classPoolAt(scenarioPool,i,remaining.length):null;
   const expectedRequests=classActive?sumClasses(expectedByClass):forecast.get(key)??0,scenarioRequests=classActive?sumClasses(scenarioByClass):requests.get(key)??0;
   next[key]={...r,demand:{version:DEMAND_VERSION,marketModel:daily.marketModel,...(classActive?{classModel:ROUTE_CLASS_MODEL,expectedByClass,scenarioByClass}:{}),day,expectedRequests,scenarioRequests,seatsByClass,seats,potentialServed:Math.min(scenarioRequests,seats),potentialUnserved:Math.max(0,scenarioRequests-seats)}};
  }
 }
 return {...runtime,demandVersion:DEMAND_VERSION,lifecycle:{...lifecycle,records:next}};
}
export function validateFlightDemand(d,r){
 const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
 if(!d||d.version!==DEMAND_VERSION||d.marketModel!=null&&![1,2].includes(d.marketModel)||d.day!==demandDay(r.scheduled)||!["expectedRequests","scenarioRequests","seats","potentialServed","potentialUnserved"].every(k=>integer(d[k]))||!d.seatsByClass||!CABIN_CLASSES.every(c=>integer(d.seatsByClass[c.id]))||Object.keys(d.seatsByClass).length!==CABIN_CLASSES.length||Object.values(d.seatsByClass).reduce((s,n)=>s+n,0)!==d.seats||d.potentialServed!==Math.min(d.scenarioRequests,d.seats)||d.potentialUnserved!==d.scenarioRequests-d.potentialServed||r.aircraftId==null&&d.seats!==0)throw Error("Invalid flight demand snapshot");
 if(d.classModel!=null?(d.classModel!==ROUTE_CLASS_MODEL||!validClassPool(d.expectedByClass,d.expectedRequests)||!validClassPool(d.scenarioByClass,d.scenarioRequests)):d.expectedByClass!=null||d.scenarioByClass!=null)throw Error("Invalid flight class demand snapshot");
 return d;
}
