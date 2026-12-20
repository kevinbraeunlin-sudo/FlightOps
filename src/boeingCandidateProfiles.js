// Explicit candidate profiles for offline review and later isolated activation tests.
// Candidate records alone do not authorize activation; explicit release selects the active overlay. Keep model IDs,
// prices, cabins and motion unchanged. Supplemental examples are not mixed into manufacturer tables.
import {BOEING_REFERENCE_PROFILES} from "./boeingReferenceProfiles.js";
import {boeingCandidateAcceptance} from "./boeingCandidateAcceptance.js";
const supplemental={
 "737-max-7": [
  43350,
  "Boeing 737 MAX Crew Learning Edge, June 2018, typical configuration",
  "https://studylib.net/doc/28245065/910447078-737max-crew-learning-edge-cle",
  "manufacturer-training-example"
 ],
 "737-max-8": [
  47085,
  "Ethiopian Airlines fleet, example operating configuration",
  "https://cargo.ethiopianairlines.com/about-us/facility-and-fleets/our-fleet",
  "airline-example"
 ],
 "737-max-9": [
  47850,
  "Boeing 737 MAX Crew Learning Edge, June 2018, typical configuration",
  "https://studylib.net/doc/28245065/910447078-737max-crew-learning-edge-cle",
  "manufacturer-training-example"
 ],
 "737-max-10": [
  50000,
  "FlightOps provisional estimate; no reliable variant OEW located",
  null,
  "game-estimate"
 ],
 "777-200lr": [
  145150,
  "Boeing D6-58329-2 August 2009 p9, approximate specification OEW",
  "https://studylib.net/doc/18066967/2.0-airplane-description-2.1-general-characteristics",
  "manufacturer-planning-example"
 ],
 "777-300er": [
  167829,
  "Boeing D6-58329-2 August 2009 p9, approximate specification OEW",
  "https://studylib.net/doc/18066967/2.0-airplane-description-2.1-general-characteristics",
  "manufacturer-planning-example"
 ],
 "777f": [
  144379,
  "Boeing D6-58329-2 August 2009 p9, approximate specification OEW",
  "https://studylib.net/doc/18066967/2.0-airplane-description-2.1-general-characteristics",
  "manufacturer-planning-example"
 ],
 "787-8": [
  120000,
  "Secondary type summary; representative, not specific operator",
  "https://en.wikipedia.org/wiki/Boeing_787_Dreamliner",
  "secondary-example"
 ],
 "787-9": [
  129975,
  "Ethiopian Airlines fleet, example operating configuration",
  "https://cargo.ethiopianairlines.com/about-us/facility-and-fleets/our-fleet",
  "airline-example"
 ],
 "787-10": [
  135500,
  "Secondary type summary; representative, not specific operator",
  "https://en.wikipedia.org/wiki/Boeing_787_Dreamliner",
  "secondary-example"
 ]
};
const alternate={
 "747sp": [
  315700,
  215465,
  192776,
  318875
 ],
 "747-100": [
  333400,
  265350,
  238816,
  334750
 ],
 "747-200": [
  377842,
  285762,
  247207,
  379202
 ],
 "747-300": [
  377842,
  285762,
  247207,
  379202
 ]
};
const caa="https://www.caa.co.uk/Documents/Download/3934/ca692457-336e-4190-840e-cd26cf498935/3952";
// id -> approach IAS, rotation, roll seconds, climb fpm, climb/descent IAS, turnaround min.
// Game-designed parameters (not published V-speeds or certified runway performance).
// 747 classic approach comparison and MAX7 approach are sourced as noted below.
const motion={
 "737-100": [
  128,
  135,
  36,
  1950,
  270,
  260,
  40
 ],
 "737-200": [
  132,
  140,
  38,
  1950,
  270,
  265,
  40
 ],
 "737-300": [
  132,
  140,
  36,
  2150,
  280,
  270,
  40
 ],
 "737-400": [
  138,
  146,
  40,
  2050,
  280,
  270,
  45
 ],
 "737-500": [
  130,
  138,
  35,
  2200,
  280,
  270,
  40
 ],
 "737-600": [
  130,
  138,
  34,
  2250,
  280,
  270,
  40
 ],
 "737-700": [
  133,
  141,
  36,
  2200,
  280,
  270,
  45
 ],
 "737-800": [
  140,
  147,
  40,
  2050,
  280,
  270,
  45
 ],
 "737-900": [
  144,
  150,
  42,
  1900,
  280,
  270,
  50
 ],
 "737-max-7": [
  135,
  140,
  35,
  2250,
  280,
  270,
  45
 ],
 "737-max-8": [
  140,
  147,
  39,
  2100,
  280,
  270,
  45
 ],
 "737-max-9": [
  144,
  151,
  43,
  1950,
  280,
  270,
  50
 ],
 "737-max-10": [
  146,
  154,
  45,
  1850,
  280,
  270,
  55
 ],
 "747sp": [
  137,
  150,
  49,
  1650,
  290,
  290,
  85
 ],
 "747-100": [
  141,
  155,
  54,
  1450,
  290,
  290,
  90
 ],
 "747-200": [
  141,
  159,
  57,
  1400,
  290,
  290,
  95
 ],
 "747-300": [
  143,
  161,
  57,
  1400,
  290,
  290,
  100
 ],
 "747-400": [
  150,
  162,
  54,
  1550,
  300,
  290,
  100
 ],
 "747-8": [
  153,
  165,
  57,
  1550,
  300,
  290,
  110
 ],
 "757-200": [
  137,
  145,
  35,
  2350,
  290,
  280,
  55
 ],
 "757-300": [
  144,
  152,
  42,
  2100,
  290,
  280,
  65
 ],
 "767-200": [
  136,
  145,
  40,
  2000,
  290,
  280,
  65
 ],
 "767-200er": [
  141,
  152,
  45,
  1800,
  290,
  280,
  70
 ],
 "767-300": [
  140,
  150,
  43,
  1900,
  290,
  280,
  70
 ],
 "767-300er": [
  145,
  155,
  47,
  1750,
  290,
  280,
  80
 ],
 "767-300f": [
  145,
  155,
  47,
  1750,
  290,
  280,
  85
 ],
 "767-400er": [
  147,
  158,
  50,
  1650,
  290,
  280,
  85
 ],
 "777-200": [
  145,
  154,
  44,
  1900,
  300,
  290,
  90
 ],
 "777-200er": [
  147,
  157,
  48,
  1800,
  300,
  290,
  95
 ],
 "777-200lr": [
  150,
  160,
  52,
  1700,
  300,
  290,
  105
 ],
 "777-300": [
  150,
  160,
  50,
  1750,
  300,
  290,
  100
 ],
 "777-300er": [
  152,
  162,
  53,
  1700,
  300,
  290,
  110
 ],
 "777f": [
  151,
  161,
  53,
  1700,
  300,
  290,
  105
 ],
 "787-8": [
  141,
  150,
  42,
  2050,
  300,
  290,
  80
 ],
 "787-9": [
  145,
  153,
  45,
  1950,
  300,
  290,
  90
 ],
 "787-10": [
  148,
  157,
  48,
  1850,
  300,
  290,
  95
 ]
};
export const BOEING_CANDIDATE_PROFILES=Object.freeze(Object.fromEntries(Object.entries(BOEING_REFERENCE_PROFILES).map(([id,r])=>{
 const o=supplemental[id],a=alternate[id],m=motion[id];
 const emptyWeightKg=r.emptyWeightKg??o?.[0],fuelKg=r.fuelKg??Math.round(r.fuelCapacityL*.8),maxRampWeightKg=r.maxRampWeightKg??r.mtowKg+Math.round(3000*.45359237);
 const [approachIAS,rotationKt,takeoffSeconds,climbFpm,climbIAS,descentIAS,turnaroundSuggestionMinutes]=m;
 if(!(emptyWeightKg>0&&emptyWeightKg<r.structuralMzfwKg&&r.structuralMzfwKg<=r.mlwKg&&r.mlwKg<=r.mtowKg&&r.mtowKg<=maxRampWeightKg&&fuelKg>0&&m.every(x=>Number.isFinite(x)&&x>0)))throw Error("Invalid Boeing candidate "+id);
 return [id,Object.freeze({modelId:id,status:"candidate-not-active",mtowKg:r.mtowKg,mlwKg:r.mlwKg,structuralMzfwKg:r.structuralMzfwKg,maxRampWeightKg,emptyWeightKg,fuelKg,fuelCapacityL:r.fuelCapacityL,passengerWeightKg:100,emptyWeightSource:r.emptyWeightKg!=null?r.weightSource:o[2],emptyWeightNote:r.emptyWeightKg!=null?"Manufacturer reference example":o[1],emptyWeightStatus:r.emptyWeightKg!=null?"manufacturer-planning-example":o[3],fuelStatus:r.fuelKg==null?"game-density-estimate":"manufacturer-reference",fuelDensityKgL:r.fuelKg==null?.8:null,rampStatus:r.maxRampWeightKg==null?"game-estimate-3000-lb-margin":"manufacturer-reference",alternativeStructuralReference:a?Object.freeze({mtowKg:a[0],mlwKg:a[1],structuralMzfwKg:a[2],maxRampWeightKg:a[3],source:caa+"#page="+(id==="747-100"?9:10),note:"UK CAA March 2026 maximum masses; different reference configuration; not combined with planning limits"}):null,approachIAS,rotationKt,takeoffSeconds,climbFpm,climbIAS,descentIAS,turnaroundSuggestionMinutes,performanceSource:"FlightOps provisional game calibration; not approved aircraft performance",approachReference:id.startsWith("747")&&a?"Boeing StartupBoeing May 2007 all-passenger comparison, p19":id==="737-max-7"?"Boeing CLE June 2018 typical approach example":null,weightSource:r.weightSource})];
})));
// Pure preview. Never silently shrink an existing cabin or approve a saved aircraft.
export function reviewBoeingCandidate(model){
 const p=BOEING_CANDIDATE_PROFILES[model?.id];if(!p)return null;
 const seats=model.role==="cargo"?0:model.maxPassengers;if(!Number.isSafeInteger(seats)||seats<0)throw Error("Missing current cabin capacity");
 const payloadKg=p.structuralMzfwKg-p.emptyWeightKg,maxCandidatePassengers=Math.floor(payloadKg/p.passengerWeightKg),seatPayloadKg=seats*p.passengerWeightKg;
 return Object.freeze({...p,currentSeats:seats,payloadKg,maxCandidatePassengers,seatPayloadKg,cabinMigrationRequired:seatPayloadKg>payloadKg,cargoBudgetKg:Math.max(0,Math.floor(Math.min(payloadKg-seatPayloadKg,p.mtowKg*.06)/100)*100),acceptance:boeingCandidateAcceptance(model.id),activationBlocked:model.boeingProfileActive!==true});
}

// The production release and isolated candidate tests use the same fields.
// No replacement of identity, cabin cap, price, geometry, taxi dynamics or existing service defaults.
export function boeingCalibrationFields(model){
 const p=reviewBoeingCandidate(model);if(!p||p.cabinMigrationRequired)throw Error("Boeing calibration cabin conflict "+model.id);
 const fields=["mtowKg","mlwKg","structuralMzfwKg","maxRampWeightKg","emptyWeightKg","fuelKg","fuelCapacityL","passengerWeightKg","approachIAS","rotationKt","takeoffSeconds","climbFpm","climbIAS","descentIAS","turnaroundSuggestionMinutes"];
 return Object.freeze({...Object.fromEntries(fields.map(k=>[k,p[k]])),cargoKg:p.cargoBudgetKg,profileStatus:"provisional-game-calibration",passengerWeightVerified:false,emptyWeightInferred:true,fuelReadingUncertain:p.fuelStatus!=="manufacturer-reference",weightSource:p.weightSource,performanceSource:p.performanceSource,weightVariant:BOEING_REFERENCE_PROFILES[model.id].weightVariant,fuelProfileSource:p.fuelStatus});
}
