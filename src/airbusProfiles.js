// User-supplied IF weight sheet and A220 screenshot (Dec 2026).
// kg; rounded to 0.1 t except A220 empty weight inferred from screenshot assuming zero cargo.
// Observed slider ZFW is NOT certified MZFW. 77 kg/passenger confirmed only on A220.
// Range/Mach/ceiling: official individual IF fleet pages; geometry: real aircraft drawings.
// CEO geometry is wingtip-fence reference; sharklet option differs.
import {AIRBUS_REFERENCE_PROFILES} from "./airbusReferenceProfiles.js";
const rows=[
 // id, empty, MTOW, MLW, slider ZFW, fuel, cargo, pax, length, span, range, Mach, ceiling
 ["a220-300",37154,70900,60600,57900,17400,8400,160,38.70,35.10,3600,.78,41000],
 ["a318-100",39600,68000,57000,58500,19600,8400,137,31.44,34.10,3099,.78,41000],
 ["a319-100",39600,75500,62500,58500,19600,8400,137,33.84,34.10,3747,.78,41000],
 ["a320-200",42100,78000,66500,64000,19600,8400,176,37.57,34.10,3300,.78,41000],
 ["a320neo",44300,79000,68400,67200,18700,7900,195,37.57,35.80,3402,.78,39800],
 ["a321-200",43600,93800,77800,72400,25200,10400,239,44.51,34.10,3202,.78,41000],
 ["a321neo",50100,101000,79200,79300,31200,10400,244,44.51,35.80,4698,.78,39800],
 ["a330-200",129800,242000,185000,181000,109200,20000,406,58.80,60.30,7262,.82,41100],
 ["a330-300",129800,242000,185000,183700,109200,20000,441,63.66,60.30,7262,.82,42000],
 ["a330-800neo",129800,251000,191000,181000,109200,20000,406,58.36,64.00,8099,.82,41000],
 ["a330-900neo",129800,251000,185000,185200,111300,20000,460,63.69,64.00,7200,.82,41500],
 ["a350-900",140000,280000,207000,214900,129500,41000,441,66.80,64.75,8099,.85,43100],
 ["a350-1000",155000,322000,236000,261800,138200,69900,480,73.79,64.75,10259,.85,43100],
 ["a380-800",276600,575000,395000,393700,254100,51400,854,72.57,79.75,7991,.85,43000]
];
export const AIRBUS_PROFILES=Object.freeze({...AIRBUS_REFERENCE_PROFILES,...Object.fromEntries(rows.map(([id,emptyWeightKg,mtowKg,mlwKg,observedZeroFuelKg,fuelKg,cargoKg,maxPassengers,lengthM,wingspanM,rangeNm,cruiseMach,ceilingFt])=>[id,Object.freeze({
 emptyWeightKg,mtowKg,mlwKg,observedZeroFuelKg,fuelKg,cargoKg,maxPassengers,lengthM,wingspanM,rangeNm,cruiseMach,ceilingFt,structuralMzfwKg:null,passengerWeightKg:77,passengerWeightVerified:id==="a220-300",emptyWeightInferred:id==="a220-300",fuelReadingUncertain:["a320-200","a330-300","a330-900neo"].includes(id),weightSource:"IF in-simulator user measurements (rounded)",performanceSource:"Infinite Flight public fleet reference",geometrySource:"Real aircraft reference dimensions",geometryNote:["a319-100","a320-200","a321-200"].includes(id)?"Wingtip fences; sharklet option span 35.8 m":null
})]))});
export const aircraftWingspan=(model,options={})=>model.geometryNote&&options.wingtip==="sharklet"?35.8:model.wingspanM;
