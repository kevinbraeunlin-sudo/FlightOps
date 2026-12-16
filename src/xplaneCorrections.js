import {CODE_LIMITS} from "./standCodes.js";
// Airport-scoped, versioned corrections. Exact source fingerprint, never nearest stand.
export const XP_CORRECTIONS=Object.freeze([{id:"MMMX-gate26-capacity-v1",airport:"MMMX",kind:"stand-code",name:"T1 Gate 26",coordinates:[-99.07904244,19.43641589],heading:291.5,expected:"C",value:"F",status:"accepted",provenance:"Owner-reported FlightOps simulation capacity"}]);
export function applyXpCorrections(pack,records=XP_CORRECTIONS){
 const capacities=new Map(pack.standCapacities.map(c=>[c.featureId,c])),report=[],seen=new Set();
 for(const r of records.filter(r=>r.airport===pack.code)){
  const matches=pack.features.filter(f=>f.kind==="parking_position"&&f.ref===r.name);
  const f=matches[0],p=f?.geometry?.[0];
  const valid=r.kind==="stand-code"&&Object.hasOwn(CODE_LIMITS,r.value)&&matches.length===1&&p&&p.lon===r.coordinates?.[0]&&p.lat===r.coordinates?.[1]&&f.xpHeading===r.heading&&f.xpMaxCode===r.expected;
  if(r.status!=="accepted"||!valid||seen.has(f?.id)){report.push({id:r.id,status:r.status!=="accepted"?"pending":"conflict"});continue;}
  seen.add(f.id);capacities.set(f.id,{featureId:f.id,code:r.value,source:r.provenance});report.push({id:r.id,status:"applied",featureId:f.id});
 }
 const chart=stageMmmxHeavyChart(pack);
 return {...pack,standCapacities:[...capacities.values()],xpCorrectionReport:report,...(chart?{xpHeavyChart:chart}:{})};
}

// Model-specific chart permissions are staged independently of generic stand size.
export const MMMX_HEAVY_STANDS=[
  {
    "label": "26",
    "name": "T1 Gate 26",
    "lon": -99.07904244,
    "lat": 19.43641589,
    "heading": 291.5,
    "sourceCode": "C",
    "modelIds": [
      "747-8"
    ]
  },
  {
    "label": "33A",
    "name": "T1 Gate 33A",
    "lon": -99.07714815,
    "lat": 19.43748566,
    "heading": 329.99,
    "sourceCode": "F",
    "modelIds": [
      "747-8",
      "a380-800"
    ]
  },
  {
    "label": "35A",
    "name": "T1 Gate 35A",
    "lon": -99.07757611,
    "lat": 19.4381184,
    "heading": 280.51,
    "sourceCode": "F",
    "modelIds": [
      "747-8",
      "a380-800"
    ]
  },
  {
    "label": "41A",
    "name": "North Apron 41A",
    "lon": -99.07265881,
    "lat": 19.44090595,
    "heading": 330,
    "sourceCode": "E",
    "modelIds": [
      "747-8",
      "an-124"
    ]
  },
  {
    "label": "43",
    "name": "North Apron 43",
    "lon": -99.07188223,
    "lat": 19.44133353,
    "heading": 330,
    "sourceCode": "D",
    "modelIds": [
      "747-8"
    ]
  },
  {
    "label": "45",
    "name": "North Apron 45",
    "lon": -99.0706626,
    "lat": 19.44200425,
    "heading": 330,
    "sourceCode": "D",
    "modelIds": [
      "747-8"
    ]
  },
  {
    "label": "46A",
    "name": "North Apron 46A",
    "lon": -99.06988232,
    "lat": 19.44249603,
    "heading": 330,
    "sourceCode": "E",
    "modelIds": [
      "747-8",
      "an-124"
    ]
  }
];
export function stageMmmxHeavyChart(pack,records=MMMX_HEAVY_STANDS){
 if(pack.code!=="MMMX"||pack.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)return null;
 const matches=records.map(r=>{
  const f=pack.features.filter(f=>f.kind==="parking_position"&&f.ref===r.name);
  const s=f[0],p=s?.geometry?.[0],matched=f.length===1&&p?.lon===r.lon&&p?.lat===r.lat&&Math.abs(s.xpHeading-r.heading)<1e-8&&s.xpMaxCode===r.sourceCode;
  return {label:r.label,sourceName:r.name,standId:matched?s.id:null,sourceCode:r.sourceCode,modelIds:[...r.modelIds],status:matched?"matched":"conflict",operational:false};
 });
 const models=["747-8","a380-800","an-124"];
 return {reference:"Owner-supplied simulation charts, MMMX RWY 05R and 23L; 23L sheet dated 8 May 2026, effective 14 May",models,runwayEnds:["05R","23L"],stands:matches,routeStatus:"chart-crosswalk-pending",operational:false,
 arrivalSpecial:{ "05R":["26","41A","43","45","46A"],"23L":["26","43","45","46A"]},
 pushback:[{stands:["33A","35A"],models:["747-8","a380-800"],direction:"south",towOn:"B",release:"start-up point before SEI exit"},{stands:["26"],models:["747-8"],direction:"south",engineStartAfter:"B"}],
 gate35A:{clear:["34","35","36"],adjacent33A:"Code E only per chart; exact occupancy condition requires review"},
 simultaneousTaxi:{heavyOn:"B",restrictedParallel:"C",allowed:"B767 and smaller"},
 runwayCrossing:"Single clearance preferred to avoid holding between runways",
 a380TaxiPower:"Engines 2 and 3; 1 and 4 idle",
 alternateRoute:"Airport authority coordination required"};
}
