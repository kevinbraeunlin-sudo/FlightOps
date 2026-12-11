// CRJ900 operational integration. Dimensions use Lufthansa's aircraft
// reference; range/Mach/ceiling/seat limit use the existing IF catalogue.
// Taxi/flight dynamics are provisional simulator calibration, not measured
// limits. Do not invent a weight sheet or a substitute aircraft icon.
export const REGIONAL_PROFILES=Object.freeze({
 "crj-900":Object.freeze({
  lengthM:36.37,wingspanM:24.85,rangeNm:1553,cruiseMach:.78,ceilingFt:41000,maxPassengers:90,
  geometrySource:"Lufthansa CRJ900 aircraft reference: https://www.lufthansa.com/am/en/cr9",
  performanceSource:"Existing Infinite Flight catalogue; provisional regional-jet game dynamics",
  turn90Kt:13,acceleration:.52,deceleration:.76,straightKt:25,
  climbIAS:280,descentIAS:270,climbFpm:2200,approachIAS:135
 })
});
