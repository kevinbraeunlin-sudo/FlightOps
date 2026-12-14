// Weekly directional planning preview. All costs and passenger counts use
// the same game functions as the dated booking/settlement system.
import {routeDailyDemand,demandDay} from "./passengerDemand.js";
import {departuresBetween} from "./scheduledFlights.js";
import {fareScenario} from "./farePlanning.js";
import {distanceNm,blockTimePrediction} from "./schedule.js";
import {CABIN_CLASSES} from "./cabin.js";
const DAY=86400000;
export function weeklyMarket(profile,from,to,now,legs=[]){
 const start=demandDay(now),end=start+7*DAY;
 const events=departuresBetween(legs.filter(r=>r.origin?.id===from.id&&r.destination?.id===to.id),start-1,end-1);
 return Array.from({length:7},(_,i)=>{
  const at=start+i*DAY,d=routeDailyDemand(profile,from,to,at);
  return {at,expected:d.expected,scheduled:events.filter(e=>e.scheduled>=at&&e.scheduled<at+DAY).length};
 });
}
export function weeklyAircraftPreview(profile,from,to,market,model,cabin,frequency,multiplier=1,fares){
 if(!model||!cabin||!Number.isFinite(model.rangeNm)||model.rangeNm<distanceNm(from,to))return null;
 const nm=distanceNm(from,to),blockMinutes=blockTimePrediction(from,to,[model.id],profile.blockHistory||[])?.minutes;
 const seatsByClass=Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,cabin[c.id].count]));
 const seats=Object.values(seatsByClass).reduce((a,b)=>a+b,0);
 if(!seats||!Number.isFinite(blockMinutes)||!Number.isFinite(multiplier)||multiplier<=0)return null;
 const days=market.map(d=>{
  const departures=frequency==null?d.scheduled:frequency;
  if(!Number.isSafeInteger(departures)||departures<0)throw Error("Invalid daily frequency");
  const x=fareScenario({model,seatsByClass,nm,blockMinutes,dailyDemand:d.expected,departures:Math.max(1,departures),multiplier,fares});
  return {...d,departures,requested:departures?x.requested:0,booked:departures?x.booked:0,seats:departures?x.seats:0,revenue:departures?x.revenue:0,costs:departures?x.costs:0,net:departures?x.net:0,fares:x.fares};
 });
 const total=Object.fromEntries(["expected","scheduled","departures","requested","booked","seats","revenue","costs","net"].map(k=>[k,days.reduce((n,d)=>n+d[k],0)]));
 return {...total,days,fares:days[0].fares,loadFactor:total.seats?total.booked/total.seats:null,marketTotal:total.expected,airlineDemand:total.requested,coverage:total.expected?Math.min(1,total.booked/total.expected):1,unserved:Math.max(0,total.expected-total.booked),airlineUnserved:Math.max(0,total.requested-total.booked),seatsPerFlight:seats,blockMinutes};
}
export function recommendFrequency(preview){
 // Fixed daily frequency, no automatic fleet purchase or schedule writes.
 const options=Array.from({length:12},(_,i)=>({frequency:i+1,result:preview(i+1)})).filter(x=>x.result);
 if(!options.length)return null;
 return options.find(x=>x.result.coverage>=.9)??options.sort((a,b)=>b.result.coverage-a.result.coverage||b.result.net-a.result.net||a.frequency-b.frequency)[0];
}
export function rankWeeklyAircraft(options){
 return options.filter(x=>x.result).sort((a,b)=>{
  const fitA=a.result.coverage>=.9,fitB=b.result.coverage>=.9;
  return Number(fitB)-Number(fitA)||(!fitA&&!fitB?b.result.coverage-a.result.coverage:0)||b.result.net-a.result.net||b.result.coverage-a.result.coverage||a.model.id.localeCompare(b.model.id);
 });
}
