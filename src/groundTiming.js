import {getAircraft} from "./aircraft.js";
import {learnedGroundService} from "./blockHistory.js";
// Initial game planning allowances (minutes), not certified aircraft minimums.
// Full-service conservative defaults, informed by EUROCONTROL category data.
const DEFAULTS={
 "737-100":[50,25], "737-200":[50,25], "737-max-7":[55,25], "737-max-9":[65,35], "737-max-10":[70,35], "747-100":[120,50], "747-300":[130,55], "747sp":[110,45], "757-300":[80,40], "767-200":[85,40], "767-200er":[90,40], "767-300":[95,40], "767-300er":[100,45], "767-300f":[110,0], "767-400er":[105,45], "777-200":[105,45], "777-300":[120,50],
 "a318-100":[60,25],"a319-100":[60,25],"a320-200":[60,30],"a320neo":[60,30],"a321-200":[70,35],"a321neo":[70,35],"a220-300":[55,25],
 "737-300":[55,25],"737-400":[60,30],"737-500":[55,25],"737-600":[55,25],"737-700":[55,25],"737-800":[60,30],"737-max-8":[60,30],"737-900":[65,35],"757-200":[75,35],
 "crj-200":[40,20],"crj-700":[45,20],"crj-900":[50,25],"crj-1000":[50,25],"dash-8-100":[35,15],"dash-8-200":[35,15],"dash-8-300":[40,20],"dash-8-q400":[45,20],"e175":[50,25],"e190":[55,25],
 "a330-200":[100,40],"a330-300":[105,45],"a330-800neo":[100,40],"a330-900neo":[110,45],
 "a350-900":[105,45],"a350-1000":[120,50],"a380-800":[150,65],
 "777-200er":[110,45],"777-200lr":[115,45],"777-300er":[120,50],"787-8":[95,40],"787-9":[105,45],"787-10":[115,50],
 "747-200":[120,50],"747-400":[135,55],"747-8":[135,55],"dc-10":[105,45],"md-11":[110,45],
 "777f":[120,0],"dc-10f":[110,0],"md-11f":[120,0]
};
export function defaultGroundTiming(modelId){
 const model=getAircraft(modelId);
 if(!model?.marketEligible)throw Error("Unknown operational aircraft");
 const calibrated=model.profileStatus==="provisional-game-calibration"?[model.turnaroundSuggestionMinutes,Math.min(model.turnaroundSuggestionMinutes-15,model.role==="wide"?45:25)]:null;
 const [turnaround,boarding]=DEFAULTS[modelId]||calibrated||(model.role==="cargo"?[120,0]:model.role==="wide"?[110,45]:model.role==="regional"?[50,25]:[60,30]);
 return {turnaround,boarding};
}

export const GROUND_TASKS=Object.freeze([
 {id:"deboard",label:"Deboarding"},{id:"unload",label:"Baggage / cargo unloading"},
 {id:"clean",label:"Cabin cleaning"},{id:"catering",label:"Catering"},
 {id:"fuel",label:"Refueling"},{id:"load",label:"Baggage / cargo loading"},
 {id:"board",label:"Boarding"},{id:"checks",label:"Final checks"}
]);
export function ownedModelIds(profile){return [...new Set((profile.fleet||[]).map(a=>a.modelId))];}
export function validateOwnedSchedule(profile,route){
 const owned=new Set(ownedModelIds(profile));
 if(!route.modelIds?.length||route.modelIds.some(id=>!owned.has(id)))throw Error("Choose only aircraft types you already own.");
 return route;
}
export function defaultGroundProfile(modelId){
 const base=defaultGroundTiming(modelId),cargo=getAircraft(modelId).role==="cargo",final=5;
 const prep=base.turnaround-base.boarding-final;
 const deboard=cargo?0:Math.min(20,Math.max(5,Math.round(prep*.35/5)*5));
 const clean=cargo?0:prep-deboard;
 const unload=cargo?Math.floor(prep*.4):Math.min(prep,Math.max(deboard,Math.round(prep*.45)));
 const boardStart=prep;
 const tasks=[
 {id:"deboard",start:0,duration:deboard},{id:"unload",start:0,duration:unload},
 {id:"clean",start:deboard,duration:clean},{id:"catering",start:deboard,duration:cargo?0:Math.max(5,clean-5)},
 {id:"fuel",start:deboard,duration:cargo?Math.floor(prep*.75):clean},
 {id:"load",start:unload,duration:base.turnaround-final-unload},
 {id:"board",start:boardStart,duration:base.boarding},{id:"checks",start:base.turnaround-final,duration:final}];
 return {modelId,tasks};
}
export function groundProfileStats(profile){
 const tasks=profile.tasks,active=tasks.filter(t=>t.duration>0);
 return {minutes:Math.max(0,...active.map(t=>t.start+t.duration)),boarding:tasks.find(t=>t.id==="board")?.duration||0};
}
export function validateGroundProfile(value){
 const model=getAircraft(value?.modelId);
 if(!model?.marketEligible||!Array.isArray(value.tasks)||value.tasks.length!==GROUND_TASKS.length)throw Error("Invalid ground profile");
 const cargo=model.role==="cargo",tasks=GROUND_TASKS.map(k=>{
 const t=value.tasks.find(x=>x?.id===k.id);
 const unused=cargo&&["deboard","clean","catering","board"].includes(k.id);
 if(!t||!Number.isInteger(t.start)||t.start<0||t.start>720||!Number.isInteger(t.duration)||t.duration<(unused?0:1)||t.duration>360||unused&&t.duration!==0||t.start+t.duration>720)throw Error("Invalid "+k.label+" timing");
 return {id:k.id,start:t.start,duration:t.duration};
 });
 const by=Object.fromEntries(tasks.map(t=>[t.id,t])),end=id=>by[id].start+by[id].duration;
 for(const id of ["clean","catering","fuel"])if(by[id].duration&&by[id].start<end("deboard"))throw Error(id+" must start after deboarding");
 if(by.load.start<end("unload"))throw Error("Loading must follow unloading");
 if(!cargo&&by.board.start<Math.max(end("clean"),end("catering"),end("fuel"),end("deboard")))throw Error("Boarding must follow deboarding, cleaning, catering and refueling");
 if(by.checks.start<Math.max(...tasks.filter(t=>t.id!=="checks"&&t.duration>0).map(t=>t.start+t.duration)))throw Error("Final checks must follow all servicing tasks");
 return {modelId:model.id,tasks};
}
// Scale the existing validated task timeline, not a second turnaround field.
// Rounding shared endpoints preserves ordering; validation rejects impossible
// durations or dependencies instead of silently clamping the target.
export function resizeGroundProfile(profile,minutes){
 const base=validateGroundProfile(profile),old=groundProfileStats(base).minutes;
 if(!Number.isInteger(minutes)||minutes<1||minutes>720||old<1)throw Error("Choose a valid turnaround in minutes");
 if(minutes===old)return base;
 const at=n=>Math.round(n*minutes/old);
 const scaled=validateGroundProfile({...base,tasks:base.tasks.map(t=>({id:t.id,start:at(t.start),duration:at(t.start+t.duration)-at(t.start)}))});
 if(groundProfileStats(scaled).minutes!==minutes)throw Error("Turnaround cannot be represented by this task profile");
 return scaled;
}
export function validateGroundProfiles(value,fleet=[]){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>100)throw Error("Invalid ground profiles");
 const owned=new Set(fleet.map(a=>a.modelId)),seen=new Set();
 return value.map(p=>{const v=validateGroundProfile(p);if(!owned.has(v.modelId)||seen.has(v.modelId))throw Error("Invalid owned aircraft ground profile");seen.add(v.modelId);return v;});
}
export function saveGroundProfile(profile,value){
 const v=validateGroundProfile(value),list=validateGroundProfiles(profile.groundProfiles,profile.fleet);
 return {...profile,groundProfiles:validateGroundProfiles([...list.filter(p=>p.modelId!==v.modelId),v],profile.fleet)};
}
export function getGroundProfile(profile,modelId){return (profile.groundProfiles||[]).find(p=>p.modelId===modelId)||defaultGroundProfile(modelId);}
export function turnaroundPrediction(airportId,modelIds,history=[],profiles=[]){
 const values=modelIds.map(id=>{
 const custom=profiles.find(p=>p.modelId===id),base=groundProfileStats(custom||defaultGroundProfile(id)),learned=learnedGroundService(history,id).turnaround;
 const useLearned=!custom&&learned&&learned.minutes>=base.minutes;
 return {minutes:useLearned?learned.minutes:base.minutes,boarding:base.boarding,source:custom?"custom":useLearned?"learned":"estimate",samples:useLearned?learned.samples:0};
 });
 if(!values.length)return {minutes:60,boarding:null,source:"estimate",samples:0};
 const sources=new Set(values.map(v=>v.source));
 return {minutes:Math.max(...values.map(x=>x.minutes)),boarding:Math.max(...values.map(x=>x.boarding)),source:sources.size===1?values[0].source:"mixed",samples:values.reduce((s,x)=>s+x.samples,0)};
}

 // Arrival-only service keeps the configured unloading and cleaning tasks.
 // Later departure tasks are conservatively rebased as a separate preparation window.
export function arrivalServiceTiming(profile,modelId,fullMinutes){
 const tasks=getGroundProfile(profile,modelId).tasks.filter(t=>t.duration>0);
 const arrival=tasks.filter(t=>["deboard","unload","clean"].includes(t.id));
 const prep=tasks.filter(t=>!["deboard","unload","clean"].includes(t.id));
 const cleanupMinutes=Math.max(0,...arrival.map(t=>t.start+t.duration));
 const preparationMinutes=prep.length?Math.max(1,Math.max(...prep.map(t=>t.start+t.duration))-Math.min(...prep.map(t=>t.start)),fullMinutes-cleanupMinutes):0;
 return {cleanupMinutes,preparationMinutes};
}
