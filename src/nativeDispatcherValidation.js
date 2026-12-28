// Explicit real-source integration verification. Not player admission.
// Only the verification runner supplies this environment; normal browser
// acquisition does not create it. All movement remains in the normal POE.
import {nativeActivationCandidate,NATIVE_ACTIVATION_SCOPE,NATIVE_MUNICH_VERIFICATION_SCOPE,NATIVE_MUNICH_VERIFICATION_SOURCES,matchNativeActivation} from "./nativeAirportActivation.js";
import {airportAdmission} from "./airportAdmission.js";
import {nativeFleetStandAssignments} from "./nativeFleetAdmission.js";
const hash=/^[a-f0-9]{64}$/;
export function nativeDispatcherValidation(profile,mappedAirports,environment){
 const v=environment?.nativeValidation;
 const native=mappedAirports.filter(a=>environment?.ground?.[a.id]?.source==="x-plane-apt.dat");
 if(v==null){if(native.length)throw Error("Native POE activation requires verified procedure binding");return null;}
 const operational=v.kind==="admitted-native-v1";
 const munich=!operational&&v.kind==="canonical-native-verification"&&native.some(a=>a.icao==="EDDM");
 const scope=munich?NATIVE_MUNICH_VERIFICATION_SCOPE:operational?{...NATIVE_ACTIVATION_SCOPE,EDDM:NATIVE_MUNICH_VERIFICATION_SCOPE.EDDM}:NATIVE_ACTIVATION_SCOPE;
 if(!operational&&v.kind!=="canonical-native-verification"||native.length!==mappedAirports.length||native.length!==2||!Array.isArray(v.packages)||v.packages.length!==native.length||new Set(native.map(a=>a.icao)).size!==2||!native.every(a=>Object.hasOwn(scope,a.icao)))throw Error("Invalid native verification scope");
 if(munich&&(!native.every(a=>NATIVE_MUNICH_VERIFICATION_SOURCES[a.icao].airportId===a.id)||!profile.fleet.length||!profile.fleet.every(t=>["777-300er","787-9"].includes(t.modelId))))throw Error("Invalid canonical Munich verification fleet or airport");
 if(operational)nativeFleetStandAssignments(profile);
 const packages=new Map(),stands={},models=new Map(),cases=[];
 for(const a of native){
  const entries=v.packages.filter(x=>x.candidate?.airportId===a.id),item=entries[0],c=item?.candidate;
  if(entries.length!==1||!hash.test(item.packageSha)||c.icao!==a.icao||c.pack!==environment.ground[a.id]||(c.runways!==environment.runways[a.id]&&JSON.stringify(c.runways)!==JSON.stringify(environment.runways[a.id])))throw Error("Native verification package identity changed");
  if(munich&&(c.sourceSha!==NATIVE_MUNICH_VERIFICATION_SOURCES[a.icao].sourceSha||c.procedures?.length!==scope[a.icao].length))throw Error("Munich verification source or procedure scope changed");
  const checked=nativeActivationCandidate(a,c.sourceSha,c.pack,c.procedures,scope[a.icao]);
  if(checked.status!=="candidate-ready"||c.status!==checked.status||JSON.stringify(c.combinations)!==JSON.stringify(checked.combinations)||c.operational!==false||c.productionReady!==false)throw Error("Native verification package incomplete");
  const match=operational?matchNativeActivation(c,item.packageSha,a,airportAdmission):null;
  if(operational&&!match)throw Error("Native package not admitted");
  const procedures=c.procedures.filter(p=>!operational||match.combinations.some(x=>x.modelId===p.modelId&&x.standId===p.standId&&x.direction==="departure"&&x.runwayEnd===p.departure.runwayEnd)&&match.combinations.some(x=>x.modelId===p.modelId&&x.standId===p.standId&&x.direction==="arrival"));
  packages.set(a.id,{...c,procedures});
  const list=procedures.filter(p=>profile.fleet.some(t=>t.modelId===p.modelId));
  stands[a.id]=[];
  for(const p of list){
   const s=p.arrival.stands.find(s=>s.id===p.standId);
   if(!s||stands[a.id].some(x=>x.id===s.id))throw Error("Ambiguous native verification stand");
   stands[a.id].push(s);models.set(a.id+":"+s.id,p.modelId);
  }
 }
 for(const r of profile.routes.filter(r=>r.enabled)){
  const from=packages.get(r.origin.id),to=packages.get(r.destination.id);
  if(!from||!to||from===to)throw Error("Unsupported native verification route");
  if(operational)airportAdmission.requireRoute(r.origin,r.destination,r.modelIds);
  for(const modelId of r.modelIds){
   const departures=from.procedures.filter(p=>p.modelId===modelId),arrivals=to.procedures.filter(p=>p.modelId===modelId);
   if(departures.length!==1||arrivals.length!==1)throw Error("Native verification model outside candidate scope");
   const key=from.airportId+":"+to.airportId+":"+modelId;
   if(cases.some(x=>x.key===key))continue;
   cases.push({key,departure:departures[0].departure,arrival:arrivals[0].arrival,air:{originId:from.airportId,destinationId:to.airportId,destinationFetchedAt:to.pack.fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false}});
  }
 }
 const eligible=(airportId,s,modelId)=>models.get(airportId+":"+s.id)===modelId&&stands[airportId]?.some(x=>JSON.stringify(x)===JSON.stringify(s));
 return {stands,eligible,context:{towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingCases:cases.map(({key,...c})=>c)}};
}
// Include actual prepared procedures, not only a claimed digest, in saved
// environment signatures. Existing legacy signatures remain unchanged.
export function nativeVerificationSignature(airportId,environment){
 if(environment?.nativeValidation==null)return null;
 const matches=environment.nativeValidation.packages?.filter(x=>x.candidate?.airportId===airportId);
 if(matches?.length!==1)throw Error("Missing native verification package");
 const {packageSha,candidate}=matches[0];
 return [environment.nativeValidation.kind,packageSha,candidate.sourceSha,candidate.combinations,candidate.procedures];
}
