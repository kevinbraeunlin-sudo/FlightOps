import {countPerformance} from "./performanceDiagnostics.js";
// Versioned stand departure, simulation only. Reverse movement follows mapped two-way taxi edges.
import {getAircraft} from "./aircraft.js";
import {surfaceEdgeAllowed} from "./airportSurfacePolicy.js";
import {isMunichD3Stand} from "./standLeadIn.js";
import {bearing,distance,interpolate} from "./runwayPlanning.js";
import {buildSmoothGroundPlan,smoothGroundPosition,groundPrimitivePosition} from "./smoothGroundMotion.js";
import {TUG_SERVICE_WINDOW_MS,towEngagement,tugCouplingGeometry} from "./towTugPose.js";
import {gameTugForAircraft} from "./groundVehicles.js";
import {offset} from "./runwayPlanning.js";
const metres=(a,b)=>distance(a,b)*1852,delta=(a,b)=>(b-a+540)%360-180,turn=(a,b)=>Math.abs(delta(a,b)),coord=n=>({lat:n.lat,lng:n.lon});
export function pushbackSide(nose,heading){const d=delta(nose,heading);return Math.abs(d)<15||Math.abs(d)>165?"straight":d<0?"left":"right";}
// Additional straight alignment after a mapped junction, NOT total pushback
// length or a real-world clearance standard. Start with EDDF's compact apron.
export function compactPushbackEligible(data,modelId){
 const m=getAircraft(modelId);
 return String(data?.icao||data?.code||"").toUpperCase()==="EDDF"&&Number.isFinite(m?.wingspanM)&&m.wingspanM<36&&Number.isFinite(m.lengthM)&&m.lengthM>0;
}
export function mappedPushback(data,stand,routeNodes,runwayEnd,config,modelId=null){
 const origin=stand.nodeId,nodes=data.graph.nodes;
 if(!stand.accessPath?.length||routeNodes[0]!==origin||!nodes[routeNodes[1]]){countPerformance("push-invalid-start");return null;}
 const nose=bearing(stand.accessPath[0],stand.accessPath[1])+180;
 const required=config.directions.find(d=>d.runwayEnd===runwayEnd)?.side;
 const adj=new Map(),add=(a,b)=>{if(!adj.has(a))adj.set(a,[]);if(!adj.get(a).includes(b))adj.get(a).push(b);};
 for(const e of data.graph.edges){if(!["taxiway","taxilane"].includes(e.kind)||!["","no","0","false"].includes(String(e.oneway||"").toLowerCase())||!nodes[e.from]||!nodes[e.to])continue;const reverse={...e,from:e.to,to:e.from};if(!surfaceEdgeAllowed(data,e,modelId,"tow")||!surfaceEdgeAllowed(data,reverse,modelId,"tow"))continue;
 // A pushback continuation is also the first forward path after release.
 const mode=config.towGeometry?"tow":"taxi";if(surfaceEdgeAllowed(data,e,modelId,mode)&&surfaceEdgeAllowed(data,reverse,modelId,mode)){add(e.from,e.to);add(e.to,e.from);}}
 const runwayNodes=new Set(data.features.filter(f=>f.kind==="runway").flatMap(f=>f.nodeIds||[]));
 // Prefer a short aligned pushback; a mapped dead-end can require a longer tug reposition.
 // Never infer a missing link, use runway nodes, or reverse along one-way taxi edges.
 const reversePrefix=[...stand.accessPath];let index=0,spurM=0;
 const m=getAircraft(modelId),d3Compact=isMunichD3Stand(data,stand)&&Number.isFinite(m?.wingspanM)&&m.wingspanM<36&&Number.isFinite(m.lengthM)&&m.lengthM>0;
 // Preserve the usual 45m alignment first. On this reviewed apron only,
 // a Code C model may use a shorter mapped branch if the longer one fails.
 // MMMX: smaller aircraft may try shorter mapped alignment only after 45m fails.
 const mexicoCompact=String(data?.icao||data?.code||"").toUpperCase()==="MMMX"&&Number.isFinite(m?.wingspanM)&&m.wingspanM<36;
 const alignmentTargets=compactPushbackEligible(data,modelId)?[15,10,45]:d3Compact||mexicoCompact?[45,25,15]:[45];
 function findAt(index,alignmentM){
 const join=routeNodes[index],forward=routeNodes[index+1],j=coord(nodes[join]),out=bearing(j,coord(nodes[forward]));
 if(required&&pushbackSide(nose,out)!==required)return null;
 const forwardNodes=routeNodes.slice(index),forbidden=new Set(routeNodes.filter((_,i)=>i!==index));
 const options=(adj.get(join)||[]).filter(n=>!forbidden.has(n)&&!runwayNodes.has(n)).map(n=>({n,error:turn(bearing(coord(nodes[n]),j),out)})).filter(x=>x.error<=35).sort((a,b)=>a.error-b.error||a.n-b.n);
 countPerformance("push-join-attempt");countPerformance("push-aligned-branch-options",options.length);if(!options.length)countPerformance("push-no-aligned-branch");for(const {n} of options){
  const branch=[j],seen=new Set([join]);let previous=join,current=n,left=alignmentM;
  for(let i=0;i<32;i++){
   if(seen.has(current)||forbidden.has(current)||runwayNodes.has(current)){countPerformance("push-forbidden-node");break;}
   seen.add(current);const a=coord(nodes[previous]),b=coord(nodes[current]),m=metres(a,b);
   if(m<.05)break;
   if(m>=left){countPerformance("push-alignment-reached");branch.push(interpolate(a,b,left/m));const result={reverse:[...reversePrefix,...branch.slice(1)],forward:[...branch.slice(1).reverse(),...forwardNodes.map(id=>coord(nodes[id]))],side:pushbackSide(nose,out)};
    // Reject this candidate before returning, allowing the other mapped
    // branch to be tried. Do not mask an invalid physical transition.
    try{if(config.towGeometry){const r=buildSmoothGroundPlan(result.reverse,22.5,modelId,false,"reverse",1,1,null,true).parts.at(-1),f=buildSmoothGroundPlan(result.forward,22.5,modelId,false,"forward",1,1,null,true).parts[0],end=groundPrimitivePosition(r,r.length),start=groundPrimitivePosition(f,0);if(metres(end,start)>.1||turn(end.heading+180,start.heading)>2)throw Error("Pushback / tow heading mismatch");}else if(modelId)buildStandDeparturePlan(result.forward,22.5,modelId,{mode:"pushback",side:result.side,reverse:result.reverse});else buildSmoothGroundPlan(result.reverse,22.5,null,false,"reverse");return result;}catch(e){countPerformance("push-physical-exception:"+String(e?.message??e));break;}}
   branch.push(b);left-=m;
   const h=bearing(a,b),next=(adj.get(current)||[]).filter(k=>!seen.has(k)&&!forbidden.has(k)&&!runwayNodes.has(k)).map(k=>({k,error:turn(h,bearing(b,coord(nodes[k])))})).filter(x=>x.error<=25).sort((a,b)=>a.error-b.error||a.k-b.k)[0];
   if(!next){countPerformance("push-no-straight-continuation");break;}previous=current;current=next.k;
  }
 }
 return null;
 }
 // Only a dead-end stand may require an extended mapped tug reposition.
 // Check each junction in order; no inferred link, runway, or one-way reverse.
 const legacyGate67=data?.source!=="x-plane-apt.dat"&&data?.icao==="MMMX"&&modelId==="787-9"&&stand.id==="way/514065005"&&stand.label==="67"&&data.features.some(f=>f.id===stand.id&&f.kind==="parking_position"&&f.ref==="67");
 const extended=(adj.get(origin)||[]).length===1||legacyGate67;
 for(;index<routeNodes.length-1&&(config.towGeometry||index<=64);index++){
  for(const alignmentM of alignmentTargets){const result=findAt(index,alignmentM);
  if(result)return result;}
  if(!extended){countPerformance("push-not-dead-end");break;}
  const n=routeNodes[index],next=routeNodes[index+1];if(!(adj.get(n)||[]).includes(next)||runwayNodes.has(n)||runwayNodes.has(next))break;
  const from=coord(nodes[n]),to=coord(nodes[next]),last=reversePrefix.length-1;
  if(turn(bearing(reversePrefix[last-1],reversePrefix[last]),bearing(from,to))>100)break;
  spurM+=metres(from,to);if(!config.towGeometry&&spurM>650)break;reversePrefix.push(to);
 }
 return null;
}
export function buildStandDeparturePlan(points,speedKt,modelId,departure,dynamicsVersion=0,hold=null){
 if(!departure||!["pushback","rollout"].includes(departure.mode))throw Error("Invalid stand departure mode");
 const forward=buildSmoothGroundPlan(points,speedKt,modelId,false,"forward",1,dynamicsVersion,hold);
 if(departure.mode==="rollout")return {forward,reverse:null,durationMs:forward.durationMs};
 if(!["left","right","straight"].includes(departure.side)||!Array.isArray(departure.reverse))throw Error("Invalid pushback snapshot");
 const rawReverse=buildSmoothGroundPlan(departure.reverse,speedKt,modelId,false,"reverse");
 const reverse=departure.tugServiceVersion===1?withTugServiceStops(rawReverse):rawReverse;
 const end=smoothGroundPosition(reverse,reverse.durationMs+1),start=smoothGroundPosition(forward,0);
 if(metres(end,start)>.1||turn(end.heading,start.heading)>2)throw Error("Pushback / taxi heading mismatch");
 if(reverse.durationMs+forward.durationMs>45*60000)throw Error("Departure ground time too long");
 return {forward,reverse,modelId,durationMs:reverse.durationMs+forward.durationMs};
}
function withTugServiceStops(plan){
 const seconds=TUG_SERVICE_WINDOW_MS/1000,first=plan.segments[0],last=plan.segments.at(-1),end=last.end+seconds;
 const hold=(s,d,start)=>({...s,from:d,to:d,v0:0,v1:0,start,end:start+seconds,seconds,pivot:false});
 return {...plan,tugService:true,durationMs:plan.durationMs+2*TUG_SERVICE_WINDOW_MS,segments:[hold(first,first.from,0),...plan.segments.map(s=>({...s,start:s.start+seconds,end:s.end+seconds})),hold(last,last.to,end)]};
}
export function standDeparturePosition(plan,ms){
 if(plan.reverse&&ms<plan.reverse.durationMs){
  const p=smoothGroundPosition(plan.reverse,ms);
  if(!plan.reverse.tugService)return p;
  const duration=plan.reverse.durationMs,stage=ms<TUG_SERVICE_WINDOW_MS?"Coupling tug":ms>=duration-TUG_SERVICE_WINDOW_MS?"Disconnecting tug":"Pushback";
  const until=stage==="Coupling tug"?TUG_SERVICE_WINDOW_MS:duration;
  const model=getAircraft(plan.modelId),vehicle=gameTugForAircraft(model);
  let towTugHeading=p.heading;
  if(stage==="Pushback"&&model&&vehicle){
   const anchor=tugCouplingGeometry(model,vehicle).hitchM/1852;
   const a=smoothGroundPosition(plan.reverse,Math.max(TUG_SERVICE_WINDOW_MS,ms-250)),b=smoothGroundPosition(plan.reverse,Math.min(duration-TUG_SERVICE_WINDOW_MS,ms+250));
   const x=offset(a,a.heading,anchor),y=offset(b,b.heading,anchor);
   if(metres(x,y)>.01)towTugHeading=(p.heading+Math.max(-45,Math.min(45,delta(p.heading,bearing(x,y)+180)))+360)%360;
  }
  return {...p,phase:stage,towEngagement:towEngagement({stage,until},ms),towTugHeading};
 }
 return smoothGroundPosition(plan.forward,ms-(plan.reverse?.durationMs||0));
}
