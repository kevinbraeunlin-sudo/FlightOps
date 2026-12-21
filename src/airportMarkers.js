// Viewport selection runs inside the existing airport worker. Coordinates are WGS84.
export const MAX_MARKERS=120;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=v=>((v+180)%360+360)%360-180;
const mercator=lat=>{const r=clamp(lat,-85.051129,85.051129)*Math.PI/180;return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2;};
export function markerTier(z){return z<3?"major":z<6?"large":z<9?"regional":z<11?"scheduled": "all";}
export function airportPriority(a){return (a.type==="large_airport"?400:a.type==="medium_airport"?200:0)+(a.scheduled?100:0);}
const lookupCache=new WeakMap(),BUCKET=5;
function markerLookup(airports){
 let lookup=lookupCache.get(airports);if(lookup)return lookup;
 const byId=new Map(),rank=new Map(),bands=new Map();
 for(const [i,a] of airports.entries()){
  byId.set(a.id,a);rank.set(a.id,i);
  const k=Math.floor(a.lat/BUCKET);if(!bands.has(k))bands.set(k,[]);bands.get(k).push(a);
 }
 lookup={byId,rank,bands};lookupCache.set(airports,lookup);return lookup;
}
export function createMarkerIndex(index){const rows=index.entries.map(e=>e.a).sort((a,b)=>airportPriority(b)-airportPriority(a)||a.id-b.id);markerLookup(rows);return rows;}
function viewportCandidates(airports,lookup,south,north){
 if(north-south>=120)return airports;
 const out=[];for(let k=Math.floor(Math.max(-90,south)/BUCKET);k<=Math.floor(Math.min(90,north)/BUCKET);k++)for(const a of lookup.bands.get(k)??[])if(a.lat>=south&&a.lat<=north)out.push(a);
 return out.sort((a,b)=>lookup.rank.get(a.id)-lookup.rank.get(b.id));
}
// Existing network visibility is not permission to found or extend an airline.
export function networkMarkerIds(profile){
 const ids=[profile?.homebase?.id];
 for(const r of [...(profile?.routes??[]),...(profile?.openedRoutes??[])])ids.push(r?.origin?.id??r?.originAirportId,r?.destination?.id??r?.destinationAirportId);
 return [...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
}
export function markerAirportsWithNetwork(admitted,index,networkIds=[]){
 const byId=new Map(admitted.map(a=>[a.id,a]));
 for(const id of networkIds){const a=index.byId.get(id);if(a)byId.set(id,a);}
 return [...byId.values()];
}
export function visibleAirports(airports,view){
 const {west,east,south,north,zoom,worldPixels,projection="mercator",selectedId,homebaseId,networkIds=[],previousIds=[],previousZoom}=view;
 if(![west,east,south,north,zoom,worldPixels].every(Number.isFinite)||worldPixels<=0||north<south)return [];
 let span=east-west;if(span<0)span=((span%360)+360)%360;span=Math.min(360,span);
 const tier=markerTier(zoom),cells=new Set(),out=[],cell=zoom<3?76:zoom<6?56:48;
 const limit=zoom<3?40:MAX_MARKERS;
 const offset=lng=>((wrap(lng)-wrap(west))%360+360)%360;
 const y=lat=>projection==="linear"?(90-lat)/360:mercator(lat);
 const lookup=markerLookup(airports),{byId}=lookup,candidates=viewportCandidates(airports,lookup,south,north);
 const selected=byId.get(selectedId),homebase=byId.get(homebaseId);
 const retained=Number.isFinite(previousZoom)&&zoom>=previousZoom-1e-7?new Set(previousIds.slice(0,MAX_MARKERS)):new Set();
 const emitted=new Set();
 const add=(a,forced=false)=>{if(out.length>=limit||emitted.has(a.id))return;const x=projection==="linear"?a.lng-west:offset(a.lng);if(a.lat<south||a.lat>north||x<0||x>(projection==="linear"?east-west:span)+1e-8)return;
  if(!forced&&((tier==="major"&&!(a.type==="large_airport"&&a.scheduled))||(tier==="large"&&a.type!=="large_airport")||(tier==="regional"&&a.type==="small_airport")||(tier==="scheduled"&&a.type==="small_airport"&&!a.scheduled)))return;
  const key=Math.floor(x/360*worldPixels/cell)+":"+Math.floor((y(a.lat)-y(north))*worldPixels/cell);
  if(!forced&&cells.has(key))return;cells.add(key);emitted.add(a.id);out.push(a);};
 // Retain previous on-screen airports before admitting additional ones.
 // Selection cannot evict a retained marker at the capacity limit.
 if(homebase)add(homebase,true);
 for(const id of networkIds){const a=byId.get(id);if(a)add(a,true);}
 if(retained.size)for(const a of [...retained].map(id=>byId.get(id)).filter(Boolean).sort((a,b)=>lookup.rank.get(a.id)-lookup.rank.get(b.id)))add(a,true);
 if(selected)add(selected,true);
 for(const a of candidates){if(out.length>=limit)break;add(a);}
 return out;
}
export function offlineMarkerView(c,v,w,h,selectedId){
 return {west:(c.x-v.width/2)/1000*360-180,east:(c.x+v.width/2)/1000*360-180,south:90-(c.y+v.height/2)/500*180,north:90-(c.y-v.height/2)/500*180,zoom:Math.log2(Math.max(1,w/v.width*1000)/256)+1,worldPixels:Math.max(1,w/v.width*1000),projection:"linear",selectedId};
}
