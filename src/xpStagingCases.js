// Explicit diagnostic-only cases. A case couples the exact source-bound
// departure procedure and destination arrival pool for one model/direction.
// Never fall back to a singleton when a mixed-case registry is supplied.
const unique=rows=>rows.length===1?rows[0]:null;
const cases=ctx=>Array.isArray(ctx.xpStagingCases)?ctx.xpStagingCases:[];
export function xpDepartureCase(ctx,route,modelId,stand){
 if(ctx.xpStagingCases===undefined)return {
  departure:ctx.xpStagingDepartures?.[ctx.data?.airportId]??ctx.xpStagingDeparture,
  air:ctx.xpStagingAirTrials?.[ctx.data?.airportId]??ctx.xpStagingAirTrial,
  arrival:ctx.xpStagingArrivals?.[route.destination?.id]??ctx.xpStagingArrival
 };
 return unique(cases(ctx).filter(c=>c?.departure?.airportId===ctx.data?.airportId&&
  c.departure.modelId===modelId&&c.departure.stand?.id===stand?.id&&
  c.air?.originId===route.origin?.id&&c.air?.destinationId===route.destination?.id&&
  c.air?.modelId===modelId&&c.arrival?.airportId===route.destination?.id&&c.arrival?.modelId===modelId));
}
export function xpArrivalCase(ctx,stand,modelId){
 if(ctx.xpStagingCases===undefined)return {
  arrival:ctx.xpStagingArrivals?.[ctx.data?.airportId]??ctx.xpStagingArrival,
  air:Object.values(ctx.xpStagingAirTrials??{}).find(a=>a.destinationId===ctx.data?.airportId&&a.modelId===modelId)??ctx.xpStagingAirTrial
 };
 // Current native arrival adapter has no route argument. Do not select among
 // ambiguous inbound origins or multiple matching procedure records.
 // Additional departure stands can reference the same explicitly canonical
 // inbound pool, but must opt out of defining another arrival scope.
 return unique(cases(ctx).filter(c=>c?.arrivalScope!==false&&c?.arrival?.airportId===ctx.data?.airportId&&
  c.arrival.modelId===modelId&&c.arrival.stands?.some(s=>s.id===stand?.id)&&
  c.air?.destinationId===ctx.data?.airportId&&c.air.modelId===modelId));
}
