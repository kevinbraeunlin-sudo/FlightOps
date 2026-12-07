// Snapshot clock transformation; preserve the mapped path, pushback and zero
// speed at phase boundaries. Fixed discrete scale is a planning-stage adaptation.
export const TAXI_SCALES=Object.freeze([85,70,55]);
export function taxiControlTiming(plan,version,scale){
 if(!TAXI_SCALES.includes(scale)||![3,4].includes(version))throw Error("Invalid taxi control scale");
 const base=plan.durationMs;
 const push=version===4?(plan.reverse?.durationMs||0):Math.round((plan.segments.filter(s=>s.phase==="Pushback").at(-1)?.end||0)*1000);
 const durationMs=push+Math.round((base-push)*100/scale);
 if(!Number.isSafeInteger(push)||push<0||push>=base||durationMs>45*60000)throw Error("Traffic taxi duration outside range");
 return {version:1,scale,plannedMs:base,pushMs:push,durationMs};
}
export function controlledTaxiTime(control,elapsed){
 if(!control||elapsed<=control.pushMs)return {elapsed,scale:1};
 return {elapsed:Math.min(control.plannedMs,control.pushMs+(elapsed-control.pushMs)*control.scale/100),scale:control.scale/100};
}
export function validateTaxiOutObservation(raw,flight){
 const g=flight.groundDeparture;
 if(!g||raw?.version!==1||raw.outAt!==flight.departure||raw.takeoffAt!==flight.departure+g.durationMs||raw.plannedMs!==(g.runwayHold?.plannedMs??g.trafficControl?.plannedMs??g.durationMs)||raw.actualMs!==raw.takeoffAt-raw.outAt)throw Error("Invalid simulated taxi-out observation");
 return {version:1,outAt:raw.outAt,takeoffAt:raw.takeoffAt,plannedMs:raw.plannedMs,actualMs:raw.actualMs};
}
export function observeTaxiOut(f,at){
 if(f.taxiOutObservation||f.aircraftId==null||!f.motionProfile||!f.groundDeparture)return f;
 const g=f.groundDeparture,takeoffAt=f.departure+g.durationMs;
 if(at<takeoffAt)return f;
 return {...f,taxiOutObservation:{version:1,outAt:f.departure,takeoffAt,plannedMs:g.runwayHold?.plannedMs??g.trafficControl?.plannedMs??g.durationMs,actualMs:takeoffAt-f.departure}};
}
