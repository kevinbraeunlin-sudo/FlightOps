import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog} from "../src/gatePlanning.js";
import {runwayConnections} from "../src/taxiRouting.js";
export function inspectInfrastructure(raw,a,key=raw?.code){
 const row={key,airportId:a.id,icao:a.icao||a.ident,runways:0,taxiEdges:0,locatedStands:0,connectedStands:0,status:"incomplete"};
 try{
  const d=normalizeStaticPack(raw,a,0);
  const runways=d.features.filter(f=>f.kind==="runway"&&!f.area),edges=d.graph.edges.filter(e=>["taxiway","taxilane"].includes(e.kind)),adj=new Map();
  row.runways=runways.length;row.taxiEdges=edges.length;
  row.rawParkingObjects=d.counts.parking_position??0;row.rawGateObjects=d.counts.gate??0;
  const connect=(from,to)=>{if(!adj.has(from))adj.set(from,[]);adj.get(from).push(to);};
  const rev=new Map(),reverse=(from,to)=>{if(!rev.has(to))rev.set(to,[]);rev.get(to).push(from);};
  for(const e of edges){const dir=String(e.oneway||"").toLowerCase();if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;if(dir!=="-1"){connect(e.from,e.to);reverse(e.from,e.to);}if(!["yes","1","true"].includes(dir)){connect(e.to,e.from);reverse(e.to,e.from);}}
  const starts=[...new Set(runways.flatMap(r=>runwayConnections(d,r.id)))];
  function visit(graph){const seen=new Set(starts),q=[...starts];for(let i=0;i<q.length;i++)for(const n of graph.get(q[i])||[])if(!seen.has(n)){seen.add(n);q.push(n);}return seen;}
  const incoming=visit(adj),outgoing=visit(rev),stands=standCatalog(d,a.icao||a.ident).filter(s=>s.position&&s.parkingVersion===2&&s.accessPath?.length);
  row.locatedStands=stands.length;
  row.connectedStands=stands.filter(s=>incoming.has(s.driveThrough?s.arrivalNodeId:s.nodeId)&&outgoing.has(s.nodeId)).length;
  row.status=row.runways&&row.taxiEdges&&row.connectedStands?"basic-connected":"incomplete";
  row.reason=!row.runways?"missing-runway":!row.taxiEdges?"missing-taxi-network":!row.rawParkingObjects?"missing-parking-source":!row.locatedStands?"unresolved-stand-geometry":!row.connectedStands?"disconnected-stands":null;
 }catch(e){row.status="invalid";row.reason=String(e.message||e).slice(0,200);}
 return row;
}
// No replacement may regress a known working category. A valid normalized
// pack must make a strictly measurable improvement; unchanged source is not repair.
export function improvesInfrastructure(old,next){
 if(next.status==="invalid")return false;
 if(!old||old.status==="invalid")return true;
 const fields=["runways","taxiEdges","locatedStands","connectedStands"];
 if(fields.some(k=>!Number.isFinite(next[k])||next[k]<(old[k]??0)))return false;
 return fields.some(k=>next[k]>(old[k]??0));
}
