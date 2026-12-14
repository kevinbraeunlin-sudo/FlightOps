// Display-only local airport selection. Never activates the dispatcher or
// downloads airport packages while the camera is being moved.
const wrap=x=>((x+180)%360+360)%360-180;
export function mapInfrastructureView(v){
 if(!v||!Number.isFinite(v.zoom)||v.zoom<12||!Number.isFinite(v.lat)||!Number.isFinite(v.lng))return null;
 const lat=Math.round(v.lat*10)/10,lng=wrap(Math.round(v.lng*10)/10),radius=.22;
 const dl=Math.min(3,radius/Math.max(.15,Math.cos(lat*Math.PI/180)));
 return {key:lat+":"+lng,lat,lng,west:lng-dl,east:lng+dl,south:Math.max(-90,lat-radius),north:Math.min(90,lat+radius),zoom:13,worldPixels:512*2**13};
}
export function localMapCandidates(airports,v){
 if(!v)return [];
 const distance=a=>Math.hypot((a.lat-v.lat),wrap(a.lng-v.lng)*Math.cos(v.lat*Math.PI/180));
 return [...new Map((airports||[]).filter(a=>Number.isSafeInteger(a.id)&&Number.isFinite(a.lat)&&Number.isFinite(a.lng)&&a.lat>=v.south&&a.lat<=v.north&&Math.abs(wrap(a.lng-v.lng))<=(v.east-v.west)/2).map(a=>[a.id,a])).values()]
  .sort((a,b)=>Number(b.scheduled===true)-Number(a.scheduled===true)||distance(a)-distance(b)||a.id-b.id).slice(0,8);
}
export function mergeMapAirportFeatures(base,local){
 if(!local?.features?.length)return base;
 const ids=new Set(local.features.map(f=>f.properties.airportId));
 return {type:"FeatureCollection",features:[...(base?.features||[]).filter(f=>!ids.has(f.properties.airportId)),...local.features]};
}
