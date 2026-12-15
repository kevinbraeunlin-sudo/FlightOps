import {buildGroundGraph,INFRA_TYPES,INFRA_SCHEMA,queryRadius} from "./airportInfrastructure.js";
// Staging adapter only. Never publish or cache as an operational airport.
export function stageXpInfrastructure(source,airport,now=Date.now()){
 const code=source?.metadata?.icao_id||source?.metadata?.icao_code||source?.ident;
 if(source?.schema!==1||source.source!=="x-plane-apt.dat"||![1130,1200].includes(source.format)||code!==(airport.icao||airport.ident)||!Number.isSafeInteger(airport.id)||airport.id<=0||!Number.isFinite(airport.lat)||!Number.isFinite(airport.lng)||!Number.isFinite(now))throw Error("Invalid X-Plane airport identity");
 const nodes=new Map(),features=[];
 const point=c=>{if(!Array.isArray(c)||c.length!==2||!c.every(Number.isFinite)||Math.abs(c[0])>180||Math.abs(c[1])>90)throw Error("Invalid source coordinate");return {lat:c[1],lon:c[0]};};
 for(const n of source.nodes){if(!Number.isSafeInteger(n.id)||n.id<0||nodes.has(n.id))throw Error("Invalid source node");nodes.set(n.id,{id:nodes.size+1,p:point(n.coordinates)});}
 for(const [i,e] of source.edges.entries()){
  const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b||a===b||!["taxiway","runway"].includes(e.kind)||typeof e.oneway!=="boolean")throw Error("Invalid source edge");
  features.push({id:"xp-edge/"+i,kind:e.kind,ref:e.name||"",name:e.name||"",surface:"",area:false,geometry:[a.p,b.p],nodeIds:[a.id,b.id],oneway:e.oneway?"yes":"no",xpMaxCode:e.maxCode??null,xpZones:e.zones||[],xpSourceNodes:[e.from,e.to]});
 }
 for(const [i,s] of source.stands.entries())features.push({id:"xp-stand/"+i,kind:"parking_position",ref:s.name,name:s.name,geometry:[point(s.coordinates)],nodeIds:[],area:false,oneway:"",remote:s.kind!=="gate",xpHeading:s.headingTrue,xpMaxCode:s.maxCode??null,xpOperation:s.operation,xpAirlines:s.airlines||[],xpConnection:"unverified"});
 const counts=Object.fromEntries(INFRA_TYPES.map(k=>[k,features.filter(f=>f.kind===k).length]));
 return {schema:INFRA_SCHEMA,airportId:airport.id,code,lat:airport.lat,lng:airport.lng,radius:queryRadius(airport),coverage:"xp-staging",fetchedAt:now,source:"x-plane-apt.dat",sourceFormat:source.format,eligibleForProduction:false,features,counts,graph:buildGroundGraph(features),xpRunways:source.runways.map(r=>({...r,ends:r.ends.map(e=>({...e,position:point(e.coordinates)}))})),xpIssues:source.issues||[],blockers:["Unverified stand connections","Runway edge grouping and holding points not validated","Aircraft size and hotzone restrictions not enforced by legacy router","Persistent identity mapping not established"]};
}
