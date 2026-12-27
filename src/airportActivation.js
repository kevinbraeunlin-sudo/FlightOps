// POE World Operations II: demand-driven, camera-independent airport activation.
// The worker owns downloads and one world state. No production save mutation.
import {allocateInitialStand,standCatalog} from "./gatePlanning.js";
import {arrivalStandClaims,plausibleArrivalAccess} from "./progressiveArrivalStand.js";
import {runwayBarriers,liveShape,liveShapesConflict,liveRunwayIntrusion} from "./liveAircraftGround.js";
import {runwayConnections} from "./taxiRouting.js";
const MIN=60000;
export const ACTIVATION_INTERVAL_MS=5*MIN,ACTIVATION_LOOKAHEAD_MS=120*MIN,ACTIVATION_RETRY_MS=30*MIN,ACTIVATION_BATCH=2;
const code=a=>a?.icao||a?.ident||String(a?.id);
export function canonicalizeLabAirports(scenario,home,catalog){
 const byCode=new Map(Object.entries(catalog||{}).map(([k,v])=>[k,v?.airport]));
 const resolve=a=>{
  if(a.id===home.id)return {...a,...home};
  const real=byCode.get(code(a));
  return real&&Number.isSafeInteger(real.id)&&Number.isFinite(real.lat)&&Number.isFinite(real.lng)?{...a,...real,zone:a.zone||"UTC"}:a;
 };
 return {...scenario,profile:{...scenario.profile,homebase:resolve(scenario.profile.homebase),fleet:scenario.profile.fleet.map(t=>({...t,location:resolve(t.location)})),routes:scenario.profile.routes.map(r=>({...r,origin:resolve(r.origin),destination:resolve(r.destination)}))},...(scenario.mappedAirports?{mappedAirports:scenario.mappedAirports.map(resolve)}:{})};
}
export function activationDemands(state,scenario){
 const at=state.cursor,active=new Set((scenario.mappedAirports??[scenario.profile.homebase]).map(a=>a.id)),routes=new Map(scenario.profile.routes.map(r=>[r.id,r])),out=new Map();
 function add(a,urgency,due,reason){
  if(!a||active.has(a.id))return;
  const old=out.get(a.id),next={airport:a,urgency,due,reason};
  if(!old||urgency<old.urgency||urgency===old.urgency&&due<old.due)out.set(a.id,next);
 }
 for(const t of state.tails){
  const r=state.records[t.flightKey],route=routes.get(r?.routeId);
  if(!r||!route||r.ghost||r.actual?.IN!=null)continue;
  if(t.phase==="Airborne"||t.phase==="Landing"||t.phase==="Taxi-in"){
   add(route.destination,0,at,"Active arrival");continue;
  }
  if(r.scheduled>at+ACTIVATION_LOOKAHEAD_MS)continue;
  if(t.airportId===route.origin.id)add(route.origin,1,r.scheduled,"Planned departure");
  add(route.destination,2,r.scheduled,"Planned destination");
 }
 return [...out.values()].sort((a,b)=>a.urgency-b.urgency||a.due-b.due||a.airport.id-b.airport.id);
}
export function inspectActivationPack(airport,ground,runways){
 if(ground?.source==="x-plane-apt.dat")throw Error("Native airport requires verified procedure binding");
 if(!ground||ground.airportId!==airport.id||!Number.isFinite(airport.elevationFt)||!Array.isArray(runways)||!runways.some(r=>!r.closed))throw Error("Missing verified airport identity, elevation or runway catalogue");
 const stands=standCatalog(ground,code(airport)).filter(s=>s.position&&s.parkingVersion===2&&s.accessPath?.length);
 if(!ground.features.some(f=>f.kind==="runway"&&!f.area&&runwayConnections(ground,f.id).length))throw Error("No mapped runway-to-taxiway connection");
 if(!stands.length)throw Error("No verified mapped parking positions");
 // Require a directed route from a mapped runway connection to a stand
 // before enabling Ground/Tower. Full aircraft-specific routing still applies.
 if(!stands.some(s=>plausibleArrivalAccess(ground,s,"a320neo")))throw Error("No verified forward runway-to-stand access");
 return stands;
}
// Initial parking only: do not relocate a tail with any actual movement history.
export function locateInitialTails(state,scenario,environment){
 const parked=state.parkedStands??=JSON.parse(JSON.stringify(state.initialStands??{})),history=new Set(Object.values(state.records).filter(r=>r.actual?.OUT!=null||r.actual?.ON!=null).map(r=>r.aircraftId));
 const airports=scenario.mappedAirports??[scenario.profile.homebase],fleet=new Map(scenario.profile.fleet.map(a=>[a.id,a]));
 for(const a of airports){
  const ground=environment.ground[a.id],stands=environment.stands[a.id]??[];
  if(!ground||!stands.length)continue;
  const barriers=runwayBarriers(ground,a);
  for(const t of state.tails.filter(t=>t.airportId===a.id).sort((a,b)=>a.id-b.id)){
   const r=state.records[t.flightKey],aircraft=fleet.get(t.id);
   if(!aircraft||parked[t.id]||history.has(t.id)||r?.groundPreview?.pose||!["Parked","Ground handling","Boarding","Final checks","Ready for departure"].includes(t.phase))continue;
   const {occupied,reservations}=arrivalStandClaims(state,t,a.id);
   const otherShapes=state.tails.flatMap(v=>{const p=state.records[v.flightKey]?.groundPreview?.pose??parked[v.id]?.position;if(v.id===t.id||v.airportId!==a.id||!p||p.airborne)return [];return [liveShape({...p,heading:p.heading??parked[v.id]?.heading??0},v.modelId,a)];});
   let pool=stands.filter(s=>s.position&&s.parkingVersion===2&&s.accessPath?.length);
   while(pool.length){
    const entry=allocateInitialStand(scenario.profile,{...aircraft,location:a},state.cursor,{[a.id]:pool},occupied,reservations);
    if(!entry)break;
    const s=entry.stand,p={...s.position,heading:s.heading};pool=pool.filter(x=>x.id!==s.id);
    if(liveRunwayIntrusion(p,t.modelId,a,barriers).length||liveShapesConflict([liveShape(p,t.modelId,a)],otherShapes))continue;
    state.initialStands[t.id]=s;parked[t.id]=s;
    if(r?.groundPreview?.stage==="Blocked"&&r.groundPreview.reason==="No verified mapped stand")delete r.groundPreview;
    break;
   }
  }
 }
}
export async function activateDueAirports(state,scenario,environment,load,{limit=ACTIVATION_BATCH,progress=()=>{}}={}){
 if(!scenario.dynamicActivation)return false;
 const at=state.cursor;
 if((state.nextAirportActivationAt??-Infinity)>at)return false;
 state.nextAirportActivationAt=at+ACTIVATION_INTERVAL_MS;
 const statuses=state.airportActivation??={},mapped=scenario.mappedAirports??=[scenario.profile.homebase];
 for(const a of mapped)statuses[a.id]??={airportId:a.id,code:code(a),status:"Active",activatedAt:at};
 let changed=false,attempted=0;
 for(const d of activationDemands(state,scenario)){
  const a=d.airport,old=statuses[a.id];
  if(old?.retryAt>at)continue;
  if(a.scheduled!==true){statuses[a.id]={airportId:a.id,code:code(a),status:"Unavailable",reason:"No verified scheduled-service airport catalogue identity",retryAt:at+ACTIVATION_RETRY_MS};continue;}
  if(attempted>=limit)break;
  attempted++;
  try{
   progress("Activating "+code(a)+" · "+d.reason);
   const p=await load(a),runways=p.runways??environment.runways[a.id],stands=inspectActivationPack(a,p.ground,runways);
   environment.ground[a.id]=p.ground;environment.runways[a.id]=runways;environment.stands[a.id]=stands;
   environment.runwayConditions??={};environment.runwayConditions[a.id]=scenario.runwayCondition??"Dry";
   mapped.push(a);statuses[a.id]={airportId:a.id,code:code(a),status:"Active",activatedAt:at,reason:d.reason,stands:stands.length};changed=true;
  }catch(e){statuses[a.id]={airportId:a.id,code:code(a),status:e?.unavailable?"Not published":"Unavailable",reason:String(e?.message||e).slice(0,240),attempts:(old?.attempts??0)+1,retryAt:at+ACTIVATION_RETRY_MS};}
 }
 locateInitialTails(state,scenario,environment);
 return changed;
}
export function activationDepartureWait(state,record,tail,scopes){
 if(!record.ghost&&!scopes.has(record.destinationId))return "Destination airport package not active";
 if(!(state.parkedStands??state.initialStands)[tail.id]?.position)return "Waiting for verified initial parking position";
 return null;
}
