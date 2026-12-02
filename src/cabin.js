// Game-only cabin space model. Not a certified LOPA or real aircraft geometry.
// Costs are integer tenths of a baseline economy seat footprint.
export const CABIN_CLASSES=Object.freeze([
 {id:"economy",label:"Economy",options:[{id:"compact",label:"Compact",units:10},{id:"standard",label:"Standard",units:11},{id:"extra",label:"Extra legroom",units:13}]},
 {id:"premium",label:"Premium Economy",options:[{id:"standard",label:"Standard",units:15},{id:"extra",label:"Extra legroom",units:19}]},
 {id:"business",label:"Business",options:[{id:"recliner",label:"Recliner",units:22},{id:"lieflat",label:"Lie-flat",units:35}]},
 {id:"first",label:"First Class",options:[{id:"suite",label:"Suite",units:55},{id:"large-suite",label:"Large suite",units:75}]}
]);
const DEFAULT_OPTIONS=["standard","standard","recliner","suite"];
// Explicit provisional gameplay budgets for models lacking a reference seat count.
const GAME_CAPS={"a220-300":150,"a318-100":120,"a319-100":145,"a320-200":180,"a320neo":180,"a321-200":220,"a321neo":220,"a330-200":300,"a330-300":330,"a330-800neo":300,"a330-900neo":350,"a350-1000":410,"737-700":140,"737-max-8":189,"737-900":200,"747-200":400,"747-400":420,"747-8":470,"757-200":210,"777-200er":350,"777-200lr":350,"777-300er":410,"787-10":360,"787-8":270,"crj-1000":100,"crj-200":50,"crj-700":70,"dash-8-q400":78,"e175":80,"e190":100,"dc-10":300,"md-11":320};
export function cabinBudget(model){
 if(model.role==="cargo")return {seats:0,source:"freighter"};
 if(Number.isSafeInteger(model.maxPassengers)&&model.maxPassengers>0)return {seats:model.maxPassengers,source:"reference"};
 const seats=GAME_CAPS[model.id]??(model.role==="regional"?70:model.role==="wide"?300:150);
 return {seats,source:"game-estimate"};
}
export function defaultCabin(model){
 const {seats}=cabinBudget(model);
 return Object.fromEntries(CABIN_CLASSES.map((c,i)=>[c.id,{count:i===0?Math.floor(seats*10/11):0,style:DEFAULT_OPTIONS[i]}]));
}
export function cabinStats(model,value){
 const budget=cabinBudget(model);
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid cabin configuration");
 let used=0,total=0;
 for(const c of CABIN_CLASSES){
  const v=value[c.id],option=c.options.find(o=>o.id===v?.style);
  if(!v||!Number.isSafeInteger(v.count)||v.count<0||v.count>budget.seats||!option)throw Error("Invalid "+c.label+" seat configuration");
  total+=v.count;used+=v.count*option.units;
 }
 return {total,used,capacity:budget.seats*10,source:budget.source,remaining:budget.seats*10-used,valid:used<=budget.seats*10&&(budget.seats===0?total===0:total>0)};
}
export function validateCabin(model,value){
 const s=cabinStats(model,value);
 if(!s.valid)throw Error(s.total===0&&s.capacity>0?"Configure at least one passenger seat":"Cabin exceeds available space");
 return Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,{count:value[c.id].count,style:value[c.id].style}]));
}
export function fillCabinEconomy(model,value){
 const next=Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,{...value[c.id]}]));
 next.economy.count=0;
 const stats=cabinStats(model,next),units=CABIN_CLASSES[0].options.find(o=>o.id===next.economy.style).units;
 next.economy.count=Math.max(0,Math.floor(stats.remaining/units));
 return next;
}
