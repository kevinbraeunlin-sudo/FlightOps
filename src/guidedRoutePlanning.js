// Advisory route proposal, then explicit purchase and atomic schedule save.
// Reuse the production booking, timing and availability functions.
import {AIRCRAFT,getAircraft} from "./aircraft.js";
import {planningStandardCabin,hasAirlineCabin,sameCabin} from "./airlineCabins.js";
import {candidateRouteCabins} from "./routeCabinOptimization.js";
import {rankStandardAircraft} from "./routePlanning.js";
import {routeCycle,cyclicFleetRequirement} from "./weeklyRoutePatterns.js";
import {routeDailyDemand,demandDay} from "./passengerDemand.js";
import {classPoolAt,sumClasses} from "./routeClassDemand.js";
import {legEstimate,mixedRotationEconomy,typePools,assignTypeRotations} from "./typeRotationPlanning.js";
import {defaultOptions,orderQuote} from "./aircraftOrder.js";
import {distanceNm,saveSchedule,datedHubReturn} from "./schedule.js";
import {validateOwnedSchedule} from "./groundTiming.js";
import {suggestFlightNumber,routeGroupKey,openRoutePair} from "./routeGroups.js";
const MIN=60000,DAY=86400000,WEEK=7*DAY,WM=10080;
const mod=(n,m)=>(n%m+m)%m;
const clock=at=>new Date(at).toISOString().slice(11,16);
const weekday=at=>(new Date(at).getUTCDay()+6)%7;
const validDate=at=>Number.isSafeInteger(at)&&at>=Date.UTC(2000,0,1)&&at<=Date.UTC(2100,0,1)&&at%MIN===0;
export function isNewHubRoute(profile,a,b){
 return !!profile.homebase&&profile.operationsMode==="hub"&&a.id!==b.id&&[a.id,b.id].includes(profile.homebase.id)&&!(profile.routes||[]).some(r=>routeGroupKey(r)===routeGroupKey({origin:a,destination:b}));
}
// Evaluate each day's standard-cabin type economics independently of
// availability, including the actual return date. Existing standards are
// preferred for purchase; a route cabin is an alternative, not a refit.
export function guidedServiceModels(hub,spoke,models=AIRCRAFT){
 const nm=distanceNm(hub,spoke);
 return models.filter(m=>m.marketEligible&&m.role!=="cargo"&&m.maxPassengers>0&&Number.isSafeInteger(m.gamePriceUsd)&&Number.isFinite(m.rangeNm)&&m.rangeNm>=nm);
}
export function guidedProposal(profile,hub,spoke,now,{departureMinute=540,models=AIRCRAFT,modelId=null,dailyRotations=1}={}){
 if(!Number.isInteger(dailyRotations)||dailyRotations<1||dailyRotations>12||!Number.isInteger(departureMinute)||departureMinute<0||departureMinute>=1440)throw Error("Invalid daily service settings");
 const nm=distanceNm(hub,spoke),start=demandDay(now),owned=new Set((profile.fleet||[]).map(a=>a.modelId));
 const choices=guidedServiceModels(hub,spoke,models).filter(m=>!modelId||m.id===modelId).map(model=>({model,cycle:routeCycle(profile,hub,spoke,model),cabin:planningStandardCabin(profile,model)}));
 if(!choices.length)return null;
 const dailyCache=new Map(),demand=(from,to,at)=>{const k=from.id+":"+demandDay(at);if(!dailyCache.has(k))dailyCache.set(k,routeDailyDemand(profile,from,to,at));return dailyCache.get(k);};
 const rows=[];
 for(let day=0;day<7;day++)for(let slot=0;slot<dailyRotations;slot++){
  const minute=mod(departureMinute+Math.floor(slot*1440/dailyRotations),1440);
  let departure=start+day*DAY+minute*MIN;if(departure<=now)departure+=WEEK;
  const out=demand(hub,spoke,departure);
  const ranked=choices.flatMap(c=>{
   const returnDeparture=departure+c.cycle.returnOffset*MIN,back=demand(spoke,hub,returnDeparture),tail={id:1,modelId:c.model.id,cabin:c.cabin};
   const a=legEstimate(tail,hub,spoke,departure,c.cycle.out,null,classPoolAt(out.expectedByClass,slot,dailyRotations)),b=legEstimate(tail,spoke,hub,returnDeparture,c.cycle.back,null,classPoolAt(back.expectedByClass,slot,dailyRotations));
   return [{...c,modelId:c.model.id,owned:owned.has(c.model.id),returnDeparture,net:a.net+b.net,booked:a.booked+b.booked,seats:a.seats+b.seats,out,back,outBooked:a.booked,outSeats:a.seats}];
  });
  const pick=rankStandardAircraft(ranked)[0]??ranked.sort((a,b)=>b.net-a.net||b.booked-a.booked||a.modelId.localeCompare(b.modelId))[0];if(!pick)continue;
  rows.push({departure,returnDeparture:pick.returnDeparture,ready:departure+pick.cycle.cycleMinutes*MIN,modelId:pick.model.id,outboundBlock:pick.cycle.out,inboundBlock:pick.cycle.back,outDemand:pick.out.expected,backDemand:pick.back.expected,standardBooked:pick.booked,standardSeats:pick.seats,standardOutboundBooked:pick.outBooked,standardOutboundSeats:pick.outSeats});
 }
 if(!rows.length)return null;
 // Allocate each directional daily market once across ALL selected slots and
 // types. Return flights can fall on a different UTC date.
 const pools=new Map(),groups=new Map();
 for(const row of rows)for(const [direction,from,to,at] of [["out",hub,spoke,row.departure],["back",spoke,hub,row.returnDeparture]]){
  const key=direction+":"+demandDay(at),items=groups.get(key)||[];items.push({row,direction,from,to,at});groups.set(key,items);
 }
 for(const items of groups.values()){
  items.sort((a,b)=>a.at-b.at);const x=items[0],daily=demand(x.from,x.to,x.at);
  items.forEach((v,i)=>{const pool=classPoolAt(daily.expectedByClass,i,items.length);pools.set(v.direction+":"+v.row.departure,pool);});
 }
 const pool=(row,direction)=>pools.get(direction+":"+row.departure);
 const cabins={},virtual=[],forecastRows=[];
 // Optimize only the selected types, sharing one cabin across their dates.
 // Compare all candidate cabins using the same actual daily leg pools.
 for(const id of [...new Set(rows.map(r=>r.modelId))]){
  const c=choices.find(x=>x.model.id===id),selected=rows.filter(r=>r.modelId===id),standard=c.cabin;
  const markets=[{days:selected.map(r=>({at:r.departure,expected:sumClasses(pool(r,"out")),expectedByClass:pool(r,"out"),scheduled:1}))},{days:selected.map(r=>({at:r.returnDeparture,expected:sumClasses(pool(r,"back")),expectedByClass:pool(r,"back"),scheduled:1}))}];
  const options=candidateRouteCabins(c.model,standard,markets,nm,1);
  const score=cabin=>selected.reduce((s,r)=>s+legEstimate({id:1,modelId:id,cabin},hub,spoke,r.departure,r.outboundBlock,null,pool(r,"out")).net+legEstimate({id:1,modelId:id,cabin},spoke,hub,r.returnDeparture,r.inboundBlock,null,pool(r,"back")).net,0);
  const ranked=options.map(cabin=>({cabin,net:score(cabin)})).sort((a,b)=>b.net-a.net);
  const recommended=ranked[0]?.cabin??standard,standardNet=score(standard);
  const firstOption=ranked.find(x=>x.cabin.first.count>standard.first.count&&x.net>Math.max(0,standardNet))?.cabin??null;
  const keep=hasAirlineCabin(profile,id)||(profile.fleet||[]).some(a=>a.modelId===id&&a.cabin),planned=standard;
  cabins[id]={standard,hasStandard:keep,recommended,planned,firstOption:firstOption&&!sameCabin(firstOption,recommended)?firstOption:null};
  const aircraftId=virtual.length+1;virtual.push({id:aircraftId,modelId:id,cabin:planned});
  forecastRows.push(...selected.map(r=>({...r,aircraftId})));
 }
 const economy=mixedRotationEconomy({...profile,fleet:virtual},forecastRows,hub,spoke);
 for(const row of rows){const e=economy.byDeparture[row.departure];row.outDemand=e.out.marketShare;row.backDemand=e.back.marketShare;row.standardOutboundBooked=e.out.booked;row.standardOutboundSeats=e.out.seats;row.standardBooked=e.out.booked+e.back.booked;row.standardSeats=e.out.seats+e.back.seats;}
 return {rows:rows.sort((a,b)=>a.departure-b.departure),cabins,economy,departureMinute,dailyRotations,modelId};
}
// Exact dated windows; never pin a registration. Cart aircraft are separate
// hypothetical hub windows, not actual aircraft. Unknown availability does
// not justify a purchase except a structural fleet-count deficit.
export function guidedCoverage(profile,source,proposal,hub,now,queued=[]){
 const rows=proposal.rows.map(r=>{let shift=0;while(r.departure+shift<=now)shift+=WEEK;return {...r,departure:r.departure+shift,returnDeparture:r.returnDeparture+shift,ready:r.ready+shift,variants:[{modelId:r.modelId,ready:r.ready+shift,outboundBlock:r.outboundBlock,inboundBlock:r.inboundBlock}]};}).sort((a,b)=>a.departure-b.departure);
 const end=Math.max(now+WEEK,...rows.map(r=>r.ready)),ids=[...new Set(rows.map(r=>r.modelId))],models=ids.map(getAircraft),pools=typePools(profile,source,models,hub.id,now,end);
 const actual=assignTypeRotations(rows,pools);
 const virtualPools=pools.map(p=>{const added=queued.filter(q=>q.modelId===p.modelId);return {...p,matching:p.matching+added.length,windows:[...p.windows,...added.map((q,i)=>({id:-(queued.indexOf(q)+1),start:now,end}))]};});
 const projected=assignTypeRotations(rows,virtualPools,{score:(_r,c)=>Number(c.id>0)}),needs=[];
 for(const id of ids){
  const all=rows.filter(r=>r.modelId===id),cycle=Math.max(...all.map(r=>(r.ready-r.departure)/MIN));
  const starts=all.map(r=>mod(Math.floor(r.departure/MIN),WM));
  const required=cyclicFleetRequirement(starts,cycle),p=virtualPools.find(x=>x.modelId===id);
  const missing=projected.rows.filter(r=>r.variants[0].modelId===id&&r.status==="uncovered");
  const ends=[];for(const row of missing){const i=ends.findIndex(t=>t<=row.departure);if(i<0)ends.push(row.variants[0].ready);else ends[i]=row.variants[0].ready;}
  const quantity=Math.max(0,required-p.matching,ends.length);
  needs.push({modelId:id,required,owned:pools.find(x=>x.modelId===id).matching,queued:p.matching-pools.find(x=>x.modelId===id).matching,quantity,cabin:proposal.cabins[id].planned,recommended:proposal.cabins[id].recommended,firstOption:proposal.cabins[id].firstOption,estimatedPrice:orderQuote(getAircraft(id),proposal.cabins[id].planned,defaultOptions(id)).total*quantity});
 }
 return {rows,actual,projected,needs,quantity:needs.reduce((s,n)=>s+n.quantity,0),ready:actual.covered===rows.length&&needs.every(n=>n.required<=n.owned),unknown:projected.unknown};
}
// Convert exact UTC slots into recurring pairs. Multiple times or types
// on the same day become distinct flight numbers, never ambiguous pairs.
export function guidedSchedulePairs(profile,hub,spoke,rows){
 if(!isNewHubRoute(profile,hub,spoke)||!rows.length||rows.length>84)throw Error("Guided creation requires a new hub route");
 const grouped=new Map(),seen=new Set(),used=[...(profile.routes||[])];
 for(const row of rows){
  if(!validDate(row.departure)||!validDate(row.returnDeparture)||row.returnDeparture<=row.departure||!getAircraft(row.modelId)?.marketEligible)throw Error("Invalid proposed rotation");
  const d=weekday(row.departure),slot=d+":"+clock(row.departure);if(seen.has(slot))throw Error("Duplicate proposed departure");seen.add(slot);
  const key=[row.modelId,clock(row.departure),clock(row.returnDeparture),Math.floor(row.returnDeparture/DAY)-Math.floor(row.departure/DAY)].join("|");
  const g=grouped.get(key)||{modelId:row.modelId,departure:clock(row.departure),back:clock(row.returnDeparture),days:[],backDays:[],rows:[]};g.days.push(d);g.backDays.push(weekday(row.returnDeparture));g.rows.push(row);grouped.set(key,g);
 }
 const pairs=[];
 for(const g of grouped.values()){
  const number=suggestFlightNumber(used,true);if(!number)throw Error("No flight number available");
  const common={timeBasis:"utc",modelIds:[g.modelId],blockMinutes:null,enabled:true,operationsMode:"hub",predecessorId:null,motionMode:"performance"};
  const route={...common,origin:hub,destination:spoke,flightNumber:number,departure:g.departure,days:g.days.sort((a,b)=>a-b),weekdayTypes:Object.fromEntries(g.days.map(d=>[d,g.modelId]))};
  const returnRoute={...common,origin:spoke,destination:hub,flightNumber:String(Number(number)+1),departure:g.back,days:g.backDays.sort((a,b)=>a-b)};
  for(const row of g.rows)if(datedHubReturn(profile,{...route,id:1},{...returnRoute,returnOfId:1},row.departure)!==row.returnDeparture)throw Error("Turnaround estimate changed. Recalculate the route proposal.");
  pairs.push({route,returnRoute,firstReturn:Math.min(...g.rows.map(r=>r.returnDeparture))});used.push(route,returnRoute);
 }
 return pairs;
}
export function saveGuidedWeek(profile,action,revision,now){
 if(action.confirmed!==true||!Array.isArray(action.rows)||action.rows.some(r=>r.departure<=now||r.departure>=now+WEEK+MIN))throw Error("Confirm a current weekly route proposal");
 const pairs=guidedSchedulePairs(profile,action.hub,action.spoke,action.rows);
 let next=openRoutePair(profile,action.hub,action.spoke);
 for(const pair of pairs){validateOwnedSchedule(next,pair.route);validateOwnedSchedule(next,pair.returnRoute);next=saveSchedule(next,pair,revision,now);const id=next.routes.at(-1).id;next={...next,routes:next.routes.map(r=>r.id===id?{...r,configuredAt:pair.firstReturn}:r)};}
 return next;
}
export function assertGuidedAssignments(before,after,records,previous=[]){
 const old=new Set((before.routes||[]).map(r=>r.id)),ids=new Set(after.routes.filter(r=>!old.has(r.id)).map(r=>r.id));
 const missing=records.find(r=>ids.has(r.routeId)&&r.aircraftId==null);
 if(missing)throw Error("Flight "+missing.number+" has no confirmed aircraft in the current planning window. Recheck availability.");
 const key=r=>r.routeId+":"+r.scheduled,byKey=new Map(records.map(r=>[key(r),r]));
 for(const r of records.filter(r=>ids.has(r.routeId)&&r.hubReturnKey&&r.hubReturnKey!==key(r))){
  const back=byKey.get(r.hubReturnKey);if(back&&back.aircraftId!==r.aircraftId)throw Error("Linked return requires the same aircraft");
 }
 const lost=previous.find(r=>old.has(r.routeId)&&r.aircraftId!=null&&(!byKey.has(key(r))||byKey.get(key(r)).aircraftId==null));
 if(lost)throw Error("New route would leave existing flight "+lost.number+" without an aircraft. Recheck the proposal.");
}
