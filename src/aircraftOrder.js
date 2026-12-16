import {getAircraft} from "./aircraft.js";
import {defaultCabin,validateCabin,validateStoredCabin,CABIN_CLASSES} from "./cabin.js";
// Historical manufacturer configurations, not a promise of availability in IF.
// Sources: https://www.airbus.com/en/products-services/commercial-aircraft/passenger-aircraft/a320-family
// https://build.airbus.com/2-template-a320neo/
// https://www.mtu.de/engines/commercial-aircraft-engines/narrowbody-and-regional-jets/pw6000/
// https://www.aircraft.airbus.com/en/aircraft/a350/a350-1000
// https://www.aircraft.airbus.com/en/newsroom/press-releases/2022-04-china-southern-airlines-upgrades-48-of-its-a320-and-a321-aircraft-with-sharklets
const o=(id,label,price=0)=>({id,label,price});
const engine=(options)=>({id:"engine",label:"Engine",options});
const wing=(options)=>({id:"wingtip",label:"Wingtip",options});
const neo=[engine([o("leap","CFM LEAP-1A"),o("pw1100","Pratt & Whitney PW1100G-JM",350000)]),wing([o("sharklet","Sharklets")])];
const ceoWing=wing([o("fence","Wingtip fences"),o("sharklet","Sharklets (eligible airframes)",450000)]);
const catalogue={
 "a318-100":[engine([o("cfm56","CFM56-5B"),o("pw6000","PW6000 (historical variant)",200000)])],
 "a319-100":[ceoWing],"a320-200":[ceoWing],"a321-200":[ceoWing],
 "a320neo":neo,"a321neo":neo,
 "a330-800neo":[engine([o("trent7000","Rolls-Royce Trent 7000")])],
 "a330-900neo":[engine([o("trent7000","Rolls-Royce Trent 7000")])],
 "a350-900":[engine([o("xwb84","Rolls-Royce Trent XWB-84")])],
 "a350-1000":[engine([o("xwb97","Rolls-Royce Trent XWB-97")])]
};
export const aircraftOptions=id=>catalogue[id]||[];
export function defaultOptions(id){return Object.fromEntries(aircraftOptions(id).map(g=>[g.id,g.options[0].id]));}
export function validateOptions(id,value=defaultOptions(id)){
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid aircraft options");
 const groups=aircraftOptions(id);
 if(Object.keys(value).length!==groups.length||groups.some(g=>!g.options.some(o=>o.id===value[g.id])))throw Error("Invalid aircraft option for selected model");
 return Object.fromEntries(groups.map(g=>[g.id,value[g.id]]));
}
// Provisional game surcharges above the base economy-equipped aircraft.
// Not seat catalogue prices, no retrospective charge for legacy fleets.
const cabinCosts={economy:{standard:0},premium:{standard:2000,extra:3500},business:{recliner:6000,lieflat:15000},first:{suite:30000,"large-suite":45000}};
// Shared class-level surcharge calculation; not a retrofit quote.
export function cabinUpgradeBreakdown(model,cabin){
 const seats=validateCabin(model,cabin);
 const classes=Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,seats[c.id].count*cabinCosts[c.id][seats[c.id].style]]));
 return {classes,total:Object.values(classes).reduce((a,b)=>a+b,0)};
}
export function orderQuote(model,cabin,options){
 if(!model?.marketEligible||!Number.isSafeInteger(model.gamePriceUsd))throw Error("Aircraft unavailable");
 const config=validateOptions(model.id,options),cabinCost=cabinUpgradeBreakdown(model,cabin).total;
 const equipment=aircraftOptions(model.id).reduce((sum,g)=>sum+g.options.find(o=>o.id===config[g.id]).price,0);
 return {base:model.gamePriceUsd,equipment,cabin:cabinCost,total:model.gamePriceUsd+equipment+cabinCost};
}
export function validateOrderTaxiSpeed(value){
 if(value==null)return undefined;
 if(!Number.isInteger(value)||value<10||value>35)throw Error("Choose a taxi speed of 10–35 kt");
 return value;
}
export function validateTemplates(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>100)throw Error("Invalid aircraft templates");
 const keys=new Set();
 return value.map(t=>{const model=getAircraft(t?.modelId),name=typeof t?.name==="string"?t.name.trim():"";if(!model?.marketEligible||!name||name.length>60)throw Error("Invalid aircraft template");const key=model.id+"|"+name.toLowerCase();if(keys.has(key))throw Error("Duplicate aircraft template");keys.add(key);const maxTaxiSpeedKt=validateOrderTaxiSpeed(t.maxTaxiSpeedKt);return {modelId:model.id,name,cabin:validateStoredCabin(model,t.cabin),options:validateOptions(model.id,t.options),...(maxTaxiSpeedKt!=null?{maxTaxiSpeedKt}:{})};});
}
export function changeTemplate(profile,action){
 const list=validateTemplates(profile.aircraftTemplates);
 const name=typeof action.name==="string"?action.name.trim():"";
 const filtered=list.filter(t=>!(t.modelId===action.modelId&&t.name.toLowerCase()===name.toLowerCase()));
 if(action.type==="removeAircraftTemplate")return {...profile,aircraftTemplates:filtered};
 const [template]=validateTemplates([{modelId:action.modelId,name,cabin:action.cabin,options:action.options,maxTaxiSpeedKt:action.maxTaxiSpeedKt}]);
 return {...profile,aircraftTemplates:validateTemplates([...filtered,template])};
}
