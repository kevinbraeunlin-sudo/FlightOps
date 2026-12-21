import {attachXpTaxiOut} from "./xplaneTaxiOutTrial.js";
import {applyXpSourceCapacityCorrections} from "./xplaneCorrections.js";
import {inferXpPushbacks} from "./xplanePushbackTrial.js";
import {buildXpGroundTrial} from "./xplaneGroundTrial.js";
import {compactPreviewStand,auditPreviewStands} from "./xplaneStandAudit.js";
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
   else if(c==="1300"){const heading=Number(t[3]);if(!Number.isFinite(heading)||!t[6])throw Error("stand");stand={coordinates:coord(t[1],t[2]),headingTrue:((heading%360)+360)%360,kind:t[4],aircraftTypes:t[5].split("|"),name:t.slice(6).join(" "),maxCode:null,operation:null,airlines:[],connection:"unverified"};airport.stands.push(stand);}
   else if(c==="1301"){if(!stand||! /^[a-f]$/i.test(t[1]||"")||!t[2])throw Error("stand-metadata");stand.maxCode=t[1].toUpperCase();stand.operation=t[2];stand.airlines=t.slice(3).map(s=>s.toUpperCase());}
   else if(c==="1302"){if(!t[1])throw Error("metadata");Object.defineProperty(airport.metadata,t[1],{value:t.slice(2).join(" "),enumerable:true,configurable:true,writable:true});}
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
 return applyXpSourceCapacityCorrections(airport);
}

export function previewMMMX(a,airportId){return previewXpAirport(a,airportId,{icao:"MMMX",lat:19.436,lng:-99.072},true);}
// Generic isolated geometry; MMMX-specific pushback diagnostics are not reused at other airports.
export function previewXpAirport(a,airportId,reference,mmmxTrials=false){
 if(!reference||!Number.isFinite(reference.lat)||!Number.isFinite(reference.lng)||!Number.isSafeInteger(airportId)||airportId<=0)throw Error("Invalid preview reference");
 const {icao,lat,lng}=reference;
 if(mmmxTrials&&icao!=="MMMX")throw Error("MMMX-specific trial cannot be used at another airport");
 const validCoord=c=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0]-lng)<.12&&Math.abs(c[1]-lat)<.12;
 if(a?.schema!==1||a.source!=="x-plane-apt.dat"||(a.metadata?.icao_id||a.metadata?.icao_code||a.ident)!==icao||![1130,1200].includes(a.format))throw Error("Expected an X-Plane 1130/1200 "+icao+" airport");
 if(![a.nodes,a.edges,a.runways,a.stands].every(Array.isArray)||!a.runways.length||!a.nodes.length||!a.edges.length||!a.stands.length)throw Error("Incomplete MMMX source network");
 if(a.nodes.length>20000||a.edges.length>40000||a.stands.length>2000||a.runways.length>10)throw Error("Preview size limit");
 const nodes=new Map();
 for(const n of a.nodes){if(!Number.isSafeInteger(n.id)||nodes.has(n.id)||!validCoord(n.coordinates))throw Error("Invalid MMMX node");nodes.set(n.id,n.coordinates);}
 const line=(id,coordinates,properties={})=>({type:"Feature",properties:{airportId,id,...properties},geometry:{type:"LineString",coordinates}});
 const taxi=a.edges.map((e,i)=>{if(!nodes.has(e.from)||!nodes.has(e.to)||e.from===e.to||!["taxiway","runway"].includes(e.kind))throw Error("Invalid MMMX edge");return line("xp-edge-"+i,[nodes.get(e.from),nodes.get(e.to)],{source:"xplane",name:e.name,oneway:e.oneway,maxCode:e.maxCode});});
 const runways=a.runways.map((r,i)=>{
  const p=r.ends?.[0]?.coordinates,q=r.ends?.[1]?.coordinates,w=r.widthM;
  if(!validCoord(p)||!validCoord(q)||!Number.isFinite(w)||w<=0||w>150)throw Error("Invalid MMMX runway");
  const x=111320*Math.cos((p[1]+q[1])/2*Math.PI/180),y=111320,dx=(q[0]-p[0])*x,dy=(q[1]-p[1])*y,d=Math.hypot(dx,dy);if(d<100)throw Error("Invalid runway length");
  const ox=-dy/d*w/2/x,oy=dx/d*w/2/y,coords=[[p[0]+ox,p[1]+oy],[q[0]+ox,q[1]+oy],[q[0]-ox,q[1]-oy],[p[0]-ox,p[1]-oy],[p[0]+ox,p[1]+oy]];
  return {type:"Feature",properties:{airportId,id:"xp-rwy-"+i,widthM:w,source:"xplane"},geometry:{type:"Polygon",coordinates:[coords]}};
 });
 // Display-only pavement polygons. Curved boundary vertices are chord approximations;
 // never use these simplified polygons to authorize live aircraft movements.
 const pavement=[];
 for(const [i,p] of (Array.isArray(a.pavement)?a.pavement:[]).entries()){
  if(p.kind!=="pavement"||!Array.isArray(p.vertices)||p.vertices.length>30000)continue;
  const rings=[];let ring=[];
  function close(){if(ring.length>=3&&ring.every(validCoord))rings.push([...ring,ring[0]]);ring=[];}
  for(const v of p.vertices){if(!validCoord(v.coordinates)){ring=[];break;}ring.push(v.coordinates);if([113,114,115,116].includes(v.code))close();}
  if(ring.length)close();
  if(rings.length)pavement.push({type:"Feature",properties:{airportId,id:"xp-pavement-"+i,source:"xplane",previewKind:"pavement"},geometry:{type:"Polygon",coordinates:rings}});
 }
 const inspection=auditPreviewStands(a,mmmxTrials?null:reference);
 const markings=inspection.markings.map((coords,i)=>line("xp-marking-"+i,coords,{source:"xplane",previewKind:"painted-centerline"}));
 const stands=a.stands.map((s,i)=>{if(!validCoord(s.coordinates)||typeof s.name!=="string")throw Error("Invalid MMMX stand");return {airportId,id:"xp-stand-"+i,label:compactPreviewStand(s.name,s.maxCode),fullLabel:s.name+(s.maxCode?" · "+s.maxCode:""),audit:inspection.reports[i],standCode:s.maxCode,position:{lng:s.coordinates[0],lat:s.coordinates[1]},previewOnly:true};});
 return {airportId,taxi,markings,runways,pavement,stands,pushbackTrials:mmmxTrials?attachXpTaxiOut(inferXpPushbacks(a,pavement,runways),a,pavement,runways):[],groundTrial:mmmxTrials?buildXpGroundTrial(a,pavement,runways):null,inspection:inspection.summary,counts:{runways:runways.length,edges:taxi.length,stands:stands.length,issues:a.issues?.length??0}};
}
export function replacePreviewFeatures(base,airportId,features){
 return {type:"FeatureCollection",features:[...(base?.features||[]).filter(f=>Number(f.properties?.airportId)!==airportId),...features]};
}
export async function readMMMX(file){
 if(file.name.toLowerCase().endsWith(".json")){if(file.size>16*1024*1024)throw Error("JSON too large");return JSON.parse(await file.text());}
 let stream=file.stream();if(file.name.toLowerCase().endsWith(".gz")){if(typeof DecompressionStream==="undefined")throw Error("Unzip apt.dat first");stream=stream.pipeThrough(new DecompressionStream("gzip"));}
 const reader=stream.pipeThrough(new TextDecoderStream()).getReader();let pending="",version=null,block=null,found=null,size=0,ended=false;
 function flush(){if(!block)return;const relevant=block[0].trim().split(/\s+/)[4]==="MMMX"||block.some(l=>/^\s*1302\s+icao_(?:id|code)\s+MMMX\s*$/.test(l));const a=relevant?parseAirport(block,version):null;if(a&&(a.metadata.icao_id||a.metadata.icao_code||a.ident)==="MMMX"){if(found)throw Error("Duplicate MMMX airport");found=a;}block=null;}
 function line(raw){const t=raw.trim().split(/\s+/);if(!version){if(/^(1130|1200)$/.test(t[0]))version=Number(t[0]);else if(t[0]&&t[0]!=="I"&&t[0]!=="A")throw Error("Unsupported apt.dat version");return;}
 if(ended){if(raw.trim())throw Error("Data after EOF");return;}if(["1","16","17","99"].includes(t[0])){flush();if(t[0]==="99")ended=true;if(t[0]==="1")block=[raw];size=raw.length;}else if(block){size+=raw.length;if(size>16*1024*1024)throw Error("Airport block too large");block.push(raw);}}
 try{while(true){const {value,done}=await reader.read();if(done)break;pending+=value;const parts=pending.split("\n");pending=parts.pop()||"";for(const s of parts)line(s);if(pending.length>1024*1024)throw Error("Invalid input line");}if(pending)line(pending);if(!ended)throw Error("Incomplete apt.dat (missing EOF)");}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(!found)throw Error("MMMX not found in apt.dat");return found;
}
