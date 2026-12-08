// Explicit simulator policy requested by owner; not certified airport operating procedures.
// Published OA-2222 source: runway 07/25 is split at the displaced landing threshold.
const MAIN="way/164016757",WEST="way/1151286675",JOIN=10710079301,ENTRY=2990065497;
const NORTH="way/198510864",SOUTH="way/198510865";
const coord=p=>p&&({lat:p.lat,lng:p.lon});
const metres=(a,b)=>Math.hypot((a.lat-b.lat)*111195,(a.lng-b.lng)*111195*Math.cos(a.lat*Math.PI/180));
const near=(p,lat,lon)=>p&&metres(coord(p),{lat,lng:lon})<2;
const isSTR=(data,code)=>String(code||data?.icao||"").toUpperCase()==="EDDS"||data?.airportId===2222;
const cache=new WeakMap();
export function repairStuttgartRunway(data,code){
 if(!data||!isSTR(data,code)||data.eddsRunwayRevision===1)return data;
 if(cache.has(data))return cache.get(data);
 const main=data.features?.find(f=>f.id===MAIN),west=data.features?.find(f=>f.id===WEST);
 if(!main||!west||main.kind!=="runway"||west.kind!=="runway"||main.ref!=="07/25"||main.area||west.area||
  main.nodeIds[0]!==JOIN||west.nodeIds.at(-1)!==JOIN||!west.nodeIds.includes(ENTRY)||
  main.nodeIds.length!==main.geometry.length||west.nodeIds.length!==west.geometry.length||
  !near(main.geometry[0],48.6864709,9.2040364)||!near(west.geometry[0],48.6857334,9.2001379)||
  !near(main.geometry.at(-1),48.6940216,9.2438069)||!near(data.graph?.nodes?.[ENTRY],48.6857646,9.2003011))return data;
 const merged={...main,nodeIds:[...west.nodeIds.slice(0,-1),...main.nodeIds],geometry:[...west.geometry.slice(0,-1),...main.geometry]};
 // Existing node/edge topology is unchanged. Retain the numbered feature ID for saved preferences.
 const result={...data,eddsRunwayRevision:1,features:data.features.filter(f=>f.id!==WEST).map(f=>f.id===MAIN?merged:f),
  counts:{...data.counts,runway:Math.max(1,(data.counts?.runway??2)-1)},
  graph:{...data.graph,edges:data.graph.edges.map(e=>e.wayId===WEST&&e.kind==="runway"?{...e,wayId:MAIN,ref:"07/25"}:e)}};
 cache.set(data,result);return result;
}
// Only departures on 07 at EDDS are constrained. Other directions and arrivals unchanged.
export function stuttgart07Policy(data,airportId,runwayEnd,stand){
 if(!(airportId===2222||isSTR(data))||runwayEnd!=="07")return null;
 const rw=data.features?.find(f=>f.id===MAIN),k=data.features?.find(f=>f.id===NORTH),y=data.features?.find(f=>f.id===SOUTH);
 if(data.eddsRunwayRevision!==1||!rw?.nodeIds.includes(ENTRY)||!k?.nodeIds.includes(ENTRY)||!y?.nodeIds.includes(ENTRY))return {unavailable:true};
 const a=coord(rw.geometry[0]),b=coord(rw.geometry.at(-1)),p=stand?.position;
 let required=null;
 if(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)){
  const scale=Math.cos(a.lat*Math.PI/180),dx=(b.lng-a.lng)*scale,dy=b.lat-a.lat;
  const cross=(dx*(p.lat-a.lat)-dy*(p.lng-a.lng)*scale)/Math.hypot(dx,dy)*111195;
  if(cross>30)required=NORTH;else if(cross< -30)required=SOUTH;
 }
 const allowed=required?[required]:[NORTH,SOUTH],blocked=[];
 for(const e of data.graph.edges){
  if(e.kind!=="taxiway"&&e.kind!=="taxilane")continue;
  if(e.from!==ENTRY&&e.to!==ENTRY)continue;
  if(!allowed.includes(e.wayId)){const other=e.from===ENTRY?e.to:e.from;blocked.push(other+":"+ENTRY);}
 }
 return {node:ENTRY,wayIds:allowed,blocked,a,b};
}
// The landing threshold may be displaced; for this mapped departure only use
// the full physical centreline. Guard against mismatched catalogue endpoints.
export function stuttgart07DepartureRunway(runway,policy){
 if(!policy||policy.unavailable)return null;
 if(metres(runway.threshold,policy.a)>330||metres(runway.opposite,policy.b)>100)return null;
 const lengthFt=Math.min(runway.lengthFt,metres(policy.a,policy.b)*3.28084);
 if(!Number.isFinite(lengthFt)||lengthFt<=0)return null;
 return {...runway,threshold:policy.a,opposite:policy.b,lengthFt};
}
export function stuttgart07PathAllowed(policy,path){return !policy||!policy.unavailable&&path.nodes.at(-1)===policy.node&&policy.wayIds.includes(path.edges.at(-1)?.wayId);}
