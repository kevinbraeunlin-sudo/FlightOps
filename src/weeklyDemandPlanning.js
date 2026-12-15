// Weekly directional planning preview. All costs and passenger counts use
// the same game functions as the dated booking/settlement system.
import {routeDailyDemand,demandDay} from "./passengerDemand.js";
import {departuresBetween} from "./scheduledFlights.js";
import {fareScenario} from "./farePlanning.js";
import {distanceNm,blockTimePrediction} from "./schedule.js";
import {CABIN_CLASSES} from "./cabin.js";
import {turnaroundPrediction} from "./groundTiming.js";
const DAY=86400000;
export function weeklyMarket(profile,from,to,now,legs=[]){
 const start=demandDay(now),end=start+7*DAY;
 const events=departuresBetween(legs.filter(r=>r.origin?.id===from.id&&r.destination?.id===to.id),start-1,end-1);
 return Array.from({length:7},(_,i)=>{
  const at=start+i*DAY,d=routeDailyDemand(profile,from,to,at);
  return {at,expected:d.expected,expectedByClass:d.expectedByClass,scheduled:events.filter(e=>e.scheduled>=at&&e.scheduled<at+DAY).length};
 });
}
export function weeklyAircraftPreview(profile,from,to,market,model,cabin,frequency,multiplier=1,fares){
 if(!model||!cabin||!Number.isFinite(model.rangeNm)||model.rangeNm<distanceNm(from,to))return null;
 const nm=distanceNm(from,to),blockMinutes=blockTimePrediction(from,to,[model.id],profile.blockHistory||[])?.minutes;
 const seatsByClass=Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,cabin[c.id].count]));
 const seats=Object.values(seatsByClass).reduce((a,b)=>a+b,0);
 if(!seats||!Number.isFinite(blockMinutes)||!Number.isFinite(multiplier)||multiplier<=0)return null;
 const days=market.map((d,i)=>{
  const departures=frequency==null?d.scheduled:Array.isArray(frequency)?frequency[i]:frequency;
  if(!Number.isSafeInteger(departures)||departures<0)throw Error("Invalid daily frequency");
  const x=fareScenario({model,seatsByClass,nm,blockMinutes,dailyDemand:d.expected,dailyClasses:d.expectedByClass,departures:Math.max(1,departures),multiplier,fares});
  const classCounts=field=>Object.fromEntries(CABIN_CLASSES.map(({id})=>[id,departures?x[field][id]:0]));
  return {...d,departures,requested:departures?x.requested:0,booked:departures?x.booked:0,bookedByClass:classCounts("bookedByClass"),requestedByClass:classCounts("requestedByClass"),seats:departures?x.seats:0,revenue:departures?x.revenue:0,costs:departures?x.costs:0,net:departures?x.net:0,fares:x.fares};
 });
 const total=Object.fromEntries(["expected","scheduled","departures","requested","booked","seats","revenue","costs","net"].map(k=>[k,days.reduce((n,d)=>n+d[k],0)]));
 const classTotals=field=>Object.fromEntries(CABIN_CLASSES.map(({id})=>[id,days.reduce((n,d)=>n+d[field][id],0)]));
 return {...total,days,bookedByClass:classTotals("bookedByClass"),requestedByClass:classTotals("requestedByClass"),fares:days[0].fares,loadFactor:total.seats?total.booked/total.seats:null,marketTotal:total.expected,airlineDemand:total.requested,coverage:total.expected?Math.min(1,total.booked/total.expected):1,unserved:Math.max(0,total.expected-total.booked),airlineUnserved:Math.max(0,total.requested-total.booked),seatsPerFlight:seats,blockMinutes};
}
// Daily evenly repeated round trips: a lower bound, not a dated tail assignment.
export function minimumDailyFleet(frequency,cycleMinutes){
 if(!Number.isSafeInteger(frequency)||frequency<0||!Number.isFinite(cycleMinutes)||cycleMinutes<=0)return null;
 return Math.ceil(frequency*cycleMinutes/1440);
}
export function roundTripWeeklyPreview(profile,from,to,market,reverseMarket,model,cabin,frequency,fares,reverseFares){
 const outbound=weeklyAircraftPreview(profile,from,to,market,model,cabin,frequency,1,fares);
 const inbound=weeklyAircraftPreview(profile,to,from,reverseMarket,model,cabin,frequency,1,reverseFares);
 if(!outbound||!inbound)return null;
 const history=profile.blockHistory||[],profiles=profile.groundProfiles||[];
 const cycleMinutes=outbound.blockMinutes+inbound.blockMinutes+turnaroundPrediction(to.id,[model.id],history,profiles).minutes+turnaroundPrediction(from.id,[model.id],history,profiles).minutes;
 const total=Object.fromEntries(["booked","requested","seats","net","departures","expected","revenue","costs"].map(k=>[k,outbound[k]+inbound[k]]));
 return {...total,coverage:total.expected?Math.min(1,total.booked/total.expected):1,outbound,inbound,cycleMinutes,fleetFloor:minimumDailyFleet(frequency,cycleMinutes)};
}
export function recommendFrequency(preview){
 // Zero service is a valid business decision. Ignore extra frequency that
 // cannot carry more passengers than an already evaluated lower frequency.
 // Compare actual forecast operating results, not an arbitrary coverage goal.
 let best=null,mostBooked=-1;
 for(let frequency=0;frequency<=12;frequency++){
  const result=preview(frequency);
  if(!result||!Number.isFinite(result.net)||!Number.isFinite(result.booked))continue;
  if(frequency>0&&result.booked<=Math.max(0,mostBooked))continue;
  mostBooked=Math.max(mostBooked,result.booked);
  if(!best||result.net>best.result.net)best={frequency,result};
 }
 return best;
}
export function rankWeeklyAircraft(options){
 return options.filter(x=>x.result).sort((a,b)=>b.result.net-a.result.net||b.result.booked-a.result.booked||a.model.id.localeCompare(b.model.id));
}

export function weeklyPatternPreview(profile,from,to,market,reverseMarket,model,cabin,pattern,fares,reverseFares){
 const outbound=weeklyAircraftPreview(profile,from,to,market,model,cabin,pattern.outCounts,1,fares);
 const inbound=weeklyAircraftPreview(profile,to,from,reverseMarket,model,cabin,pattern.backCounts,1,reverseFares);
 if(!outbound||!inbound)return null;
 const total=Object.fromEntries(["booked","requested","seats","net","departures","expected","revenue","costs"].map(k=>[k,outbound[k]+inbound[k]]));
 return {...total,coverage:total.expected?Math.min(1,total.booked/total.expected):1,outbound,inbound,cycleMinutes:pattern.cycleMinutes,fleetFloor:pattern.fleetFloor,pattern};
}
