import {validateHomebase} from "./homebase.js";
export const shortAirport=a=>a.iata||a.icao||a.ident;
export const routeGroupKey=r=>[r.origin.id,r.destination.id].sort((a,b)=>a-b).join(":");
export function groupRoutes(routes,homebaseId,opened=[]){
 const map=new Map(opened.map(r=>[routeGroupKey(r),{key:routeGroupKey(r),origin:r.origin,destination:r.destination,legs:[]}]));
 for(const r of routes){const key=routeGroupKey(r);if(!map.has(key)){const reverse=r.destination.id===homebaseId;map.set(key,{key,origin:reverse?r.destination:r.origin,destination:reverse?r.origin:r.destination,legs:[]});}map.get(key).legs.push(r);}
 return [...map.values()].map(g=>({...g,weekly:groupRotations(g.legs).reduce((s,legs)=>s+weeklyFlights(legs),0)})).sort((a,b)=>shortAirport(a.origin).localeCompare(shortAirport(b.origin))||shortAirport(a.destination).localeCompare(shortAirport(b.destination)));
}
export function groupRotations(routes){
 const byId=new Map(routes.map(r=>[r.id,r])),claimed=new Set(),out=[];
 for(const r of routes){if(claimed.has(r.id)||r.returnOfId!=null&&byId.has(r.returnOfId))continue;const returns=routes.filter(x=>x.returnOfId===r.id&&x.origin.id===r.destination.id&&x.destination.id===r.origin.id);const legs=[r,...returns];legs.forEach(x=>claimed.add(x.id));out.push(legs);}
 for(const r of routes)if(!claimed.has(r.id)){claimed.add(r.id);out.push([r]);}
 return out;
}
// Count an explicitly linked return once with its outbound; any extra active departures count separately.
export function weeklyFlights(legs){
 if(!legs.length)return 0;
 const count=r=>r.enabled?r.days.length:0;
 return Math.max(count(legs[0]),legs.slice(1).reduce((s,r)=>s+count(r),0));
}
export function suggestFlightNumber(routes,paired=false){
 const used=new Set(routes.map(r=>Number.parseInt(r.flightNumber,10)));
 for(let n=100;n<=(paired?9998:9999);n++)if(!used.has(n)&&(!paired||!used.has(n+1)))return String(n);
 for(let n=1;n<100;n++)if(!used.has(n)&&(!paired||!used.has(n+1)))return String(n);
 return "";
}

// Planning-only route pairs, not flight schedules or active network endpoints.
export function validateOpenedRoutes(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>5000)throw Error("Invalid opened routes");
 const seen=new Set();
 return value.map(r=>{
  const origin=validateHomebase(r?.origin),destination=validateHomebase(r?.destination);
  if(!origin?.zone||!destination?.zone||origin.id===destination.id)throw Error("Choose two different airports with known time zones");
  const pair={origin,destination},key=routeGroupKey(pair);
  if(seen.has(key))throw Error("Duplicate opened route");
  seen.add(key);return pair;
 });
}
export function openRoutePair(profile,origin,destination){
 const [pair]=validateOpenedRoutes([{origin,destination}]),opened=validateOpenedRoutes(profile.openedRoutes);
 if(opened.some(r=>routeGroupKey(r)===routeGroupKey(pair)))return profile;
 return {...profile,openedRoutes:validateOpenedRoutes([...opened,pair])};
}
