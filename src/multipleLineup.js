import {lineupPairEligibility} from "./lineupGeometry.js";
import {AIRBUS_PROFILES} from "./airbusProfiles.js";
// Fictional lab reservation model, not an operational separation standard.
// All times seconds; offsets increase along the takeoff direction.
export const LAB_ENTRY_OFFSETS=Object.freeze({A1:0,A2:150,A3:300});
export const LAB_LINEUP_SECONDS=20,LAB_DISTANCE_NM=3,LAB_CLIMB_KT=180;
export function multipleLineupPlan(requests,{allowMultiple=true,arrivals=[]}={}){
 if(!Array.isArray(requests)||requests.length>1000||!Array.isArray(arrivals)||arrivals.length>1000)throw Error("Invalid requests");
 const ids=new Set(),windows=[...arrivals].sort((a,b)=>a.start-b.start);
 for(const a of windows)if(typeof a.runway!=="string"||!Number.isFinite(a.start)||!Number.isFinite(a.end)||a.start<0||a.end<=a.start)throw Error("Invalid arrival window");
 const sorted=requests.map(r=>{
  if(!Number.isSafeInteger(r.id)||r.id<=0||ids.has(r.id)||typeof r.runway!=="string"||!r.runway||!Number.isFinite(r.readyAt)||r.readyAt<0||!Number.isFinite(r.occupancySeconds)||r.occupancySeconds<=0||!Number.isFinite(r.offsetM)||r.offsetM<0)throw Error("Invalid line-up request");
  ids.add(r.id);return {...r};
 }).sort((a,b)=>a.readyAt-b.readyAt||a.id-b.id);
 const byRunway=new Map(),output=[];
 for(const r of sorted){
  const list=byRunway.get(r.runway)||[],prev=list.at(-1),older=list.at(-2);
  // Only an aircraft BEHIND the immediately preceding departure may
  // enter before it clears. At most two on the runway; no shared entry.
  const eligibility=prev?lineupPairEligibility(prev,r):null;
  const behind=allowMultiple&&eligibility?.allowed===true;
  let lineup=Math.max(r.readyAt,prev?(behind?Math.max(prev.lineup,older?.end??0):prev.end):0);
  // After simulated liftoff/clear event, model straight-line airborne distance.
  // This is a conservative lab delay from liftoff, not measured separation.
  const separation=prev?Math.max(10,LAB_DISTANCE_NM/LAB_CLIMB_KT*3600,prev.model==="A380"?180:prev.model==="A350-900"?120:0):0;
  let start=Math.max(lineup+LAB_LINEUP_SECONDS,prev?prev.end+separation:0),end=start+r.occupancySeconds;
  // Do not allow any runway presence across a known approach/landing window.
  for(const a of windows){
   if(a.runway!==r.runway||end<=a.start||lineup>=a.end)continue;
   lineup=a.end;start=Math.max(lineup+LAB_LINEUP_SECONDS,prev?prev.end+separation:0);end=start+r.occupancySeconds;
  }
  const row={...r,lineup,aligned:lineup+LAB_LINEUP_SECONDS,start,end,order:list.length+1,waitSeconds:start-r.readyAt,separationSeconds:separation,multiple:!!prev&&lineup<prev.end,lineupReason:prev&&!behind?(allowMultiple?eligibility.reason:"Multiple line-up disabled"):null};
  list.push(row);byRunway.set(r.runway,list);output.push(row);
 }
 return output;
}
export function multipleLineupFrame(plan,seconds,arrivals=[]){
 const at=Math.max(0,Number.isFinite(seconds)?seconds:0);
 const rows=plan.map(r=>({...r,status:at<r.readyAt?"Approaching":at<r.lineup?"Holding":at<r.aligned?"Line-up":at<r.start?"Line-up & wait":at<r.end?"Takeoff":"Departed",waited:Math.max(0,Math.min(at,r.start)-r.readyAt)}));
 const holding=rows.filter(r=>r.status==="Holding"),active=rows.filter(r=>r.status==="Takeoff"),lined=rows.filter(r=>r.status==="Line-up"||r.status==="Line-up & wait"),onRunway=[...active,...lined],landing=arrivals.filter(a=>at>=a.start&&at<a.end);
 let violations=0;
 for(const runway of new Set(onRunway.map(r=>r.runway))){
  const present=onRunway.filter(r=>r.runway===runway),rolling=active.filter(r=>r.runway===runway);
  if(present.length>2||rolling.length>1||landing.some(a=>a.runway===runway))violations++;
  if(rolling.some(r=>present.some(p=>p.id!==r.id&&!lineupPairEligibility(r,p).allowed)))violations++;
  if(present.some((r,i)=>present.slice(i+1).some(p=>!lineupPairEligibility(r.order<p.order?r:p,r.order<p.order?p:r).allowed)))violations++;
 }
 return {at,rows,holding,active,lined,onRunway,landing,departed:rows.filter(r=>r.status==="Departed").length,violations};
}
export const LINEUP_LAYOUTS=Object.freeze([
 {id:"spaced",label:"Spaced entries (fictional)",runway:"08L",entries:["A1","A2","A3"],description:"Verified synthetic turn paths, separate staging space."},
 {id:"munich",label:"Munich 08L · mapped entry points",runway:"08L",entries:["A1","A2","A3"],description:"OSM connection points 123/143/192m from mapped runway start. Actual swept line-up geometry not verified; multiple line-up blocked."},
 {id:"single",label:"Single entry (fictional)",runway:"07",entries:["A"],description:"Only one usable departure entry; hold short."},
 {id:"intersection",label:"Intersection entry (fictional A/B)",runway:"07",entries:["A","B"],description:"B is further down the runway. Example only, not actual Stuttgart geometry or declared distances."}
]);
const modelKeys={"A350-900":"a350-900","A320neo":"a320neo","A321neo":"a321neo","A318":"a318-100","A380":"a380-800"};
// Hypothetical performance distances for lab only, never published TORA.
const required={"A350-900":2500,"A320neo":1800,"A321neo":2200,"A318":1600,"A380":3000};
export function lineupLabInput(requests,layout="spaced"){
 const spec=LINEUP_LAYOUTS.find(x=>x.id===layout);if(!spec)throw Error("Unknown layout");
 const offsets=layout==="munich"?{A1:123,A2:143,A3:192}:layout==="single"?{A:0}:layout==="intersection"?{A:0,B:900}:LAB_ENTRY_OFFSETS;
 const rows=requests.map(r=>({...r}));
 if(rows.length>=2){const a=rows[0],b=rows[1];rows[0]={...b,id:a.id,entry:"A3",readyAt:0};rows[1]={...a,id:b.id,entry:"A1",readyAt:0};}
 return rows.map(r=>{
  const entry=layout==="single"?"A":layout==="intersection"?(r.entry==="A1"||required[r.model]>2100?"A":"B"):r.entry;
  const offsetM=offsets[entry],model=AIRBUS_PROFILES[modelKeys[r.model]],runwayLengthM=layout==="intersection"?3100:4000;
  const lineupGeometry={resource:"lab:"+layout+":"+spec.runway,verified:layout!=="munich",alignedM:offsetM,turnAxisM:[offsetM-25,offsetM],lengthM:model?.lengthM,spanM:model?.wingspanM,remainingM:runwayLengthM-offsetM,requiredM:required[r.model]};
  return {...r,runway:spec.runway,entry,eligible:layout==="single"||layout==="intersection"?[entry]:r.eligible,offsetM,lineupGeometry};
 });
}
export function runLineupGeometryChecks(requestFactory){
 return LINEUP_LAYOUTS.map(spec=>{
  const rows=lineupLabInput(requestFactory(6),spec.id),p=multipleLineupPlan(rows);
  const frames=p.flatMap(r=>[r.lineup,r.aligned,r.start,r.end]).map(t=>multipleLineupFrame(p,t));
  const maxOnRunway=Math.max(...frames.map(f=>f.onRunway.length)),violations=frames.reduce((n,f)=>n+f.violations,0),expected=spec.id==="spaced"||spec.id==="intersection"?2:1;
  return {id:spec.id,label:spec.label,maxOnRunway,violations,expected,passed:violations===0&&maxOnRunway===expected};
 });
}
export function runMultipleLineupChecks(requestFactory){
 return [6,24,100].map(count=>{
  const input=lineupLabInput(requestFactory(count)),arrivals=[{runway:"08L",start:230,end:310}],plan=multipleLineupPlan(input,{arrivals});
  const replay=JSON.stringify(plan)===JSON.stringify(multipleLineupPlan([...input].reverse(),{arrivals}));
  const end=Math.max(...plan.map(r=>r.end));let violations=0,maxOnRunway=0;
  for(const at of [...plan.flatMap(r=>[r.lineup,r.aligned,r.start,r.end]),...arrivals.flatMap(a=>[a.start,a.end])]){
   const f=multipleLineupFrame(plan,at,arrivals);violations+=f.violations;maxOnRunway=Math.max(maxOnRunway,f.onRunway.length);
  }
  const exclusive=plan.every((r,i)=>i===0||r.start>=plan[i-1].end+r.separationSeconds);
  const complete=multipleLineupFrame(plan,end,arrivals).departed===count;
  const noArrivalOverlap=plan.every(r=>arrivals.every(a=>a.runway!==r.runway||r.end<=a.start||r.lineup>=a.end));
  return {count,violations,maxOnRunway,replay,exclusive,complete,noArrivalOverlap,passed:!violations&&maxOnRunway===2&&replay&&exclusive&&complete&&noArrivalOverlap};
 });
}
