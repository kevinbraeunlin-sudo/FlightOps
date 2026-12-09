// Audit published scheduled-service packs using the actual game normalizer.
// Connectivity is a baseline diagnostic, not full aircraft/clearance acceptance.
import {readFileSync,readdirSync,writeFileSync,renameSync} from "node:fs";
import {join} from "node:path";
import {buildAirportData,unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog} from "../src/gatePlanning.js";
import {runwayConnections} from "../src/taxiRouting.js";
const [csv,root]=process.argv.slice(2);
const airports=buildAirportData(readFileSync(csv,"utf8"),new Date().toISOString()).airports.map(unpackAirport);
const ids=new Map(airports.map(a=>[a.id,a])),codes=new Map();
for(const a of airports)for(const code of new Set([a.icao,a.ident,a.gps].filter(Boolean))){const list=codes.get(code)||[];list.push(a);codes.set(code,list);}
const rows=[];
for(const file of readdirSync(join(root,"packs")).filter(f=>f.endsWith(".json")).sort()){
 const key=file.slice(0,-5),matches=codes.get(key)||[],a=key.startsWith("OA-")?ids.get(Number(key.slice(3))):matches.length===1?matches[0]:null;
 if(!a?.scheduled)continue;
 const row={key,airportId:a.id,icao:a.icao||a.ident,runways:0,taxiEdges:0,locatedStands:0,connectedStands:0,status:"incomplete"};
 try{
  const raw=JSON.parse(readFileSync(join(root,"packs",file),"utf8")),d=normalizeStaticPack(raw,a,0);
  const runways=d.features.filter(f=>f.kind==="runway"&&!f.area),edges=d.graph.edges.filter(e=>["taxiway","taxilane"].includes(e.kind)),adj=new Map();
  row.runways=runways.length;row.taxiEdges=edges.length;
  const connect=(from,to)=>{if(!adj.has(from))adj.set(from,[]);adj.get(from).push(to);};
  const rev=new Map(),reverse=(from,to)=>{if(!rev.has(to))rev.set(to,[]);rev.get(to).push(from);};
  for(const e of edges){const dir=String(e.oneway||"").toLowerCase();if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;if(dir!=="-1"){connect(e.from,e.to);reverse(e.from,e.to);}if(!["yes","1","true"].includes(dir)){connect(e.to,e.from);reverse(e.to,e.from);}}
  const starts=[...new Set(runways.flatMap(r=>runwayConnections(d,r.id)))];
  function visit(graph){const seen=new Set(starts),q=[...starts];for(let i=0;i<q.length;i++)for(const n of graph.get(q[i])||[])if(!seen.has(n)){seen.add(n);q.push(n);}return seen;}
  const incoming=visit(adj),outgoing=visit(rev),stands=standCatalog(d,a.icao||a.ident).filter(s=>s.position&&s.parkingVersion===2&&s.accessPath?.length);
  row.locatedStands=stands.length;
  row.connectedStands=stands.filter(s=>incoming.has(s.driveThrough?s.arrivalNodeId:s.nodeId)&&outgoing.has(s.nodeId)).length;
  row.status=row.runways&&row.taxiEdges&&row.connectedStands?"basic-connected":"incomplete";
 }catch(e){row.status="invalid";row.reason=String(e.message||e).slice(0,200);}
 rows.push(row);
}
const best=new Map();
for(const row of rows){const old=best.get(row.airportId);if(!old||row.status==="basic-connected"&&old.status!=="basic-connected"||row.connectedStands>old.connectedStands)best.set(row.airportId,row);}
const unique=[...best.values()],summary={schema:1,scope:"scheduled",updatedAt:new Date().toISOString(),publishedScheduled:unique.length,basicConnected:unique.filter(r=>r.status==="basic-connected").length,incomplete:unique.filter(r=>r.status==="incomplete").length,invalid:unique.filter(r=>r.status==="invalid").length,airports:unique};
const tmp=join(root,"quality.json.tmp");writeFileSync(tmp,JSON.stringify(summary));renameSync(tmp,join(root,"quality.json"));console.log(JSON.stringify({...summary,airports:undefined}));
