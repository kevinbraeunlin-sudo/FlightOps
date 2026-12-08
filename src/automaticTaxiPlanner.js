import {stuttgart07Policy,stuttgart07PathAllowed} from "./eddsRunwayEntry.js";
import {standRoutingSource} from "./standLeadIn.js";
// Simulation preview using mapped nodes; not operational runway clearance.
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
import {bearing,distance} from "./runwayPlanning.js";
import {planGroundDeparture} from "./groundMovement.js";
const coord=p=>({lat:p.lat,lng:p.lon});
const angle=(a,b)=>Math.abs((b-a+540)%360-180);
export function runwayEnds(feature){return String(feature?.ref||"").toUpperCase().split(/[\s/;,]+/).filter(x=>/^(?:0[1-9]|[12][0-9]|3[0-6])[LCR]?$/.test(x));}
export function automaticTaxiPath(data,route,stand=null,profile=null,airportId=null){
 const rw=data.features.find(f=>f.id===route.runwayId&&f.kind==="runway"&&!f.area);
 if(!rw||!runwayEnds(rw).includes(route.runwayEnd)||rw.geometry?.length<2)throw Error("Choose a runway direction.");
 if(stand?.parkingVersion===2&&!stand.position)throw Error("This parking position has no unambiguous mapped lead-in.");
 let a=coord(rw.geometry[0]),b=coord(rw.geometry.at(-1)),h=bearing(a,b),want=Number(route.runwayEnd.slice(0,2))*10;
 if(angle(h,want)>90)[a,b]=[b,a];
 h=bearing(a,b);const len=distance(a,b);
 if(angle(h,want)>45||len<=0)throw Error("Runway direction cannot be resolved from mapped geometry.");
 // The typed departure preview must pass the same physical pushback and line-up checks as dispatch.
 if(route.direction==="departure"&&route.modelId&&stand?.parkingVersion===2&&profile){
  const runway={ident:route.runwayEnd,threshold:a,opposite:b,heading:h,lengthFt:len*6076.12};
  const plan=planGroundDeparture(data,profile,airportId,route.modelId,stand,runway,route);
  if(!plan)throw Error("Connected taxiways may exist, but no usable pushback and departure path was found for this aircraft type.");
  return {...plan.path,runwayNodeId:plan.runwayNodeId,score:plan.score,operational:true};
 }
 const policy=route.direction==="departure"?stuttgart07Policy(data,airportId,route.runwayEnd,stand):null;
 if(policy?.unavailable)throw Error("Stuttgart 07 K/Y mapped entry unavailable");
 const source=standRoutingSource(data,stand,route.direction);
 const runwayEdges=new Set(data.graph.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from+":"+e.to,e.to+":"+e.from]));
 for(const edge of policy?.blocked||[])runwayEdges.add(edge);
 const candidates=runwayConnections(data,rw.id).filter(n=>(!policy||n===policy.node)&&(route.runwayNodeId==null||route.runwayNodeId===n)).map(n=>({n,p:coord(data.graph.nodes[n])})).map(x=>({...x,from:distance(a,x.p),remaining:distance(x.p,b)})).filter(x=>route.direction==="arrival"||x.from<=Math.min(.25,len*.15)&&x.remaining>=len*.85&&x.remaining<=len+.015&&x.from+x.remaining-len<=.025).sort((a,b)=>route.direction==="departure"?a.from-b.from:b.from-a.from);
 let best=null,lastError=null;
 for(const x of candidates.slice(0,24)){
  try{
   const path=computeTaxiRoute(source,{...route,routeMode:"full",runwayNodeId:x.n,blockedNodeIds:rw.nodeIds.filter(n=>n!==x.n),blockedEdges:runwayEdges});
   if(route.direction==="departure"){
    if(!stuttgart07PathAllowed(policy,path))continue;
    const prev=coord(data.graph.nodes[path.nodes.at(-2)]);
    if(angle(bearing(prev,x.p),h)>105)continue;
   }
   const score=path.distanceM+(route.direction==="departure"?x.from*1852*3:0);
   if(!best||score<best.score)best={...path,runwayNodeId:x.n,score};
  }catch(e){lastError=e;}
 }
 if(!best)throw lastError||Error("No suitable connected runway entry / exit for this direction.");
 return best;
}
// Replace an existing via or insert a new via at the corresponding path position.
// All new paths are recomputed by the caller before accepting changes.
export function draggedTaxiVias(vias,edges,sourceIndex,target){
 const source=edges[sourceIndex]?.wayId;
 if(!source||source===target||vias.includes(target))return [...vias];
 const next=[...vias],existing=next.indexOf(source);
 if(existing>=0){next[existing]=target;return next;}
 const following=next.findIndex(id=>edges.findIndex(e=>e.wayId===id)>sourceIndex);
 next.splice(following<0?next.length:following,0,target);
 if(next.length>12)throw Error("Maximum 12 required taxiways.");
 return next;
}
export function nearestSegment(point,segments,maxDistance){
 let best=null,min=maxDistance;
 for(const s of segments){const [ax,ay]=s.a,[bx,by]=s.b,dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((point[0]-ax)*dx+(point[1]-ay)*dy)/Math.max(1e-12,dx*dx+dy*dy))),d=Math.hypot(point[0]-ax-t*dx,point[1]-ay-t*dy);if(d<min){min=d;best=s;}}
 return best;
}
