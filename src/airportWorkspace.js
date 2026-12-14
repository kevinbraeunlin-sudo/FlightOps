// UI inventory only. The dispatcher's activeNetwork is unchanged.
export function airportWorkspaceList(profile){
 const airports=new Map(),add=(airport,active=false)=>{if(!airport||airport.id==null)return;const old=airports.get(airport.id);airports.set(airport.id,{airport:old?.airport??airport,active:active||old?.active===true,homebase:airport.id===profile.homebase?.id});};
 add(profile.homebase,true);
 for(const r of profile.routes||[]){add(r.origin,r.enabled===true);add(r.destination,r.enabled===true);}
 for(const r of profile.openedRoutes||[]){add(r.origin);add(r.destination);}
 for(const a of profile.fleet||[])add(a.location);
 const code=a=>a.iata||a.icao||a.ident||"";
 return [...airports.values()].sort((a,b)=>Number(b.homebase)-Number(a.homebase)||Number(b.active)-Number(a.active)||code(a.airport).localeCompare(code(b.airport)));
}
