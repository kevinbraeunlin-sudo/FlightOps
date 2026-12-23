// Provisional McDonnell Douglas game calibration; not certified flight planning.
// Reference values transcribed from owner-reviewed working tables; exact weight variants
// and source documents require independent recheck before operational acceptance.
// All masses in kg. Unknown DC-10 passenger empty/fuel/cabin values intentionally omitted.
const common={profileStatus:"provisional-game-calibration",straightKt:22,turn90Kt:9,acceleration:.35,deceleration:.65,climbIAS:290,descentIAS:280,cruiseMach:.82,ceilingFt:42000,rotationKt:155,takeoffSeconds:50,performanceSource:"Provisional game calibration; native acceptance pending"};
export const MCDONNELL_DOUGLAS_PROFILES=Object.freeze({
 "dc-10":Object.freeze({...common,lengthM:55.35,wingspanM:50.39,mtowKg:267620,mlwKg:186428,structuralMzfwKg:166922,climbFpm:1700,approachIAS:151}),
 "dc-10f":Object.freeze({...common,lengthM:55.35,wingspanM:50.39,mtowKg:259459,mlwKg:190964,structuralMzfwKg:181892,emptyWeightKg:107049,fuelKg:110984,cargoKg:74843,maxPassengers:0,rangeNm:3500,climbFpm:1600,approachIAS:150}),
 "md-11":Object.freeze({...common,lengthM:61.60,wingspanM:51.97,mtowKg:273294,mlwKg:195048,structuralMzfwKg:181440,emptyWeightKg:128808,fuelKg:117356,cargoKg:52632,maxPassengers:410,rangeNm:6725,cruiseMach:.83,ceilingFt:43200,rotationKt:160,takeoffSeconds:55,climbIAS:300,descentIAS:290,climbFpm:1800,approachIAS:152}),
 "md-11f":Object.freeze({...common,lengthM:61.2,wingspanM:51.7,mtowKg:285995,mlwKg:222944,structuralMzfwKg:209246,emptyWeightKg:118386,fuelKg:116935,cargoKg:90860,maxPassengers:0,rangeNm:3592,cruiseMach:.83,ceilingFt:43200,rotationKt:165,takeoffSeconds:55,climbIAS:300,descentIAS:290,climbFpm:1600,approachIAS:158})
});
