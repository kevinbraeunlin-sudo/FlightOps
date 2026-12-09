// RD-02A shared simulation flight-plan contract; no real-world navigation use.
import {distance} from "./runwayPlanning.js";
export const FLIGHT_PLAN_VERSION=1,WAYPOINT_CAPTURE_NM=.25;
const phases=["departure","enroute","arrival","approach"];
const validPoint=p=>!!p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
const name=x=>typeof x==="string"&&x.trim().length>0&&x.length<=120;
const fail=msg=>{throw Error("Invalid flight plan: "+msg);};
const copy=x=>JSON.parse(JSON.stringify(x));
function restriction(x,alt){
 if(x==null)return null;
 const ref=alt?x.reference:x.unit,kind=x.kind;
 if(!(alt?["MSL","AGL","FL"]:["IAS","MACH"]).includes(ref)||!(alt?["at","above","below","window"]:["at","max","min","window"]).includes(kind))fail("constraint reference/type");
 const bounds=kind==="window"?[x.min,x.max]:[x.value],lo=alt?(ref==="MSL"?-1500:0):.01,hi=alt?(ref==="FL"?650:65000):(ref==="MACH"?1.5:700);
 if(!bounds.every(v=>Number.isFinite(v)&&v>=lo&&v<=hi)||kind==="window"&&x.min>x.max)fail("constraint bounds");
 return {kind,[alt?"reference":"unit"]:ref,...(kind==="window"?{min:x.min,max:x.max}:{value:x.value})};
}
export function validateFlightPlanVariant(v,route){
 if(!v||v.version!==FLIGHT_PLAN_VERSION||!name(v.id)||!name(v.revision)||!name(v.label))fail("version/id/revision/label");
 if(!route?.origin||!route?.destination||v.originId!==route.origin.id||v.destinationId!==route.destination.id||v.originId==null||v.destinationId==null||v.originId===v.destinationId)fail("directed airport pair");
 if(!Array.isArray(v.legs)||!v.legs.length||v.legs.length>1000)fail("leg count");
 if(v.enabled!=null&&typeof v.enabled!=="boolean")fail("enabled flag");
 const weight=v.weight??1;if(!Number.isFinite(weight)||weight<0||weight>100000)fail("weight");
 const modelIds=v.modelIds??[];if(!Array.isArray(modelIds)||!modelIds.every(name)||new Set(modelIds).size!==modelIds.length)fail("aircraft compatibility");
 const source=v.source??"manual";if(!["manual","synthetic","imported"].includes(source))fail("source");
 if(v.airac!=null&&(typeof v.airac!=="string"||!/^\d{4}$/.test(v.airac)))fail("AIRAC");
 const ids=new Set();let phase=-1;
 const legs=v.legs.map(l=>{
  if(!l||!name(l.id)||ids.has(l.id)||!name(l.fixIdent)||!phases.includes(l.phase)||phases.indexOf(l.phase)<phase)fail("ordered unique leg identity/phase");
  ids.add(l.id);phase=phases.indexOf(l.phase);
  if(!["DF","TF","RF","VECTOR","HOLD","DISCONTINUITY","OTHER"].includes(l.type))fail("leg type");
  if(l.point!=null&&!validPoint(l.point))fail("fix coordinates");
  const capture=l.capture??"radius";if(!["radius","fly-by","fly-over","none"].includes(capture))fail("capture mode");
  if(l.procedure!=null&&!name(l.procedure)||l.transition!=null&&!name(l.transition))fail("procedure metadata");
  return {id:l.id,fixIdent:l.fixIdent,phase:l.phase,type:l.type,point:l.point?{lat:l.point.lat,lng:l.point.lng}:null,capture,altitude:restriction(l.altitude,true),speed:restriction(l.speed,false),procedure:l.procedure??null,transition:l.transition??null};
 });
 return {version:FLIGHT_PLAN_VERSION,id:v.id,revision:v.revision,label:v.label,originId:v.originId,destinationId:v.destinationId,enabled:v.enabled!==false,weight,modelIds:[...modelIds],source,airac:v.airac??null,legs};
}
export function variantExecutionIssues(v){
 return v.legs.flatMap(l=>{
  const reasons=[];
  if(l.type!=="DF"||l.capture!=="radius"||!l.point)reasons.push("unsupported/unresolved path");
  if(l.altitude||l.speed)reasons.push("constraint execution pending");
  if(l.phase==="arrival"||l.phase==="approach"||l.procedure||l.transition)reasons.push("terminal procedure execution pending");
  return reasons.length?[{legId:l.id,reasons}]:[];
 });
}
function stableUnit(s){
 let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0)/4294967296;
}
export function selectFlightPlan(route,flightKey,modelId,at){
 if(!route||!name(flightKey)||!name(modelId)||!Number.isFinite(at))fail("selection context");
 const base={version:FLIGHT_PLAN_VERSION,flightKey,modelId,selectedAt:at};
 const direct=reason=>({...base,status:"Direct",reason,variant:null});
 if(route.flightPlanVariants==null||Array.isArray(route.flightPlanVariants)&&!route.flightPlanVariants.length)return direct("No variants configured");
 if(!Array.isArray(route.flightPlanVariants))fail("variant collection");
 const seen=new Set(),rejected=[],eligible=[];
 for(const raw of route.flightPlanVariants){
  let v;
  try{v=validateFlightPlanVariant(raw,route);}catch(e){rejected.push({id:String(raw?.id??"?"),reason:String(e.message)});continue;}
  if(seen.has(v.id))fail("duplicate variant ID");seen.add(v.id);
  if(!v.enabled||v.weight===0||v.modelIds.length&&!v.modelIds.includes(modelId)){rejected.push({id:v.id,reason:"Disabled, zero weight or incompatible aircraft"});continue;}
  const issues=variantExecutionIssues(v);
  if(issues.length){rejected.push({id:v.id,reason:"Execution not supported",issues});continue;}
  eligible.push(v);
 }
 eligible.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 if(!eligible.length)return route.allowDirectFallback===true?{...direct("Explicit direct fallback"),rejected}:{...base,status:"Blocked",reason:"No executable compatible variant",variant:null,rejected};
 const total=eligible.reduce((n,v)=>n+v.weight,0);let pick=stableUnit(flightKey)*total;
 let selected=eligible.at(-1);
 for(const v of eligible){pick-=v.weight;if(pick<0){selected=v;break;}}
 return {...base,status:"Selected",variant:copy(selected),rejected};
}
export function initWaypointProgress(selection){
 if(selection?.status==="Blocked")fail("blocked variant cannot be executed");
 if(selection?.status!=="Selected")return null;
 if(variantExecutionIssues(selection.variant).length)fail("unsupported selected path");
 return {version:FLIGHT_PLAN_VERSION,variantId:selection.variant.id,revision:selection.variant.revision,nextIndex:0,passed:[],legs:copy(selection.variant.legs)};
}
export const nextWaypoint=p=>p?.legs[p.nextIndex]??null;
export function advanceWaypointProgress(progress,pose,at){
 if(!progress)return null;
 const leg=nextWaypoint(progress);
 if(!leg||!validPoint(pose)||!Number.isFinite(at)||distance(pose,leg.point)>WAYPOINT_CAPTURE_NM)return progress;
 return {...progress,nextIndex:progress.nextIndex+1,passed:[...progress.passed,{legId:leg.id,at,position:{lat:pose.lat,lng:pose.lng}}]};
}
