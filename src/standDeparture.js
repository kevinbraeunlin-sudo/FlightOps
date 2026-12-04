// Versioned stand departure, simulation only. Reverse movement follows mapped two-way taxi edges.
import {bearing,distance,interpolate} from "./runwayPlanning.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
const metres=(a,b)=>distance(a,b)*1852,delta=(a,b)=>(b-a+540)%360-180,turn=(a,b)=>Math.abs(delta(a,b)),coord=n=>({lat:n.lat,lng:n.lon});
export function pushbackSide(nose,heading){const d=delta(nose,heading);return Math.abs(d)<15||Math.abs(d)>165?"straight":d<0?"left":"right";}
export function mappedPushback(data,stand,routeNodes,runwayEnd,config){
 const join=stand.nodeId,forward=routeNodes[1],nodes=data.graph.nodes;
 if(!stand.accessPath?.length||routeNodes[0]!==join||!nodes[forward])return null;
 const j=coord(nodes[join]),out=bearing(j,coord(nodes[forward])),nose=bearing(stand.accessPath[0],stand.accessPath[1])+180;
 const required=config.directions.find(d=>d.runwayEnd===runwayEnd)?.side;
 if(required&&pushbackSide(nose,out)!==required)return null;
 const adj=new Map(),add=(a,b)=>{if(!adj.has(a))adj.set(a,[]);if(!adj.get(a).includes(b))adj.get(a).push(b);};
 for(const e of data.graph.edges){if(!["taxiway","taxilane"].includes(e.kind)||!["","no","0","false"].includes(String(e.oneway||"").toLowerCase())||!nodes[e.from]||!nodes[e.to])continue;add(e.from,e.to);add(e.to,e.from);}
 const runwayNodes=new Set(data.features.filter(f=>f.kind==="runway").flatMap(f=>f.nodeIds||[])),forbidden=new Set(routeNodes.slice(1));
 const options=(adj.get(join)||[]).filter(n=>!forbidden.has(n)&&!runwayNodes.has(n)).map(n=>({n,error:turn(bearing(coord(nodes[n]),j),out)})).filter(x=>x.error<=35).sort((a,b)=>a.error-b.error||a.n-b.n);
 for(const {n} of options){
  const branch=[j],seen=new Set([join]);let previous=join,current=n,left=45;
  for(let i=0;i<32;i++){
   if(seen.has(current)||forbidden.has(current)||runwayNodes.has(current))break;
   seen.add(current);const a=coord(nodes[previous]),b=coord(nodes[current]),m=metres(a,b);
   if(m<.05)break;
   if(m>=left){branch.push(interpolate(a,b,left/m));return {reverse:[...stand.accessPath,...branch.slice(1)],forward:[...branch.slice(1).reverse(),...routeNodes.map(id=>coord(nodes[id]))],side:pushbackSide(nose,out)};}
   branch.push(b);left-=m;
   const h=bearing(a,b),next=(adj.get(current)||[]).filter(k=>!seen.has(k)&&!forbidden.has(k)&&!runwayNodes.has(k)).map(k=>({k,error:turn(h,bearing(b,coord(nodes[k])))})).filter(x=>x.error<=25).sort((a,b)=>a.error-b.error||a.k-b.k)[0];
   if(!next)break;previous=current;current=next.k;
  }
 }
 return null;
}
export function buildStandDeparturePlan(points,speedKt,modelId,departure){
 if(!departure||!["pushback","rollout"].includes(departure.mode))throw Error("Invalid stand departure mode");
 const forward=buildSmoothGroundPlan(points,speedKt,modelId,false,"forward");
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
