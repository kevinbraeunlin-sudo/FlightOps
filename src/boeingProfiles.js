// Commercial Boeing integration, Dec 2026. Added 17 historical/extended game variants.
// Dimensions are representative
// real-aircraft geometry; classic/600 cabin and range references are game
// baselines, not measured Infinite Flight limits. Ground kinetics are provisional
// game calibration; never use for real aircraft operation.
// References: https://www.boeing.com/commercial/airports/plan-manuals
// https://modernairliners.com/boeing-737/ ; https://infiniteflight.com/fleet
// https://www.boeing-747.com/specifications.html
// https://www.axonaviation.com/commercial-aircraft/aircraft-data/aircraft-specifications/
// NG uses the baseline non-winglet span matching the supplied icons.
// 757 uses baseline non-winglet span; variants require separate verification.
// id, ICAO, length m, span m, range nm, cruise Mach, ceiling ft,
// reference passengers (null = keep existing IF cap), turn cap kt,
// acceleration, braking m/s², straight cap kt, source (classic reference or IF)
import {BOEING_NEW_PROFILES} from "./boeingIntegrationProfiles.js";
import {BOEING_REFERENCE_PROFILES} from "./boeingReferenceProfiles.js";
import {BOEING_CANDIDATE_PROFILES,boeingCalibrationFields} from "./boeingCandidateProfiles.js";
import {IF_PASSENGER_LIMITS} from "./aircraftPassengerLimits.js";
import {BOEING_ACTIVATED_IDS} from "./boeingRelease.js";
const rows=[
 ["737-300","B733",33.40,28.88,1360,.78,37000,149,13,.50,.74,25,"reference"],
 ["737-400","B734",36.45,28.88,1640,.78,37000,170,12,.46,.70,25,"reference"],
 ["737-500","B735",31.01,28.88,1860,.78,37000,132,14,.52,.76,25,"reference"],
 ["737-600","B736",31.20,34.32,1650,.78,41000,108,14,.52,.76,25,"reference"],
 ["737-700","B737",33.60,34.32,3008,.78,41000,null,13,.50,.74,25,"IF"],
 ["737-800","B738",39.50,34.32,2935,.78,41000,null,11,.46,.68,25,"IF"],
 ["737-900","B739",42.10,34.32,2948,.78,41000,null,10,.43,.65,24,"IF"],
 ["737-max-8","B38M",39.52,35.92,3510,.79,41000,null,11,.45,.67,25,"IF"],
 ["747-200","B742",70.66,59.64,6560,.85,45100,null,8,.30,.48,21,"IF"],
 ["747-400","B744",70.66,64.44,7284,.85,45100,null,8,.30,.48,21,"IF"],
 ["747-8","B748",76.30,68.40,7732,.86,43100,null,7,.28,.45,20,"IF"],
 ["757-200","B752",47.32,38.05,3915,.80,42000,null,10,.42,.64,24,"IF"],
 ["777-200er","B772",63.73,60.93,7063,.84,43100,null,9,.35,.54,22,"IF"],
 ["777-200lr","B77L",63.73,64.80,8555,.84,43100,null,9,.34,.53,22,"IF"],
 ["777-300er","B77W",73.86,64.80,7370,.84,43100,null,8,.32,.50,21,"IF"],
 ["777f","B77L",63.73,64.80,4968,.84,43100,0,9,.34,.53,22,"IF"],
 ["787-8","B788",56.72,60.12,7354,.85,43000,null,9,.37,.56,22,"IF"],
 ["787-9","B789",62.81,60.12,7635,.85,43000,null,9,.35,.54,22,"IF"],
 ["787-10","B78X",68.28,60.12,6431,.85,43000,null,8,.33,.52,21,"IF"],
 ["737-100","B731",28.65,28.35,1540,0.74,35000,118,14,0.55,0.8,25,"reference"],
 ["737-200","B732",30.53,28.35,2300,0.74,37000,130,14,0.53,0.76,25,"reference"],
 ["737-max-7","B37M",35.56,35.92,3800,0.79,41000,172,13,0.5,0.73,25,"reference"],
 ["737-max-9","B39M",42.16,35.92,3300,0.79,41000,220,10,0.43,0.64,24,"reference"],
 ["737-max-10","B3XM",43.8,35.92,3100,0.79,41000,230,10,0.42,0.63,24,"reference"],
 ["747-100","B741",70.66,59.64,4620,0.84,45000,440,8,0.31,0.49,21,"reference"],
 ["747-300","B743",70.66,59.64,6300,0.84,45000,500,8,0.3,0.48,21,"reference"],
 ["747sp","B74S",56.31,59.64,6650,0.84,45000,350,9,0.34,0.52,22,"reference"],
 ["757-300","B753",54.47,38.05,3395,0.8,42000,295,9,0.39,0.59,23,"reference"],
 ["767-200","B762",48.51,47.57,3950,0.8,43000,255,10,0.4,0.6,23,"reference"],
 ["767-200er","B762",48.51,47.57,6590,0.8,43000,255,10,0.39,0.59,23,"reference"],
 ["767-300","B763",54.94,47.57,3950,0.8,43000,290,9,0.37,0.57,22,"reference"],
 ["767-300er","B763",54.94,47.57,5980,0.8,43000,290,9,0.37,0.57,22,"reference"],
 ["767-300f","B763",54.94,47.57,3255,0.8,43000,0,9,0.37,0.57,22,"reference"],
 ["767-400er","B764",61.37,51.92,5625,0.8,43000,375,9,0.35,0.54,22,"reference"],
 ["777-200","B772",63.73,60.93,5240,0.84,43100,440,9,0.35,0.53,22,"reference"],
 ["777-300","B773",73.86,60.93,6015,0.84,43100,550,8,0.32,0.5,21,"reference"]
];
export const BOEING_LEGACY_IDS=Object.freeze(rows.map(r=>r[0]));
const legacyProfiles=Object.freeze(Object.fromEntries(rows.map(([id,icao,lengthM,wingspanM,rangeNm,cruiseMach,ceilingFt,pax,turn90Kt,acceleration,deceleration,straightKt,kind])=>[id,Object.freeze({
  icao,lengthM,wingspanM,rangeNm,cruiseMach,ceilingFt,
  ...(pax!==null?{maxPassengers:pax}:{}),
  geometrySource:"Representative aircraft reference dimensions",
  performanceSource:kind==="IF"?"Infinite Flight fleet reference; game-calibrated movement":"Historical aircraft reference; provisional game baseline",
  passengerSource:kind==="reference"?"Historical reference / game cabin baseline":"Infinite Flight fleet reference",
  source:kind==="reference"?(id.startsWith("737-")?"https://modernairliners.com/boeing-737/":"https://www.boeing.com/commercial/airports/plan-manuals"):"https://infiniteflight.com/fleet/"+(id==="737-max-8"?"737-8-max":id),
  manufacturerWeightReference:BOEING_REFERENCE_PROFILES[id],
  candidateProfile:BOEING_CANDIDATE_PROFILES[id],
  structuralMzfwKg:null,
  turn90Kt,acceleration,deceleration,straightKt
})])));
export const BOEING_LEGACY_PERFORMANCE_PROFILES=legacyProfiles;
const activeLegacyProfiles=Object.freeze(Object.fromEntries(BOEING_ACTIVATED_IDS.map(id=>{
 const legacy=legacyProfiles[id],seats=legacy.maxPassengers??IF_PASSENGER_LIMITS[id];
 if(!legacy||!Number.isSafeInteger(seats))throw Error("Missing released Boeing cabin baseline "+id);
 const fields=boeingCalibrationFields({id,maxPassengers:seats,role:seats===0?"cargo":"passenger"});
 return [id,Object.freeze({...legacy,...fields,boeingProfileActive:true})];
})));
export const BOEING_PROFILES=Object.freeze({...legacyProfiles,...BOEING_NEW_PROFILES,...activeLegacyProfiles});
export const BOEING_ICON_TYPES=Object.freeze(Object.fromEntries(Object.entries(legacyProfiles).filter(([id])=>id!=="777f").map(([id,p])=>[p.icao,id])));
