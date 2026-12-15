// Offline, read-only X-Plane source staging. Never writes production airport packs.
// Specification: https://developer.x-plane.com/article/airport-data-apt-dat-12-00-file-format-specification/
import {createReadStream,existsSync,mkdirSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createGunzip} from "node:zlib";
import {createInterface} from "node:readline";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
export function parseAirport(lines,format){
 const header=lines[0].trim().split(/\s+/), airport={schema:1,source:"x-plane-apt.dat",format,ident:header[4],name:header.slice(5).join(" "),elevationFt:Number(header[1]),metadata:{},runways:[],nodes:[],edges:[],stands:[],pavement:[],issues:[]};
 const issue=(code,line)=>airport.issues.push({code,line});
 const coord=(lat,lon)=>{const a=Number(lat),b=Number(lon);if(lat===undefined||lon===undefined||!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>90||Math.abs(b)>180)throw Error("coordinate");return [b,a];};
 const id=x=>{if(!/^\d+$/.test(x||"")||!Number.isSafeInteger(Number(x)))throw Error("node-id");return Number(x);};
 let edge=null,stand=null,polygon=null;
 for(let i=1;i<lines.length;i++){
  const raw=lines[i].trim();if(!raw)continue;const t=raw.split(/\s+/),c=t[0];if(c!=="1204"&&c!=="1205")edge=null;if(c!=="1301")stand=null;if(!["111","112","113","114","115","116"].includes(c))polygon=null;
  try{
   if(c==="100"){if(t.length<26||!(Number(t[1])>0))throw Error("runway");airport.runways.push({widthM:Number(t[1]),surface:t[2],ends:[{ident:t[8],coordinates:coord(t[9],t[10]),displacedM:Number(t[11])},{ident:t[17],coordinates:coord(t[18],t[19]),displacedM:Number(t[20])}]});}
   else if(c==="1201"){if(!["dest","init","both","junc"].includes(t[3]))throw Error("usage");airport.nodes.push({id:id(t[4]),coordinates:coord(t[1],t[2]),usage:t[3],name:t.slice(5).join(" ")});}
   else if(c==="1202"){if(!["oneway","twoway"].includes(t[3])||!/^runway$|^taxiway(?:_[a-f])?$/i.test(t[4]||""))throw Error("edge");edge={from:id(t[1]),to:id(t[2]),oneway:t[3]==="oneway",kind:t[4].toLowerCase().startsWith("runway")?"runway":"taxiway",maxCode:t[4].includes("_")?t[4].split("_")[1].toUpperCase():null,name:t.slice(5).join(" "),zones:[]};airport.edges.push(edge);}
   else if(c==="1204"){if(!edge||!["arrival","departure","ils"].includes(t[1])||!t[2])throw Error("zone");edge.zones.push({kind:t[1],runways:t[2].split(",")});}
   else if(c==="1205"){if(!edge)throw Error("edge-control");edge.control=t.slice(1);}
   else if(c==="1300"){const heading=Number(t[3]);if(!Number.isFinite(heading)||heading<0||heading>=360||!t[6])throw Error("stand");stand={coordinates:coord(t[1],t[2]),headingTrue:heading,kind:t[4],aircraftTypes:t[5].split("|"),name:t.slice(6).join(" "),maxCode:null,operation:null,airlines:[],connection:"unverified"};airport.stands.push(stand);}
   else if(c==="1301"){if(!stand||! /^[a-f]$/i.test(t[1]||"")||!t[2])throw Error("stand-metadata");stand.maxCode=t[1].toUpperCase();stand.operation=t[2];stand.airlines=t.slice(3).map(s=>s.toUpperCase());}
   else if(c==="1302"){if(!t[1]||!t[2])throw Error("metadata");Object.defineProperty(airport.metadata,t[1],{value:t.slice(2).join(" "),enumerable:true,configurable:true,writable:true});}
   else if(c==="110"||c==="120"||c==="130"){polygon={kind:c==="110"?"pavement":c==="120"?"marking":"boundary",header:t.slice(1),vertices:[]};airport.pavement.push(polygon);}
   else if(["111","112","113","114","115","116"].includes(c)&&polygon){const curved=["112","114","116"].includes(c);polygon.vertices.push({code:Number(c),coordinates:coord(t[1],t[2]),control:curved?coord(t[3],t[4]):null,attributes:t.slice(curved?5:3)});}
  }catch(e){issue("invalid-"+c,i+1);}
 }
 const ids=new Set(),used=new Set();for(const n of airport.nodes){if(ids.has(n.id))issue("duplicate-node",null);ids.add(n.id);}
 const adj=new Map([...ids].map(x=>[x,[]]));for(const e of airport.edges){if(!ids.has(e.from)||!ids.has(e.to)||e.from===e.to){issue("invalid-edge-reference",null);continue;}used.add(e.from);used.add(e.to);adj.get(e.from).push(e.to);adj.get(e.to).push(e.from);}
 const visited=new Set();let components=0;for(const x of used){if(visited.has(x))continue;components++;const q=[x];visited.add(x);for(let i=0;i<q.length;i++)for(const y of adj.get(q[i]))if(!visited.has(y)){visited.add(y);q.push(y);}}
 const names=new Set();for(const s of airport.stands){const n=s.name.trim().toUpperCase();if(names.has(n))issue("duplicate-stand-name",null);names.add(n);}
 if(!Number.isFinite(airport.elevationFt))issue("invalid-elevation",1);
 if(!airport.runways.length)issue("missing-runways",null);
 if(!airport.edges.length)issue("missing-taxi-network",null);
 if(!airport.stands.length)issue("missing-stands",null);
 if(ids.size!==used.size)issue("unused-nodes",null);
 if(components>1)issue("disconnected-components",null);
 airport.audit={weakComponents:components,unverifiedStands:airport.stands.length,runwayEdges:airport.edges.filter(e=>e.kind==="runway").length,unknownTaxiWidths:airport.edges.filter(e=>e.kind==="taxiway"&&!e.maxCode).length,eligibleForProduction:false};
 return airport;
}
export async function stage(input,output,selected=[]){
 const out=resolve(output);
 if(existsSync(out))throw Error("Output must be a new directory; existing data is never overwritten");
 const hash=createHash("sha256");for await(const chunk of createReadStream(input))hash.update(chunk);
 const sourceSha256=hash.digest("hex");
 const stream=createReadStream(input);const source=input.endsWith(".gz")?stream.pipe(createGunzip()):stream;
 const reader=createInterface({input:source,crlfDelay:Infinity});
 const wanted=new Set(selected.map(x=>x.toUpperCase())),summary=[],seen=new Set();let version=null,lines=null,ended=false;
 function flush(){
  if(!lines)return;
  const a=parseAirport(lines,version);lines=null;
  const ident=(a.metadata.icao_id||a.ident||"").toUpperCase();
  if(wanted.size&&!wanted.has(ident)&&!wanted.has(a.ident?.toUpperCase()))return;
  if(!/^[A-Z0-9_-]{1,16}$/.test(ident)||seen.has(ident))throw Error("Invalid or duplicate airport identity: "+ident);
  seen.add(ident);a.sourceSha256=sourceSha256;writeFileSync(join(out,ident+".json"),JSON.stringify(a),{flag:"wx"});
  summary.push({ident,sourceIdent:a.ident,runways:a.runways.length,nodes:a.nodes.length,edges:a.edges.length,stands:a.stands.length,issues:a.issues,audit:a.audit});
 }
 for await(const line of reader){
  const t=line.trim().split(/\s+/);
  if(version===null){if(/^(1130|1200)$/.test(t[0])){version=Number(t[0]);mkdirSync(out,{recursive:false});}else if(t[0]&&t[0]!=="I"&&t[0]!=="A")throw Error("Unsupported apt.dat header: "+line);continue;}
  if(ended){if(line.trim())throw Error("Data after EOF");continue;}
  if(["1","16","17"].includes(t[0])){flush();lines=t[0]==="1"?[line]:null;}
  else if(t[0]==="99"){flush();ended=true;}
  else if(lines)lines.push(line);
 }
 if(!version||!ended)throw Error("Incomplete apt.dat; staging directory is not finalized");
 const missing=[...wanted].filter(id=>!summary.some(s=>s.ident===id||s.sourceIdent?.toUpperCase()===id));
 writeFileSync(join(out,"manifest.json"),JSON.stringify({schema:1,sourceSha256,format:version,mode:"audit-only",airports:summary,missing},null,2),{flag:"wx"});
 return {airports:summary.length,missing,sourceSha256};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [input,output,...selected]=process.argv.slice(2);
 if(!input||!output){console.error("Usage: node scripts/stage-xplane-airports.mjs <apt.dat[.gz]> <new-directory> [ICAO ...]");process.exitCode=2;}
 else stage(input,output,selected).then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;});
}
