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
 }),
 // Standalone FlightOps aircraft; published dimensions and representative
 // seat counts from BAE Systems heritage. Dynamics are game estimates.
 ...Object.fromEntries([
  ["dash-8-100",22.25,25.89,37,1020,.43,25000,15649,170,180,1200,100,10],
  ["dash-8-200",22.25,25.89,37,925,.46,25000,16465,185,190,1500,105,10],
  ["dash-8-300",25.68,27.43,50,841,.45,25000,19504,185,190,1300,110,11],
  ["dash-8-q400",32.83,28.42,89,1100,.57,25000,30481,210,220,1800,120,12]
 ].map(([id,lengthM,wingspanM,maxPassengers,rangeNm,cruiseMach,ceilingFt,mtowKg,climbIAS,descentIAS,climbFpm,approachIAS,turn90Kt])=>[id,Object.freeze({
  lengthM,wingspanM,maxPassengers,rangeNm,cruiseMach,ceilingFt,mtowKg,
  ...(id==="dash-8-q400"?{}:{passengerSource:"Historical reference / game cabin baseline"}),
  geometrySource:"BAE Systems heritage: https://www.baesystems.com/heritage/page/de-havilland-canada-dhc-8-dash-8",
  performanceSource:"Representative game calibration; not approved aircraft performance",
  turn90Kt,acceleration:.45,deceleration:.7,straightKt:20,climbIAS,descentIAS,climbFpm,approachIAS
 })]))
});
