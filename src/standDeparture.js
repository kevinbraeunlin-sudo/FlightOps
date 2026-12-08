// Versioned stand departure, simulation only. Reverse movement follows mapped two-way taxi edges.
import {getAircraft} from "./aircraft.js";
import {bearing,distance,interpolate} from "./runwayPlanning.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
const metres=(a,b)=>distance(a,b)*1852,delta=(a,b)=>(b-a+540)%360-180,turn=(a,b)=>Math.abs(delta(a,b)),coord=n=>({lat:n.lat,lng:n.lon});
export function pushbackSide(nose,heading){const d=delta(nose,heading);return Math.abs(d)<15||Math.abs(d)>165?"straight":d<0?"left":"right";}
export function mappedPushback(data,stand,routeNodes,runwayEnd,config,modelId=null){
 const origin=stand.nodeId,nodes=data.graph.nodes;
 if(!stand.accessPath?.length||routeNodes[0]!==origin||!nodes[routeNodes[1]])return null;
 const nose=bearing(stand.accessPath[0],stand.accessPath[1])+180;
 const required=config.directions.find(d=>d.runwayEnd===runwayEnd)?.side;
 const adj=new Map(),add=(a,b)=>{if(!adj.has(a))adj.set(a,[]);if(!adj.get(a).includes(b))adj.get(a).push(b);};
 for(const e of data.graph.edges){if(!["taxiway","taxilane"].includes(e.kind)||!["","no","0","false"].includes(String(e.oneway||"").toLowerCase())||!nodes[e.from]||!nodes[e.to])continue;add(e.from,e.to);add(e.to,e.from);}
 const runwayNodes=new Set(data.features.filter(f=>f.kind==="runway").flatMap(f=>f.nodeIds||[]));
 // Prefer a short aligned pushback; a mapped dead-end can require a longer tug reposition.
 // Never infer a missing link, use runway nodes, or reverse along one-way taxi edges.
 const reversePrefix=[...stand.accessPath];let index=0,spurM=0;
 const model=getAircraft(modelId),shortAllowed=(data.icao==="EDDS"||data.airportId===2222)&&Number.isFinite(model?.lengthM),minAlignment=shortAllowed?Math.min(45,model.lengthM/2+5):45;
 function findAt(index){
 const join=routeNodes[index],forward=routeNodes[index+1],j=coord(nodes[join]),out=bearing(j,coord(nodes[forward]));
 if(required&&pushbackSide(nose,out)!==required)return null;
 const forwardNodes=routeNodes.slice(index),forbidden=new Set(routeNodes.filter((_,i)=>i!==index));
 const options=(adj.get(join)||[]).filter(n=>!forbidden.has(n)&&!runwayNodes.has(n)).map(n=>({n,error:turn(bearing(coord(nodes[n]),j),out)})).filter(x=>x.error<=35).sort((a,b)=>a.error-b.error||a.n-b.n);
 for(const {n} of options){
  const branch=[j],seen=new Set([join]);let previous=join,current=n,left=45;
  const finish=()=>({reverse:[...reversePrefix,...branch.slice(1)],forward:[...branch.slice(1).reverse(),...forwardNodes.map(id=>coord(nodes[id]))],side:pushbackSide(nose,out)});
  for(let i=0;i<32;i++){
   if(seen.has(current)||forbidden.has(current)||runwayNodes.has(current))break;
   seen.add(current);const a=coord(nodes[previous]),b=coord(nodes[current]),m=metres(a,b);
   if(m<.05)break;
   if(m>=left){branch.push(interpolate(a,b,left/m));return finish();}
   branch.push(b);left-=m;
   const h=bearing(a,b),next=(adj.get(current)||[]).filter(k=>!seen.has(k)&&!forbidden.has(k)&&!runwayNodes.has(k)).map(k=>({k,error:turn(h,bearing(b,coord(nodes[k])))})).filter(x=>x.error<=25).sort((a,b)=>a.error-b.error||a.k-b.k)[0];
   if(!next){if(shortAllowed&&45-left>=minAlignment){const result=finish();try{buildStandDeparturePlan(result.forward,22.5,modelId,{mode:"pushback",side:result.side,reverse:result.reverse});return result;}catch{}}break;}previous=current;current=next.k;
  }
 }
 return null;
 }
 // Only a dead-end stand may require an extended mapped tug reposition.
 // Check each junction in order; no inferred link, runway, or one-way reverse.
 const extended=(adj.get(origin)||[]).length===1;
 for(;index<routeNodes.length-1&&index<=64;index++){
  const result=findAt(index);
  if(result){try{if(modelId)buildStandDeparturePlan(result.forward,22.5,modelId,{mode:"pushback",side:result.side,reverse:result.reverse});else buildSmoothGroundPlan(result.reverse,22.5,null,false,"reverse");return result;}catch{}}
  if(!extended)break;
  const n=routeNodes[index],next=routeNodes[index+1];if(!(adj.get(n)||[]).includes(next)||runwayNodes.has(n)||runwayNodes.has(next))break;
  const from=coord(nodes[n]),to=coord(nodes[next]),last=reversePrefix.length-1;
  if(turn(bearing(reversePrefix[last-1],reversePrefix[last]),bearing(from,to))>100)break;
  spurM+=metres(from,to);if(spurM>650)break;reversePrefix.push(to);
 }
 return null;
}
export function buildStandDeparturePlan(points,speedKt,modelId,departure,dynamicsVersion=0,hold=null){
 if(!departure||!["pushback","rollout"].includes(departure.mode))throw Error("Invalid stand departure mode");
 const forward=buildSmoothGroundPlan(points,speedKt,modelId,false,"forward",1,dynamicsVersion,hold);
 if(departure.mode==="rollout")return {forward,reverse:null,durationMs:forward.durationMs};
 if(!["left","right","straight"].includes(departure.side)||!Array.isArray(departure.reverse))throw Error("Invalid pushback snapshot");
 const reverse=buildSmoothGroundPlan(departure.reverse,speedKt,modelId,false,"reverse");
 const end=smoothGroundPosition(reverse,reverse.durationMs+1),start=smoothGroundPosition(forward,0);
 if(metres(end,start)>.1||turn(end.heading,start.heading)>2)throw Error("Pushback / taxi heading mismatch");
 if(reverse.durationMs+forward.durationMs>45*60000)throw Error("Departure ground time too long");
 return {forward,reverse,durationMs:reverse.durationMs+forward.durationMs};
}
export function standDeparturePosition(plan,ms){
 if(plan.reverse&&ms<plan.reverse.durationMs)return smoothGroundPosition(plan.reverse,ms);
 return smoothGroundPosition(plan.forward,ms-(plan.reverse?.durationMs||0));
}
