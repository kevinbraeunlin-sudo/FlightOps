// Advisory cyclic UTC timetable; never writes schedules or assignments.
import {blockTimePrediction} from "./schedule.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {sameCabin} from "./airlineCabins.js";
import {defaultCabin} from "./cabin.js";
const DAY=1440,WEEK=7*DAY,MS=60000,STD=540;
const mod=(n,m)=>(n%m+m)%m;
export function routeCycle(profile,from,to,model){
 const h=profile.blockHistory||[],g=profile.groundProfiles||[];
 const out=blockTimePrediction(from,to,[model.id],h).minutes,back=blockTimePrediction(to,from,[model.id],h).minutes;
 const spoke=turnaroundPrediction(to.id,[model.id],h,g).minutes,hub=turnaroundPrediction(from.id,[model.id],h,g).minutes;
 return {out,back,spoke,hub,returnOffset:Math.ceil(out+spoke),cycleMinutes:Math.ceil(out+spoke)+Math.ceil(back+hub)};
}
export function cyclicFleetRequirement(starts,cycleMinutes){
 if(!starts.length)return 0;
 if(!Number.isFinite(cycleMinutes)||cycleMinutes<=0||starts.some(s=>!Number.isInteger(s)||s<0||s>=WEEK)||new Set(starts).size!==starts.length)throw Error("Invalid weekly rotation");
 const whole=Math.floor(cycleMinutes/WEEK),rest=cycleMinutes%WEEK;
 return whole*starts.length+(rest?Math.max(...starts.map(s=>starts.filter(x=>mod(s-x,WEEK)<rest).length)):0);
}
export function makeRoutePattern(starts,cycle){
 const minutes=[...starts].sort((a,b)=>a-b),outCounts=Array(7).fill(0),backCounts=Array(7).fill(0);
 for(const s of minutes){outCounts[Math.floor(s/DAY)]++;backCounts[Math.floor(mod(s+cycle.returnOffset,WEEK)/DAY)]++;}
 return {...cycle,starts:minutes,outCounts,backCounts,weekly:minutes.length,fleetFloor:cyclicFleetRequirement(minutes,cycle.cycleMinutes)};
}
function dailyStarts(n,std=STD){return Array.from({length:7},(_,d)=>Array.from({length:n},(_,i)=>d*DAY+mod(std+Math.floor(i*DAY/n),DAY))).flat();}
export function weeklyRoutePatterns(cycle,market,reverseMarket,{weekly=null,daily=null,maxFleet=Infinity,departureMinute=STD,varyDaily=false}={}){
 if(!Number.isInteger(departureMinute)||departureMinute<0||departureMinute>=DAY)throw Error("Invalid preferred departure time");
 const candidates=[],add=starts=>{const p=makeRoutePattern(starts,cycle);if(p.fleetFloor<=maxFleet)candidates.push(p);};
 if(daily!=null){add(dailyStarts(daily,departureMinute));return candidates;}
 if(weekly==null||weekly===0)add([]);
 const byCount=new Map();
 for(let mask=1;mask<128;mask++){
  const starts=Array.from({length:7},(_,i)=>i).filter(i=>mask&(1<<i)).map(i=>i*DAY+departureMinute);
  if(weekly!=null&&starts.length!==weekly)continue;
  const p=makeRoutePattern(starts,cycle);if(p.fleetFloor>maxFleet)continue;
  const score=p.outCounts.reduce((s,n,i)=>s+n*(market[i]?.expected??0)+p.backCounts[i]*(reverseMarket[i]?.expected??0),0);
  const old=byCount.get(p.weekly)||[];old.push({p,score,mask});byCount.set(p.weekly,old);
 }
 for(const options of byCount.values()){
  const high=[...options].sort((a,b)=>b.score-a.score||a.p.fleetFloor-b.p.fleetFloor||a.mask-b.mask)[0];
  const low=[...options].sort((a,b)=>a.p.fleetFloor-b.p.fleetFloor||b.score-a.score||a.mask-b.mask)[0];
  candidates.push(high.p);if(low.mask!==high.mask)candidates.push(low.p);
 }
 if(weekly==null)for(let n=2;n<=12;n++)add(dailyStarts(n,departureMinute));
 if(varyDaily&&weekly==null){const base=dailyStarts(1,departureMinute),extraMinute=mod(departureMinute+720,DAY);
  const score=d=>(market[d]?.expected??0)+(reverseMarket[mod(Math.floor((d*DAY+extraMinute+cycle.returnOffset)/DAY),7)]?.expected??0);
  const order=Array.from({length:7},(_,i)=>i).sort((a,b)=>score(b)-score(a)||a-b);
  for(let n=1;n<7;n++)add([...base,...order.slice(0,n).map(d=>d*DAY+extraMinute)]);
 }
 return candidates.sort((a,b)=>a.weekly-b.weekly||a.fleetFloor-b.fleetFloor||a.starts.join(",").localeCompare(b.starts.join(",")));
}
// Only presently parked matching aircraft with no known commitments. This
// is a conservative pool, not a full network reallocation or gate check.
export function routeFleetPool(profile,model,cabin,hubId,view,now,windowEnd){
 const tails=(profile.fleet||[]).filter(a=>a.modelId===model.id&&sameCabin(a.cabin??defaultCabin(model),cabin));
 const active=!!view?.active,hasOtherSchedules=(profile.routes||[]).some(r=>r.enabled&&r.modelIds.includes(model.id));
 const known=tails.filter(a=>{
  if((a.acquiredAt??0)>now)return false;
  if(!active)return !hasOtherSchedules&&a.location?.id===hubId;
  const t=view.tails?.find(t=>t.id===a.id);
  if(view.rewound||view.catchingUp||!t||t.airportId!==hubId||t.phase!=="Parked"||t.flightKey||t.tow||t.arrivalServiceKey)return false;
  if(hasOtherSchedules&&(!Number.isFinite(view.plannedUntil)||view.plannedUntil<windowEnd))return false;
  return !(view.flights||[]).some(r=>r.aircraftId===a.id&&r.actual?.IN==null&&r.scheduled<windowEnd);
 });
 return {matching:tails.length,knownFree:known.length,limited:known.length<tails.length};
}
export function patternDateRows(pattern,start){
 return pattern.starts.map(minute=>({departure:start+minute*MS,returnDeparture:start+(minute+pattern.returnOffset)*MS,ready:start+(minute+pattern.cycleMinutes)*MS}));
}
