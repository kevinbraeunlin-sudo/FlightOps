import {getAircraft} from "./aircraft.js";
import {learnedTurnaroundMinutes} from "./blockHistory.js";
// Initial game planning allowances (minutes), not certified aircraft minimums.
// Full-service conservative defaults, informed by EUROCONTROL category data.
const DEFAULTS={
 "a318-100":[60,25],"a319-100":[60,25],"a320-200":[60,30],"a320neo":[60,30],"a321-200":[70,35],"a321neo":[70,35],"a220-300":[55,25],
 "737-700":[55,25],"737-800":[60,30],"737-max-8":[60,30],"737-900":[65,35],"757-200":[75,35],
 "crj-200":[40,20],"crj-700":[45,20],"crj-900":[50,25],"crj-1000":[50,25],"dash-8-q400":[45,20],"e175":[50,25],"e190":[55,25],
 "a330-200":[100,40],"a330-300":[105,45],"a330-800neo":[100,40],"a330-900neo":[110,45],
 "a350-900":[105,45],"a350-1000":[120,50],"a380-800":[150,65],
 "777-200er":[110,45],"777-200lr":[115,45],"777-300er":[120,50],"787-8":[95,40],"787-9":[105,45],"787-10":[115,50],
 "747-200":[120,50],"747-400":[135,55],"747-8":[135,55],"dc-10":[105,45],"md-11":[110,45],
 "777f":[120,0],"dc-10f":[110,0],"md-11f":[120,0]
};
export function defaultGroundTiming(modelId){
 const model=getAircraft(modelId);
 if(!model?.marketEligible)throw Error("Unknown operational aircraft");
 const [turnaround,boarding]=DEFAULTS[modelId]||(model.role==="cargo"?[120,0]:model.role==="wide"?[110,45]:model.role==="regional"?[50,25]:[60,30]);
 return {turnaround,boarding};
}
export function turnaroundPrediction(airportId,modelIds,history=[]){
 const values=modelIds.map(id=>{const base=defaultGroundTiming(id),learned=learnedTurnaroundMinutes(history,airportId,id);return {minutes:learned?Math.max(base.boarding+10,learned.minutes):base.turnaround,boarding:base.boarding,learned:!!learned,samples:learned?.samples||0};});
 if(!values.length)return {minutes:60,boarding:null,source:"estimate",samples:0};
 const count=values.filter(x=>x.learned).length;
 return {minutes:Math.max(...values.map(x=>x.minutes)),boarding:Math.max(...values.map(x=>x.boarding)),source:count===0?"estimate":count===values.length?"learned":"mixed",samples:values.reduce((s,x)=>s+x.samples,0)};
}
