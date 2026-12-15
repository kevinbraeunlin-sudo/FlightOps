// Type-level advisory planning. The actual dispatcher remains the only
// assignment authority. One dated outbound uses one tail for the full return.
import {getAircraft} from "./aircraft.js";
import {planningStandardCabin} from "./airlineCabins.js";
import {rankStandardAircraft} from "./routePlanning.js";
import {aircraftFitsRoute} from "./assignmentPolicy.js";
import {blockTimePrediction,datedHubReturn,distanceNm,requiredWeekdayType,scheduleWeekday} from "./schedule.js";
import {departuresBetween} from "./scheduledFlights.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {aircraftHubWindows} from "./routeAvailability.js";
import {routeCycle,weeklyRoutePatterns,patternDateRows} from "./weeklyRoutePatterns.js";
import {routeDailyDemand,demandDay,aircraftSeatCapacity} from "./passengerDemand.js";
import {classPoolAt,sumClasses} from "./routeClassDemand.js";
import {flightBooking,bookingTotals} from "./passengerBookings.js";
import {estimateFlightCosts} from "./flightEconomy.js";
import {FARE_CLASSES,suggestedFares} from "./ticketFares.js";
const MIN=60000,DAY=86400000,WEEK=7*DAY;
const block=(p,r,id)=>r.blockMinutes??blockTimePrediction(r.origin,r.destination,[id],p.blockHistory||[]).minutes;
const turn=(p,id,modelId)=>turnaroundPrediction(id,[modelId],p.blockHistory||[],p.groundProfiles||[]).minutes;
export function typePools(profile,source,models,hub,now,end){
 return models.map(model=>({...aircraftHubWindows(profile,source,model,null,hub,now,end),modelId:model.id}));
}
// Preserve previously assigned matching dated duties in active editing.
// They are not reusable free windows for another proposed rotation.
function existingPair(source,out,back,at,returnAt,modelIds,fleet){
 if(!source.active)return null;
 const a=source.records.find(r=>r.routeId===out.id&&r.scheduled===at&&r.aircraftId!=null&&r.originId===out.origin.id&&r.destinationId===out.destination.id);
 const b=source.records.find(r=>r.routeId===back.id&&r.scheduled===returnAt&&r.aircraftId===a?.aircraftId&&r.originId===back.origin.id&&r.destinationId===back.destination.id);
 const tail=fleet.find(t=>t.id===a?.aircraftId);
 if(!a||!b||!tail||!modelIds.includes(tail.modelId)||!Number.isFinite(b.estimatedReady)||a.status==="blocked"||b.status==="blocked"||a.groundPreview?.stage==="Blocked"||b.groundPreview?.stage==="Blocked")return null;
 return {id:tail.id,modelId:tail.modelId,ready:Math.max(b.estimatedReady,(b.expectedDeparture??b.estimatedDeparture??b.scheduled)+(b.estimatedReady-(b.estimatedDeparture??b.scheduled)))};
}
export function draftRotationRows(profile,source,legs,modelIds,now,end){
 const out=legs[0],back=legs[1],fleet=profile.fleet||[];
 if(!out||!back||out.origin.id!==profile.homebase?.id||back.destination.id!==out.origin.id)return [];
 const ret={...back,returnOfId:out.id};
 return departuresBetween([out],now-1,end-1).map(({scheduled})=>{
  const returnAt=datedHubReturn(profile,out,ret,scheduled);
  const requiredModelId=requiredWeekdayType(out,scheduled);
  const variants=modelIds.flatMap(id=>{
   if(requiredModelId&&id!==requiredModelId)return [];
   const m=getAircraft(id);
   if(!Number.isFinite(returnAt)||!aircraftFitsRoute(out,id,m,distanceNm(out.origin,out.destination))||!aircraftFitsRoute(ret,id,m,distanceNm(ret.origin,ret.destination)))return [];
   const outboundBlock=block(profile,out,id),inboundBlock=block(profile,ret,id),spokeTurn=turn(profile,out.destination.id,id),hubTurn=turn(profile,out.origin.id,id);
   if(scheduled+(outboundBlock+spokeTurn)*MIN>returnAt)return [];
   return [{modelId:id,ready:returnAt+(inboundBlock+hubTurn)*MIN,outboundBlock,inboundBlock}];
  });
  const retained=existingPair(source,out,ret,scheduled,returnAt,variants.map(v=>v.modelId),fleet);
  return {departure:scheduled,returnDeparture:returnAt,variants,retained,requiredModelId,weekday:scheduleWeekday(out,scheduled)};
 });
}
export function assignTypeRotations(rows,pools,{fleetLimit=Infinity,score=null}={}){
 const byType=new Map(pools.map(p=>[p.modelId,p])),used=new Map(),usedIds=new Set(),results=[];
 for(const row of [...rows].sort((a,b)=>a.departure-b.departure)){
  const candidates=row.variants.flatMap(v=>(byType.get(v.modelId)?.windows||[]).filter(w=>w.start<=row.departure&&w.end>=v.ready&&(used.get(w.id)??-Infinity)<=row.departure&&(usedIds.has(w.id)||usedIds.size<fleetLimit)).map(w=>({...v,id:w.id,windowEnd:w.end})));
  // Prefer retained dated duty, then aircraft that finish sooner / tightest gap.
  // Stable ID only resolves equivalent options. No fixed-tail write.
  if(score)for(const c of candidates)c.score=score(row,c);
  candidates.sort((a,b)=>(b.score??0)-(a.score??0)||Number(usedIds.has(b.id))-Number(usedIds.has(a.id))||a.ready-b.ready||a.windowEnd-b.windowEnd||a.id-b.id);
  const retained=row.retained&&(!used.has(row.retained.id)||used.get(row.retained.id)<=row.departure)?row.retained:null;
  const picked=retained?{...row.variants.find(v=>v.modelId===retained.modelId),...retained}:candidates[0];
  const unique=[...new Map([...candidates,...(retained?[retained]:[])].map(c=>[c.id,c])).values()];
  const uncertain=row.variants.some(v=>{const p=byType.get(v.modelId);return p?.matching>0&&(!p.complete||v.ready>p.horizon);});
  if(picked){used.set(picked.id,picked.ready);usedIds.add(picked.id);}
  results.push({...row,aircraftId:picked?.id??null,modelId:picked?.modelId??null,ready:picked?.ready??null,outboundBlock:picked?.outboundBlock,inboundBlock:picked?.inboundBlock,available:unique.map(c=>({id:c.id,modelId:c.modelId})),status:picked?"covered":uncertain?"unknown":"uncovered"});
 }
 const counts=Object.fromEntries(pools.map(p=>[p.modelId,results.filter(r=>r.modelId===p.modelId).length]));
 return {rows:results,counts,ownedByType:Object.fromEntries(pools.map(p=>[p.modelId,p.matching])),covered:results.filter(r=>r.status==="covered").length,unknown:results.filter(r=>r.status==="unknown").length,requested:results.length,aircraftUsed:usedIds.size};
}
export function draftTypeAvailability(profile,source,legs,modelIds,now,end){
 const models=[...new Set(modelIds)].map(getAircraft).filter(Boolean);
 const rows=draftRotationRows(profile,source,legs,modelIds,now,end);
 const last=Math.max(end,...rows.flatMap(r=>r.variants.map(v=>v.ready)));
 const pools=typePools(profile,source,models,legs[0].origin.id,now,last);
 const checked=assignTypeRotations(rows,pools);
 const groups=dailyLegGroups(profile,rows,legs[0].origin,legs[0].destination,legs[0].fares,legs[1].fares);
 const demand={};
 for(const items of groups.values())for(const x of items)(demand[x.row.departure]??={})[x.direction]={at:x.at,expected:sumClasses(x.pool),expectedByClass:x.pool,fares:x.prices};
 return {...checked,rows:checked.rows.map(r=>{
  const dayDemand=demand[r.departure],out=legs[0],back=legs[1];
  // Economic recommendation is independent of which tail is free. A player
  // may explicitly turn it into a strict weekday requirement.
  const ranked=models.flatMap(model=>{
   if(model.role==="cargo"||!model.maxPassengers||!aircraftFitsRoute(out,model.id,model,distanceNm(out.origin,out.destination))||!aircraftFitsRoute(back,model.id,model,distanceNm(back.origin,back.destination))||!dayDemand?.out||!dayDemand?.back)return [];
   if(r.departure+(block(profile,out,model.id)+turn(profile,out.destination.id,model.id))*MIN>r.returnDeparture)return [];
   const tail={id:1,modelId:model.id,cabin:planningStandardCabin(profile,model)};
   const a=legEstimate(tail,out.origin,out.destination,dayDemand.out.at,block(profile,out,model.id),dayDemand.out.fares,dayDemand.out.expectedByClass);
   const b=legEstimate(tail,back.origin,back.destination,dayDemand.back.at,block(profile,back,model.id),dayDemand.back.fares,dayDemand.back.expectedByClass);
   return [{modelId:model.id,net:a.net+b.net,booked:a.booked+b.booked,seats:a.seats+b.seats}];
  });
  return {...r,dayDemand,recommendedModelId:rankStandardAircraft(ranked)[0]?.modelId??null};
 })};
}
// Price each individual dated leg against the one shared directional daily
// class pool. Never sum two independent route forecasts for a mixed fleet.
// One daily directional market pool across all proposed departures.
export function legEstimate(tail,from,to,at,minutes,prices,pool){
 const model=getAircraft(tail.modelId),seatsByClass=aircraftSeatCapacity(tail),nm=distanceNm(from,to),reference=suggestedFares(nm),fares=prices??reference;
 const booking=flightBooking({scheduled:at,actual:{},aircraftId:tail.id,demand:{scenarioRequests:sumClasses(pool),scenarioByClass:pool,seatsByClass},pricing:{version:1,reference},fares},at,-1);
 const booked=bookingTotals(booking).booked,c=estimateFlightCosts(model,nm,minutes/60,Math.max(0,minutes-25)/60,booked);
 const revenue=FARE_CLASSES.reduce((s,k)=>s+fares[k]*booking.booked[k],0),costs=Object.values(c.costs).reduce((s,n)=>s+n,0);
 return {booked,seats:sumClasses(seatsByClass),revenue,costs,net:revenue-costs,departures:1,requests:sumClasses(pool)};
}
function dailyLegGroups(profile,rows,hub,spoke,fares,reverseFares){
 const groups=new Map();
 for(const r of rows)for(const [direction,from,to,at,prices] of [["out",hub,spoke,r.departure,fares],["back",spoke,hub,r.returnDeparture,reverseFares]]){
  if(!Number.isFinite(at))continue;
  const key=direction+":"+demandDay(at),items=groups.get(key)||[];
  items.push({direction,from,to,at,prices,row:r});groups.set(key,items);
 }
 for(const items of groups.values()){
  items.sort((a,b)=>a.at-b.at||a.row.departure-b.row.departure);
  const x=items[0],daily=routeDailyDemand(profile,x.from,x.to,x.at);
  items.forEach((v,i)=>{v.daily=daily.expected;v.pool=classPoolAt(daily.expectedByClass,i,items.length);});
 }
 return groups;
}
export function demandRotationScore(profile,rows,hub,spoke,fares,reverseFares){
 const fleet=new Map((profile.fleet||[]).map(a=>[a.id,a])),byRow=new Map(),cache=new Map();
 for(const items of dailyLegGroups(profile,rows,hub,spoke,fares,reverseFares).values())for(const x of items){const list=byRow.get(x.row.departure)||[];list.push(x);byRow.set(x.row.departure,list);}
 return (row,candidate)=>{
  const key=row.departure+":"+candidate.id;if(cache.has(key))return cache.get(key);
  const tail=fleet.get(candidate.id),legs=byRow.get(row.departure)||[];
  const score=legs.reduce((s,x)=>s+legEstimate(tail,x.from,x.to,x.at,x.direction==="out"?candidate.outboundBlock:candidate.inboundBlock,x.prices,x.pool).net,0);
  cache.set(key,score);return score;
 };
}
export function mixedRotationEconomy(profile,rows,hub,spoke,fares,reverseFares){
 const fleet=new Map((profile.fleet||[]).map(a=>[a.id,a])),totals={booked:0,seats:0,revenue:0,costs:0,net:0,departures:0},days=[],byDeparture={};
 for(const items of dailyLegGroups(profile,rows.filter(r=>r.aircraftId!=null),hub,spoke,fares,reverseFares).values()){
  const day={at:demandDay(items[0].at),direction:items[0].direction,market:items[0].daily,booked:0,seats:0,departures:0};
  for(const x of items){
   const r=x.row,e=legEstimate(fleet.get(r.aircraftId),x.from,x.to,x.at,x.direction==="out"?r.outboundBlock:r.inboundBlock,x.prices,x.pool);
   for(const k of Object.keys(totals))totals[k]+=e[k];
   for(const k of ["booked","seats","departures"])day[k]+=e[k];
   (byDeparture[r.departure]??={})[x.direction]={marketShare:e.requests,booked:e.booked,seats:e.seats};
  }
  days.push(day);
 }
 return {...totals,days:days.sort((a,b)=>a.at-b.at||a.direction.localeCompare(b.direction)),byDeparture,loadFactor:totals.seats?totals.booked/totals.seats:0};
}
// Bounded existing-fleet alternatives: all allowed types and all installed
// cabins, shared return STD uses the slowest outbound + spoke service. Check
// each dated rotation with its own type-specific return block and hub service.
export function mixedFleetWeek(profile,source,models,hub,spoke,market,reverseMarket,now,{weekly=null,daily=null,departureMinute=540,fleetLimit=Infinity,fares,reverseFares}={}){
 if(!models.length)return null;
 const start=market[0].at,cycles=models.map(m=>({modelId:m.id,...routeCycle(profile,hub,spoke,m)}));
 const returnOffset=Math.max(...cycles.map(c=>c.returnOffset)),cycleMinutes=returnOffset+Math.max(...cycles.map(c=>c.back+c.hub));
 // Fastest cycle generates candidate masks without excluding a feasible mixed
 // fleet; actual dated coverage always uses each type's complete interval.
 const shortest=returnOffset+Math.min(...cycles.map(c=>c.back+c.hub));
 const patterns=weeklyRoutePatterns({returnOffset,cycleMinutes:shortest},market,reverseMarket,{weekly,daily,departureMinute,maxFleet:Infinity,varyDaily:true});
 const pools=typePools(profile,source,models,hub.id,now,now+WEEK+cycleMinutes*MIN);
 const plans=[];
 for(const pattern of patterns){
  if(!pattern.weekly)continue;
  const base=patternDateRows(pattern,start);
  // Try preferred STD and bounded same-day common shifts. Return day follows STD.
  const shiftSet=new Set([0,...Array.from({length:23},(_,i)=>[i+1,-i-1]).flat().map(x=>x*60)]);
  // Include exact readiness times; cap search to nearest distinct shifts.
  for(const p of pools)for(const w of p.windows)for(const r of base){const at=r.departure<now?r.departure+WEEK:r.departure;const delta=Math.ceil((w.start-at)/MIN);if(Math.abs(delta)<1440)shiftSet.add(delta);}
  const shifts=[...shiftSet].sort((a,b)=>Math.abs(a)-Math.abs(b)||a-b).slice(0,64);
  let best=null;
  for(const shift of shifts){
   if(pattern.starts.some(s=>Math.floor((s+shift)/1440)!==Math.floor(s/1440)))continue;
   const rows=base.map(r=>{let departure=r.departure+shift*MIN;if(departure<now)departure+=WEEK;const returnDeparture=departure+returnOffset*MIN;return {departure,returnDeparture,variants:cycles.map(c=>({modelId:c.modelId,ready:returnDeparture+Math.ceil(c.back+c.hub)*MIN,outboundBlock:c.out,inboundBlock:c.back}))};});
   const checked=assignTypeRotations(rows,pools,{fleetLimit});
   if(!best||checked.covered>best.covered)best={...checked,shift};
   if(checked.covered===rows.length){
    const scored=assignTypeRotations(rows,pools,{fleetLimit,score:demandRotationScore(profile,rows,hub,spoke,fares,reverseFares)});
    const baselineEconomy=mixedRotationEconomy(profile,checked.rows,hub,spoke,fares,reverseFares);
    const scoredEconomy=scored.covered===rows.length?mixedRotationEconomy(profile,scored.rows,hub,spoke,fares,reverseFares):null;
    best=scoredEconomy&&scoredEconomy.net>baselineEconomy.net?{...scored,shift,economy:scoredEconomy}:{...checked,shift,economy:baselineEconomy};break;
   }
  }
  if(best?.covered===pattern.weekly){const economy=best.economy??mixedRotationEconomy(profile,best.rows,hub,spoke,fares,reverseFares);plans.push({...best,economy,weekly:pattern.weekly,projected:!!source.projected,modelIds:models.filter(m=>best.counts[m.id]>0).map(m=>m.id)});}
 }
 return plans.sort((a,b)=>b.economy.net-a.economy.net||b.economy.booked-a.economy.booked||a.aircraftUsed-b.aircraftUsed||a.weekly-b.weekly)[0]??null;
}
