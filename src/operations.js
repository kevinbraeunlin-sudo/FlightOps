export const OPERATIONS_MODES=Object.freeze([
 {id:"hub",label:"Hub-and-Spoke",description:"Flights start or end at your homebase. Aircraft typically return to the hub before serving another destination.",example:"FRA → LHR → FRA → CDG → FRA"},
 {id:"point",label:"Point-to-Point",description:"Plan independent direct flights between any two airports. Aircraft do not have to return to the homebase.",example:"LHR → BCN; BER → FCO"},
 {id:"chain",label:"Chain Operations",description:"Link successive flight legs. Each next leg starts at the preceding leg's arrival airport. The dispatcher will later evaluate the linked rotation.",example:"FRA → LHR → MAD → FCO → FRA"}
]);
export function validateOperationsMode(value,fallback="point"){const mode=value??fallback;if(!OPERATIONS_MODES.some(m=>m.id===mode))throw Error("Invalid operations model");return mode;}
export function effectiveOperations(profile,route){return validateOperationsMode(route.operationsMode??profile.operationsMode);}
export function operationsLabel(mode){return OPERATIONS_MODES.find(m=>m.id===mode)?.label||"Unknown";}
export function validateOperationsRoute(profile,route){
 const mode=effectiveOperations(profile,route);
 if(route.enabled&&mode==="hub"&&(!profile.homebase||![route.originAirportId,route.destinationAirportId].includes(profile.homebase.id)))throw Error("Hub flight must start or end at the homebase. Select a different operations model for this flight.");
 if(route.predecessorId!=null&&mode!=="chain")throw Error("Only chain flights can have a preceding leg. Unlink it or choose Chain Operations.");
 return route;
}
export function validateOperationsNetwork(profile){for(const r of profile.routes||[])validateOperationsRoute(profile,r);return profile;}
export function setOperationsMode(profile,mode){return validateOperationsNetwork({...profile,operationsMode:validateOperationsMode(mode)});}
