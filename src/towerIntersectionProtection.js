// FlightOps simulation: reserve intersecting physical runways for a departure.
// This is an airport-agnostic game rule, not a real-world clearance system.
export function departureIntersectionKeys(key, barriers, corridor, conflicts) {
 const keys=new Set();
 for(const b of barriers){
  if(b.key===key||!conflicts(corridor,[b.shape]))continue;
  if(!b.key)return null; // Unknown runway identity cannot be reserved safely.
  keys.add(b.key);
 }
 return [...keys].sort();
}
export function intersectionOwnerConflict(plan,owner){
 if(!plan||!owner)return false;
 const keys=plan.crossedRunwayKeys??[],other=owner.crossedRunwayKeys??[];
 // A same-runway follower is handled by the normal lineup/wake logic;
 // distinct physical runways may not acquire each other's crossing slot.
 if(plan.key===owner.key)return false;
 return keys.includes(owner.key)||other.includes(plan.key)||keys.some(k=>other.includes(k));
}
export function departureIntersectionOwners(primary){
 if(!['Takeoff','Initial climb'].includes(primary.stage))return [];
 const keys=[...new Set(primary.crossedRunwayKeys??[])].filter(k=>k&&k!==primary.key);
 return keys.map(key=>({id:primary.id,airportId:primary.airportId,key,ident:key,stage:'Runway crossing',role:'Departure intersection',shapes:primary.shapes,fullShapes:primary.fullShapes??primary.shapes,grantedAt:primary.grantedAt}));
}
