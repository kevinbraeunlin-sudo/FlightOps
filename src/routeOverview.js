// Read-only seven UTC calendar day route forecast. Reuse the booking and cost
// engines; the daily market is split once across dated departures, not per route.
import {routeDailyDemand,demandDay,aircraftSeatCapacity} from "./passengerDemand.js";
import {classDemand,flightBooking} from "./passengerBookings.js";
import {ROUTE_CLASS_MODEL,classPoolAt,sumClasses} from "./routeClassDemand.js";
import {departuresBetween} from "./scheduledFlights.js";
import {suggestedFares,FARE_CLASSES} from "./ticketFares.js";
import {estimateFlightCosts,publishedFareLocked} from "./flightEconomy.js";
import {getAircraft} from "./aircraft.js";
import {distanceNm,blockTimePrediction} from "./schedule.js";
import {groupRoutes,shortAirport} from "./routeGroups.js";
const DAY=86400000,zero=()=>Object.fromEntries(FARE_CLASSES.map(k=>[k,0]));
const sum=x=>FARE_CLASSES.reduce((n,k)=>n+x[k],0);
const add=(a,b)=>{for(const k of FARE_CLASSES)a[k]+=b[k];};
const blank=()=>({market:zero(),allocatedMarket:zero(),requested:zero(),booked:zero(),seats:zero(),unserved:zero(),departures:0,estimated:0,unassigned:0,revenue:0,costs:0,net:0});
function direction(profile,from,to,events,records,fleet,start,patch=null,targetId=null){
 const result={...blank(),locked:0},nm=distanceNm(from,to),reference=suggestedFares(nm);
 for(let day=start;day<start+7*DAY;day+=DAY){
  const dated=events.filter(e=>e.scheduled>=day&&e.scheduled<day+DAY);
  const prior=dated.map(e=>records.get(e.r.id+":"+e.scheduled)?.demand).find(Boolean);
  const daily=routeDailyDemand(profile,from,to,day,{legacy:!!prior&&(prior.marketModel??1)===1,classModel:prior?(prior.classModel??0):ROUTE_CLASS_MODEL}),total=daily.expected;
  const dailyClasses=daily.expectedByClass;add(result.market,dailyClasses);
  if(!dated.length){if(targetId==null)add(result.allocatedMarket,dailyClasses);continue;}
  for(const [i,e] of dated.entries()){
   const {r,scheduled}=e,allocated=classPoolAt(dailyClasses,i,dated.length),requests=Math.floor(total/dated.length)+(i<total%dated.length?1:0);
   if(targetId!=null&&r.id!==targetId)continue;
   // Allocate each cabin pool across the dated services exactly once.
   add(result.allocatedMarket,allocated);
   const record=records.get(r.id+":"+scheduled);
   const datedRecord=record?.originId===from.id&&record?.destinationId===to.id?record:null;
   // Beyond the POE horizon, use a stable owned cabin permitted by the
   // schedule, not an invented aircraft or an assertion of availability.
   const tail=datedRecord?fleet.find(a=>a.id===datedRecord.aircraftId):fleet.find(a=>r.modelIds.includes(a.modelId)&&Number.isFinite(getAircraft(a.modelId)?.rangeNm)&&getAircraft(a.modelId).rangeNm>=nm);
   const model=getAircraft(tail?.modelId);
   const block=model?(r.blockMinutes??blockTimePrediction(from,to,[model.id],profile.blockHistory||[]).minutes):null;
   result.departures++;
   const locked=publishedFareLocked(datedRecord);if(locked)result.locked++;
   if(!model||!Number.isFinite(block)||block<=0){result.unassigned++;continue;}
   const seatsByClass=datedRecord?.demand?.seatsByClass??aircraftSeatCapacity(tail);
   const fares=locked?(datedRecord.fares):{...(datedRecord?.fares??r.fares??reference),...patch};
   const pool=datedRecord?.demand?.expectedByClass??(daily.classModel===ROUTE_CLASS_MODEL?allocated:null);
   const b=flightBooking({scheduled,actual:{},aircraftId:tail.id,demand:{scenarioRequests:pool?sumClasses(pool):datedRecord?.demand?.expectedRequests??requests,...(pool?{scenarioByClass:pool}:{}),seatsByClass,seats:sum(seatsByClass)},pricing:datedRecord?.fares&&!datedRecord.pricing?undefined:datedRecord?.pricing??{version:1,reference},fares},scheduled,-1);
   if(!datedRecord)result.estimated++;
   add(result.requested,b.requested);add(result.booked,b.booked);add(result.seats,seatsByClass);
   result.revenue+=FARE_CLASSES.reduce((n,k)=>n+b.booked[k]*fares[k],0);
   const c=estimateFlightCosts(model,nm,block/60,Math.max(0,block-25)/60,sum(b.booked));
   result.costs+=Object.values(c.costs).reduce((n,v)=>n+v,0);
  }
 }
 for(const k of FARE_CLASSES)result.unserved[k]=result.requested[k]-result.booked[k];
 const marketTotal=sum(result.market),allocatedMarketTotal=sum(result.allocatedMarket),bookings=sum(result.booked),airlineDemand=sum(result.requested);
 return {...result,net:result.revenue-result.costs,marketTotal,allocatedMarketTotal,total:allocatedMarketTotal,airlineDemand,bookings,capacity:sum(result.seats),remaining:Math.max(0,allocatedMarketTotal-bookings),airlineRemaining:sum(result.unserved)};
}
export function routeOverview(profile,now,runtime){
 const start=demandDay(now),end=start+7*DAY;
 const fleet=[...(profile.fleet||[])].sort((a,b)=>String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
 const records=new Map(Object.values(runtime?.lifecycle?.records??{}).map(r=>[r.routeId+":"+r.scheduled,r]));
 const events=departuresBetween(profile.routes||[],start-1,end-1).filter(e=>!(e.r.configuredAt>e.scheduled));
 const byDirection=new Map();
 for(const e of events){const key=e.r.origin.id+":"+e.r.destination.id;if(!byDirection.has(key))byDirection.set(key,[]);byDirection.get(key).push(e);}
 const forDirection=(a,b)=>direction(profile,a,b,byDirection.get(a.id+":"+b.id)??[],records,fleet,start);
 return groupRoutes(profile.routes||[],profile.homebase?.id,profile.openedRoutes||[]).map(g=>{
  const outbound=forDirection(g.origin,g.destination),inbound=forDirection(g.destination,g.origin);
  return {...g,start,end,distanceKm:Math.round(distanceNm(g.origin,g.destination)*1.852),outbound,inbound,departures:outbound.departures+inbound.departures,net:outbound.net+inbound.net,unassigned:outbound.unassigned+inbound.unassigned};
 });
}
export function sortRouteOverview(rows,sort,reverse=false){
 const name=r=>shortAirport(r.origin)+" "+shortAirport(r.destination);
 const selected=r=>reverse?r.inbound:r.outbound;
 const compare={route:()=>0,frequency:(a,b)=>b.departures-a.departures,distance:(a,b)=>b.distanceKm-a.distanceKm,net:(a,b)=>Number(a.unassigned>0)-Number(b.unassigned>0)||b.net-a.net,unserved:(a,b)=>selected(b).remaining-selected(a).remaining};
 return [...rows].sort((a,b)=>(compare[sort]??compare.route)(a,b)||name(a).localeCompare(name(b))||a.key.localeCompare(b.key));
}

export function previewDirectionalFares(profile,from,to,now,runtime,patch,targetId=null){
 const start=demandDay(now),end=start+7*DAY;
 const fleet=[...(profile.fleet||[])].sort((a,b)=>String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
 const records=new Map(Object.values(runtime?.lifecycle?.records??{}).map(r=>[r.routeId+":"+r.scheduled,r]));
 const events=departuresBetween((profile.routes||[]).filter(r=>r.origin.id===from.id&&r.destination.id===to.id),start-1,end-1).filter(e=>!(e.r.configuredAt>e.scheduled));
 return direction(profile,from,to,events,records,fleet,start,patch,targetId);
}
