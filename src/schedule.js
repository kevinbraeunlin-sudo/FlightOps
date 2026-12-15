import {validateFares} from "./ticketFares.js";
import {validateOperationsMode,validateOperationsRoute,effectiveOperations} from "./operations.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {learnedBlockMinutes} from "./blockHistory.js";
import {getAircraft} from "./aircraft.js";
import {validateHomebase} from "./homebase.js";
import {fixedMinutes,validateZone} from "./timezone.js";
export const MAX_SCHEDULES=1000;
export const WEEKDAYS=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const DAY=86400000,MIN=60000,rad=Math.PI/180;
export function airportCode(a){return a.icao||a.ident;}
export function normalizeFlightNumber(v){
 if(typeof v!=="string")throw Error("Enter a flight number");
 const m=/^(\d{1,4})([A-Z]?)$/.exec(v.trim().toUpperCase());
 if(!m||Number(m[1])===0)throw Error("Flight number must be 1–9999 with optional letter suffix");
 return String(Number(m[1]))+m[2];
}
export function distanceNm(a,b){
 const dlat=(b.lat-a.lat)*rad,dlon=(b.lng-a.lng)*rad;
 const h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;
 return 3440.065*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
export function estimatedBlockMinutes(distance,models){
 const speeds=models.map(id=>{const a=getAircraft(id);if(!a)return 0;return a.id==="dash-8-q400"?300:Number.isFinite(a.cruiseMach)?a.cruiseMach*573:a.role==="regional"?430:460;}).filter(n=>n>0);
 const speed=speeds.length?Math.min(...speeds):450;
 // Great circle + 5% distance allowance, taxi/climb/descent allowance.
 return Math.max(30,Math.ceil((distance*1.05/speed*60+35)/5)*5);
}
export function scheduleZone(r,airport=r.origin){return r.timeBasis==="utc"?"UTC":airport.zone;}
export function validateSchedule(raw){
 if(!raw||!Number.isSafeInteger(raw.id)||raw.id<=0||typeof raw.enabled!=="boolean")throw Error("Invalid schedule identity");
 const origin=validateHomebase(raw.origin),destination=validateHomebase(raw.destination);
 if(!origin||!destination||origin.id===destination.id)throw Error("Select different departure and arrival airports");
 if(!origin.zone||!destination.zone)throw Error("Both airports require known time zones");
 const flightNumber=normalizeFlightNumber(raw.flightNumber);
 const timeBasis=raw.timeBasis??"local";if(!["local","utc"].includes(timeBasis))throw Error("Invalid schedule time basis");
 if(typeof raw.departure!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.departure))throw Error("Invalid departure time");
 if(!Array.isArray(raw.days)||!raw.days.length||raw.days.length>7||raw.days.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(raw.days).size!==raw.days.length)throw Error("Choose at least one valid weekday");
 if(!Array.isArray(raw.modelIds)||!raw.modelIds.length||raw.modelIds.length>100||new Set(raw.modelIds).size!==raw.modelIds.length||raw.modelIds.some(id=>!getAircraft(id)?.marketEligible))throw Error("Choose one or more eligible aircraft types");
 const weekdayTypes=raw.weekdayTypes??{};
 if(typeof weekdayTypes!=="object"||Array.isArray(weekdayTypes)||Object.entries(weekdayTypes).some(([d,id])=>!/^[0-6]$/.test(d)||!raw.days.includes(Number(d))||!raw.modelIds.includes(id)))throw Error("Choose a permitted aircraft type for each configured weekday");
 const motionMode=raw.motionMode??"legacy";if(!["legacy","performance"].includes(motionMode))throw Error("Invalid flight motion mode");
 const manual=raw.blockMinutes??null;
 if(manual!==null&&(!Number.isInteger(manual)||manual<15||manual>1800))throw Error("Block time must be 15–1800 minutes");
 const operationsMode=raw.operationsMode==null?null:validateOperationsMode(raw.operationsMode);
 const predecessorId=raw.predecessorId??null;
 if(predecessorId!==null&&(!Number.isSafeInteger(predecessorId)||predecessorId<=0||predecessorId===raw.id))throw Error("Invalid preceding flight");
 const rotationTurnaroundMinutes=raw.rotationTurnaroundMinutes??null;
 if(rotationTurnaroundMinutes!==null&&(!Number.isInteger(rotationTurnaroundMinutes)||rotationTurnaroundMinutes<0||rotationTurnaroundMinutes>1440))throw Error("Planned turnaround must be 0–1440 minutes");
 const returnOfId=raw.returnOfId??null;
 if(returnOfId!==null&&(!Number.isSafeInteger(returnOfId)||returnOfId<=0||returnOfId===raw.id))throw Error("Invalid outbound flight link");
 if(returnOfId!==null&&Object.keys(weekdayTypes).length)throw Error("Return aircraft type follows the linked outbound flight");
 if(raw.configuredAt!=null&&(!Number.isSafeInteger(raw.configuredAt)||raw.configuredAt<Date.UTC(2000,0,1)||raw.configuredAt>Date.UTC(2100,0,3)))throw Error("Invalid schedule configuration time");
 const gateNames={};for(const k of ["departureGateProfile","arrivalGateProfile"]){const v=raw[k];if(v!=null&&v!==""){if(typeof v!=="string"||!v.trim()||v.length>60)throw Error("Invalid gate profile name");gateNames[k]=v.trim();}}
 const gateSelections={};
 for(const [idsKey,nameKey] of [["departureStandIds","departureGateProfile"],["arrivalStandIds","arrivalGateProfile"]]){
  const ids=raw[idsKey];if(ids==null)continue;
  if(!Array.isArray(ids)||ids.length>2000||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!/^(node|way)\/[1-9][0-9]{0,15}$/.test(id)))throw Error("Invalid flight stand selection");
  if(ids.length){if(gateNames[nameKey])throw Error("Choose either individual gates or a saved group");gateSelections[idsKey]=[...ids];}
 }
 if(raw.arrivalGateRestricted!=null&&typeof raw.arrivalGateRestricted!=="boolean")throw Error("Invalid arrival gate restriction");
 if(raw.arrivalGateRestricted===true&&!gateNames.arrivalGateProfile&&!gateSelections.arrivalStandIds?.length)throw Error("Select at least one arrival gate or group for a restricted arrival");
 return {id:raw.id,...(raw.arrivalGateRestricted===true?{arrivalGateRestricted:true}:{}),...(raw.fares!=null?{fares:validateFares(raw.fares)}:{}),...gateNames,...gateSelections,...(raw.configuredAt!=null?{configuredAt:raw.configuredAt}:{}),operationsMode,predecessorId,...(raw.motionMode!=null?{motionMode}:{}),...(timeBasis==="utc"?{timeBasis}:{}),...(rotationTurnaroundMinutes!==null?{rotationTurnaroundMinutes}:{}),...(returnOfId!==null?{returnOfId}:{}),...(Object.keys(weekdayTypes).length?{weekdayTypes}:{}),origin,destination,originAirportId:origin.id,destinationAirportId:destination.id,flightNumber,departure:raw.departure,days:[...raw.days].sort((a,b)=>a-b),modelIds:[...raw.modelIds],blockMinutes:manual,enabled:raw.enabled};
}
export function validateSchedules(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>MAX_SCHEDULES)throw Error("Invalid schedule list");
 const ids=new Set(),slots=new Set();
 const list=value.map(raw=>{const r=validateSchedule(raw);if(ids.has(r.id))throw Error("Duplicate schedule ID");ids.add(r.id);
 if(r.enabled)for(const d of r.days){const key=r.flightNumber+":"+d;if(slots.has(key))throw Error("Flight number already scheduled on a selected weekday");slots.add(key);}
 return r;});
 const byId=new Map(list.map(r=>[r.id,r])),successors=new Set();
 for(const r of list){if(r.predecessorId===null)continue;const prev=byId.get(r.predecessorId);
 if(!prev||prev.destinationAirportId!==r.originAirportId)throw Error("Chain leg must depart from its preceding flight's arrival airport");
 if(successors.has(prev.id))throw Error("A chain flight can have only one following leg");
 successors.add(prev.id);const seen=new Set([r.id]);let current=prev;
 while(current){if(seen.has(current.id))throw Error("Circular flight chain");seen.add(current.id);current=byId.get(current.predecessorId);}
 }return list;
}
export function saveSchedule(profile,action,revision,now=Date.now()){
 const list=validateSchedules(profile.routes),edit=action.route?.id;
 if(edit!=null&&!list.some(r=>r.id===edit))throw Error("Schedule not found");
 if(edit==null&&list.length>=MAX_SCHEDULES)throw Error("Schedule limit reached");
 const id=edit??Math.max(revision,...list.map(r=>r.id),0)+1;
 const r=validateOperationsRoute(profile,validateSchedule({...action.route,id,configuredAt:now}));
 let result=edit==null?[...list,r]:list.map(x=>x.id===id?r:x);
 if(action.returnRoute){
  if(effectiveOperations(profile,r)!=="hub"||r.returnOfId!=null)throw Error("A hub outbound rotation is required");
  const linked=list.filter(x=>x.returnOfId===id);
  if(edit!=null&&(linked.length!==1||action.returnRoute.id!==linked[0].id))throw Error("Linked return flight not found");
  if(edit==null&&result.length>=MAX_SCHEDULES)throw Error("Schedule limit reached");
  const ret=validateOperationsRoute(profile,validateSchedule({...action.returnRoute,id:edit==null?id+1:linked[0].id,returnOfId:id,configuredAt:now}));
  if(ret.enabled)validateReturnTiming(profile,r,ret,now);
  result=edit==null?[...result,ret]:result.map(x=>x.id===ret.id?ret:x);
 }
 result=validateSchedules(result);
 for(const ret of result.filter(x=>x.returnOfId===id||x.id===id&&x.returnOfId!=null)){
  const prev=result.find(x=>x.id===ret.returnOfId);
  if(!prev)throw Error("Outbound flight not found");
  if(ret.enabled)validateReturnTiming(profile,prev,ret,now);
 }
 return {...profile,routes:result};
}
export function removeSchedule(profile,action){
 const list=validateSchedules(profile.routes);
 if(action.confirmed!==true||!list.some(r=>r.id===action.id))throw Error("Confirm a valid schedule deletion");
 if(action.rotation===true){const ids=new Set([action.id,...list.filter(r=>r.returnOfId===action.id).map(r=>r.id)]);if(ids.size!==2||list.find(r=>r.id===action.id)?.returnOfId!=null)throw Error("Select an outbound rotation");if(list.some(r=>!ids.has(r.id)&&(ids.has(r.predecessorId)||ids.has(r.returnOfId))))throw Error("Unlink the following flight first");return {...profile,routes:list.filter(r=>!ids.has(r.id)),...(profile.airportPreferences?{airportPreferences:profile.airportPreferences.map(p=>({...p,taxiRoutes:p.taxiRoutes.filter(t=>!ids.has(t.routeId))}))}:{})};}
 if(list.some(r=>r.predecessorId===action.id))throw Error("Unlink or delete the following chain leg first");
 if(list.some(r=>r.returnOfId===action.id))throw Error("Delete the linked return flight first");
 return {...profile,routes:list.filter(r=>r.id!==action.id),...(profile.airportPreferences?{airportPreferences:profile.airportPreferences.map(p=>({...p,taxiRoutes:p.taxiRoutes.filter(t=>t.routeId!==action.id)}))}:{})};
}
export function blockTimePrediction(origin,destination,modelIds,history=[]){
 const distance=distanceNm(origin,destination);
 const ids=modelIds.length?modelIds:[null];
 const values=ids.map(id=>{const learned=id?learnedBlockMinutes(history,origin.id,destination.id,id):null;return learned?{...learned,learned:true}:{minutes:estimatedBlockMinutes(distance,id?[id]:[]),samples:0,source:"estimate",learned:false};});
 const learned=values.filter(x=>x.learned).length;
 return {minutes:Math.max(...values.map(x=>x.minutes)),source:learned===0?"estimate":learned===values.length?"learned":"mixed",samples:values.reduce((sum,x)=>sum+x.samples,0)};
}
export function scheduleMetrics(r,fleet=[],history=[]){
 const distance=distanceNm(r.origin,r.destination),prediction=blockTimePrediction(r.origin,r.destination,r.modelIds,history),estimated=prediction.minutes;
 const owned=new Set(fleet.map(a=>a.modelId)),warnings=[];
 if(!r.modelIds.some(id=>owned.has(id)))warnings.push("No compatible aircraft owned yet.");
 for(const id of r.modelIds){const a=getAircraft(id);if(!a)continue;if(a.rangeNm==null)warnings.push(a.name+": range not verified.");else if(distance>a.rangeNm)warnings.push(a.name+": distance exceeds published reference range.");}
 if(r.blockMinutes!==null&&r.blockMinutes<estimated*.75)warnings.push("Manual block time is unusually short compared with estimate.");
 return {distance,estimated,blockMinutes:r.blockMinutes??estimated,source:r.blockMinutes!==null?"custom":prediction.source,samples:prediction.samples,warnings};
}
const formatters=new Map();
export function scheduleLocalParts(ms,zone){
 const fixed=fixedMinutes(zone);
 if(fixed!==null){const d=new Date(ms+fixed*MIN);return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),hour:d.getUTCHours(),minute:d.getUTCMinutes()};}
 let fmt=formatters.get(zone);if(!fmt){validateZone(zone);fmt=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});formatters.set(zone,fmt);}
 const p={};for(const item of fmt.formatToParts(ms))if(item.type!=="literal")p[item.type]=Number(item.value);
 if(p.hour===24)p.hour=0;return p;
}
const localEpoch=p=>Date.UTC(p.year,p.month-1,p.day,p.hour||0,p.minute||0);
export function localDepartureUtc(year,month,day,time,zone){
 const [hour,minute]=time.split(":").map(Number),target=Date.UTC(year,month-1,day,hour,minute);
 const offsets=new Set();
 for(const h of [-36,-24,-12,0,12,24,36]){const sample=target+h*3600000;offsets.add(localEpoch(scheduleLocalParts(sample,zone))-sample);}
 const matches=[...offsets].map(o=>target-o).filter(ms=>localEpoch(scheduleLocalParts(ms,zone))===target).sort((a,b)=>a-b);
 return matches[0]??null; // DST gap: skip; repeated local time: first occurrence.
}
export function nextOccurrence(r,now,history=[]){
 if(!r.enabled)return null;
 const p=scheduleLocalParts(now,scheduleZone(r)),day0=Date.UTC(p.year,p.month-1,p.day);
 for(let i=0;i<15;i++){const d=new Date(day0+i*DAY),weekday=(d.getUTCDay()+6)%7;if(!r.days.includes(weekday))continue;
 const departure=localDepartureUtc(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate(),r.departure,scheduleZone(r));
 if(departure===null||departure<now)continue;
 const arrival=departure+scheduleMetrics(r,[],history).blockMinutes*MIN;
 const ap=scheduleLocalParts(arrival,scheduleZone(r,r.destination));
 const dayOffset=Math.round((Date.UTC(ap.year,ap.month-1,ap.day)-d.getTime())/DAY);
 return {departure,arrival,dayOffset};
 }return null;
}
// Explicit migration preserves the next occurrence and shifts weekdays at UTC midnight.
// Legacy local schedules remain unchanged until the edited draft is saved.
export function convertScheduleToUtc(r,now,history=[]){
 if(r.timeBasis==="utc")return {...r};
 const n=nextOccurrence({...r,enabled:true},Math.floor(now/MIN)*MIN,history);if(!n)throw Error("No occurrence available to convert");
 const l=scheduleLocalParts(n.departure,r.origin.zone),u=scheduleLocalParts(n.departure,"UTC"),shift=Math.round((Date.UTC(u.year,u.month-1,u.day)-Date.UTC(l.year,l.month-1,l.day))/DAY);
 return {...r,timeBasis:"utc",departure:String(u.hour).padStart(2,"0")+":"+String(u.minute).padStart(2,"0"),days:r.days.map(d=>((d+shift)%7+7)%7).sort((a,b)=>a-b),...(r.weekdayTypes?{weekdayTypes:Object.fromEntries(Object.entries(r.weekdayTypes).map(([d,id])=>[((Number(d)+shift)%7+7)%7,id]))}:{})};
}
export function activeNetwork(profile){
 const airports=new Map(),pairs=new Map();
 if(profile.homebase)airports.set(profile.homebase.id,profile.homebase);
 for(const r of profile.routes||[]){if(!r.enabled)continue;airports.set(r.origin.id,r.origin);airports.set(r.destination.id,r.destination);
 const key=[r.origin.id,r.destination.id].sort((a,b)=>a-b).join(":");
 if(!pairs.has(key))pairs.set(key,{key,origin:r.origin,destination:r.destination,count:0,weekly:0});
 const pair=pairs.get(key);pair.count++;pair.weekly+=r.days.length;
 }
 return {airports:[...airports.values()],pairs:[...pairs.values()]};
}
const vec=a=>[Math.cos(a.lat*rad)*Math.cos(a.lng*rad),Math.cos(a.lat*rad)*Math.sin(a.lng*rad),Math.sin(a.lat*rad)];
// Sample a great-circle arc, splitting the antimeridian so flat maps never
// draw a spurious line across the entire world.
export function routeSegments(a,b){
 const x=vec(a),y=vec(b),dot=Math.max(-1,Math.min(1,x.reduce((s,n,i)=>s+n*y[i],0))),angle=Math.acos(dot);
 const steps=Math.max(2,Math.min(96,Math.ceil(angle/rad/2))),sin=Math.sin(angle),points=[];
 for(let i=0;i<=steps;i++){const t=i/steps;let p;
 if(i===0)p=[a.lng,a.lat];else if(i===steps)p=[b.lng,b.lat];else if(Math.abs(sin)<1e-8){const delta=((b.lng-a.lng+540)%360)-180;p=[((a.lng+delta*t+540)%360)-180,a.lat+(b.lat-a.lat)*t];}
 else{const v=x.map((n,j)=>(n*Math.sin((1-t)*angle)+y[j]*Math.sin(t*angle))/sin);p=[Math.atan2(v[1],v[0])/rad,Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad];}
 points.push(p);}
 const segments=[[points[0]]];
 for(let i=1;i<points.length;i++){const prev=points[i-1],p=points[i],diff=p[0]-prev[0];if(Math.abs(diff)>180){const edge=diff>0?-180:180,unwrapped=p[0]+(diff>0?-360:360),ratio=(edge-prev[0])/(unwrapped-prev[0]),lat=prev[1]+(p[1]-prev[1])*ratio;segments.at(-1).push([edge,lat]);segments.push([[-edge,lat],p]);}else segments.at(-1).push(p);}
 return segments;
}
export function networkGeoJSON(profile){
 return {type:"FeatureCollection",features:activeNetwork(profile).pairs.map(p=>({type:"Feature",properties:{key:p.key,weekly:p.weekly},geometry:{type:"MultiLineString",coordinates:routeSegments(p.origin,p.destination)}}))};
}

export function nextFlightNumber(previous,routes=[]){
 const base=Number.parseInt(normalizeFlightNumber(previous),10),used=new Set(routes.map(r=>Number.parseInt(r.flightNumber,10)));
 for(let n=base+1;n<=9999;n++)if(!used.has(n))return String(n);
 return "";
}
export function addAllowedType(ids,id){return getAircraft(id)?.marketEligible&&!ids.includes(id)?[...ids,id]:ids;}
// The chosen aircraft owns its servicing allowance. A legacy shared
// planning value is NOT copied into every aircraft's actual service time.
export function routeTurnaroundMinutes(profile,route,modelId){
 return turnaroundPrediction(route.destination.id,[modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes;
}
export function rotationTypeTimings(profile,route,returnBlock=null){
 return route.modelIds.filter(id=>getAircraft(id)?.marketEligible).map(modelId=>{
  const minimum=routeTurnaroundMinutes(profile,route,modelId);
  const block=route.blockMinutes??blockTimePrediction(route.origin,route.destination,[modelId],profile.blockHistory||[]).minutes;
  const back=returnBlock??blockTimePrediction(route.destination,route.origin,[modelId],profile.blockHistory||[]).minutes;
  return {modelId,minimum,block,back,elapsed:block+minimum,roundtrip:block+minimum+back};
 });
}
function rotationElapsed(profile,r){
 const timings=rotationTypeTimings(profile,r);
 // Legacy manual timetable allowance remains readable, but does not
 // change the actual type-specific service duration.
 return Math.max(...timings.map(t=>t.block+(r.rotationTurnaroundMinutes??t.minimum)));
}
// Dated timetable pairing uses the same calendar convention as the rotation editor.
export function datedHubReturn(profile,outbound,ret,scheduled){
 if(!outbound.enabled||!ret.enabled||ret.returnOfId!==outbound.id||outbound.origin.id!==ret.destination.id||outbound.destination.id!==ret.origin.id)return null;
 const ready=scheduled+rotationElapsed(profile,outbound)*MIN;
 if(!Number.isFinite(ready))return null;
 const p=scheduleLocalParts(ready,scheduleZone(ret)),day=Date.UTC(p.year,p.month-1,p.day);
 if(!ret.days.includes((new Date(day).getUTCDay()+6)%7))return null;
 const at=localDepartureUtc(p.year,p.month,p.day,ret.departure,scheduleZone(ret));
 return at!=null&&at>scheduled&&!(ret.configuredAt>at)?at:null;
}
// Compare the return on the actual local calendar day when turnaround is complete.
export function validateReturnTiming(profile,previous,ret,now){
 if(previous.origin.id!==ret.destination.id||previous.destination.id!==ret.origin.id)throw Error("Return flight must reverse the outbound route");
 if(!previous.modelIds.every(id=>ret.modelIds.includes(id))||!ret.modelIds.every(id=>previous.modelIds.includes(id)))throw Error("Outbound and return must use the same allowed aircraft types");
 const history=profile.blockHistory||[],minimum=turnaroundPrediction(previous.destination.id,previous.modelIds,history,profile.groundProfiles||[]).minutes;
 const turn=previous.rotationTurnaroundMinutes??minimum;
 if(turn<minimum)throw Error("Planned turnaround requires at least "+minimum+" min");
 const next=nextOccurrence({...previous,enabled:true},Math.floor(now/MIN)*MIN,history);
 if(!next)throw Error("No outbound occurrence available");
 const ready=next.departure+rotationElapsed(profile,previous)*MIN,p=scheduleLocalParts(ready,scheduleZone(ret));
 const o=scheduleLocalParts(next.departure,scheduleZone(previous)),shift=Math.round((Date.UTC(p.year,p.month-1,p.day)-Date.UTC(o.year,o.month-1,o.day))/DAY);
 const expected=previous.days.map(d=>((d+shift)%7+7)%7).sort((a,b)=>a-b);
 if(expected.join(",")!==[...ret.days].sort((a,b)=>a-b).join(","))throw Error("Return operating days must match the outbound rotation after turnaround");
 const departure=localDepartureUtc(p.year,p.month,p.day,ret.departure,scheduleZone(ret));
 if(departure===null)throw Error("Return departure falls in a daylight-saving time gap");
 if(departure<ready)throw Error("Insufficient turnaround time — "+Math.ceil((ready-departure)/MIN)+" more min required. Earliest departure: "+String(p.hour).padStart(2,"0")+":"+String(p.minute).padStart(2,"0")+(ret.timeBasis==="utc"?" UTC.":" local."));
 return {departure,ready,arrival:departure+scheduleMetrics(ret,[],history).blockMinutes*MIN};
}
export function continuationDraft(profile,previous,kind,now,timeBasis=previous.timeBasis??"local"){
 const chain=kind==="chain",number=nextFlightNumber(previous.flightNumber,profile.routes||[]);
 const next=nextOccurrence({...previous,enabled:true},Math.floor(now/MIN)*MIN,profile.blockHistory||[]);
 let departure=previous.departure,days=[...previous.days];
 if(next){
  const ready=kind==="return"?next.departure+rotationElapsed(profile,previous)*MIN:next.arrival+turnaroundPrediction(previous.destination.id,previous.modelIds,profile.blockHistory||[],profile.groundProfiles||[]).minutes*MIN,p=scheduleLocalParts(ready,timeBasis==="utc"?"UTC":previous.destination.zone),o=scheduleLocalParts(next.departure,scheduleZone(previous));
  departure=String(p.hour).padStart(2,"0")+":"+String(p.minute).padStart(2,"0");
  const shift=Math.round((Date.UTC(p.year,p.month-1,p.day)-Date.UTC(o.year,o.month-1,o.day))/DAY);
  days=days.map(d=>((d+shift)%7+7)%7).sort((a,b)=>a-b);
 }
 const mode=effectiveOperations(profile,previous);
 return {origin:previous.destination,destination:chain?null:previous.origin,...(previous.motionMode!=null?{motionMode:previous.motionMode}:{}),...(timeBasis==="utc"?{timeBasis}:{}),flightNumber:number,departure,days,modelIds:[...previous.modelIds],blockMinutes:null,enabled:true,operationsMode:chain?(profile.operationsMode==="chain"?null:"chain"):(mode===profile.operationsMode?null:mode),predecessorId:chain?previous.id:null,...(!chain&&previous.id?{returnOfId:previous.id}:{})};
}

// A weekday requirement belongs to the outbound schedule's own time basis.
// Return legs inherit the dated outbound's requirement, never the return weekday.
export function requiredWeekdayType(route,scheduled){
 if(!route?.weekdayTypes||!Number.isFinite(scheduled))return null;
 const p=scheduleLocalParts(scheduled,scheduleZone(route)),day=(new Date(Date.UTC(p.year,p.month-1,p.day)).getUTCDay()+6)%7;
 return route.weekdayTypes[day]??null;
}
export function scheduleWeekday(route,scheduled){const p=scheduleLocalParts(scheduled,scheduleZone(route));return (new Date(Date.UTC(p.year,p.month-1,p.day)).getUTCDay()+6)%7;}
