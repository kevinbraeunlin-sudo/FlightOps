// Commercial Boeing integration, Dec 2026. Dimensions are representative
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
 ["787-10","B78X",68.28,60.12,6431,.85,43000,null,8,.33,.52,21,"IF"]
];
export const BOEING_PROFILES=Object.freeze(Object.fromEntries(rows.map(([id,icao,lengthM,wingspanM,rangeNm,cruiseMach,ceilingFt,pax,turn90Kt,acceleration,deceleration,straightKt,kind])=>[id,Object.freeze({
  icao,lengthM,wingspanM,rangeNm,cruiseMach,ceilingFt,
  ...(pax!==null?{maxPassengers:pax}:{}),
  geometrySource:"Representative aircraft reference dimensions",
  performanceSource:kind==="IF"?"Infinite Flight fleet reference; game-calibrated movement":"Historical aircraft reference; provisional game baseline",
  passengerSource:kind==="reference"?"Historical reference / game cabin baseline":"Infinite Flight fleet reference",
  source:kind==="reference"?"https://modernairliners.com/boeing-737/":"https://infiniteflight.com/fleet/"+(id==="737-max-8"?"737-8-max":id),
  structuralMzfwKg:null,
  turn90Kt,acceleration,deceleration,straightKt
})])));
export const BOEING_ICON_TYPES=Object.freeze(Object.fromEntries(Object.entries(BOEING_PROFILES).filter(([id])=>id!=="777f").map(([id,p])=>[p.icao,id])));
