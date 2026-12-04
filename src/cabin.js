// Game-only class footprints, in tenths of one baseline economy seat.
// Passenger caps come from the public Infinite Flight fleet pages.
export const CABIN_CLASSES=Object.freeze([
 {id:"economy",label:"Economy",options:[{id:"standard",label:"Standard",units:10}]},
 {id:"premium",label:"Premium Economy",options:[{id:"standard",label:"Standard",units:15},{id:"extra",label:"Extra legroom",units:19}]},
 {id:"business",label:"Business",options:[{id:"recliner",label:"Recliner",units:22},{id:"lieflat",label:"Lie-flat",units:35}]},
 {id:"first",label:"First Class",options:[{id:"suite",label:"Suite",units:55},{id:"large-suite",label:"Large suite",units:75}]}
]);
const DEFAULT_OPTIONS=["standard","standard","recliner","suite"];
const copy=v=>Object.fromEntries(CABIN_CLASSES.map(c=>[c.id,{...v[c.id]}]));
const units=(c,v)=>c.options.find(o=>o.id===v[c.id]?.style)?.units;
export function cabinBudget(model){
 if(model.role==="cargo")return {seats:0,source:"freighter"};
 if(Number.isSafeInteger(model.maxPassengers)&&model.maxPassengers>0)return {seats:model.maxPassengers,source:"reference"};
 return {seats:0,source:"unknown"};
}
export function defaultCabin(model){
 const {seats}=cabinBudget(model);
 return Object.fromEntries(CABIN_CLASSES.map((c,i)=>[c.id,{count:i===0?seats:0,style:DEFAULT_OPTIONS[i]}]));
}
export function cabinStats(model,value){
 const budget=cabinBudget(model);
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid cabin configuration");
 let used=0,total=0;
 for(const c of CABIN_CLASSES){
  const v=value[c.id],u=units(c,value);
  if(!v||!Number.isSafeInteger(v.count)||v.count<0||v.count>budget.seats||!u)throw Error("Invalid "+c.label+" seat configuration");
  total+=v.count;used+=v.count*u;
 }
 const capacity=budget.seats*10,remaining=capacity-used;
 return {total,used,capacity,source:budget.source,remaining,valid:budget.source!=="unknown"&&remaining>=0&&remaining<10&&(capacity===0?total===0:total>0)};
}
export function validateCabin(model,value){
 const s=cabinStats(model,value);
 if(!s.valid)throw Error(s.source==="unknown"?"Infinite Flight passenger capacity not verified":s.remaining<0?"Cabin exceeds available space":"Fill remaining space with economy seats");
 return copy(value);
}
export function fillCabinEconomy(model,value){
 const next=copy(value);next.economy={count:0,style:"standard"};
 const stats=cabinStats(model,next);
 next.economy.count=Math.max(0,Math.floor(stats.remaining/10));
 return next;
}
// Upper bound for the edited premium class, keeping the other premium classes unchanged.
export function cabinSliderMax(model,value,id,style=value[id]?.style){
 const c=CABIN_CLASSES.find(x=>x.id===id);if(!c)throw Error("Unknown cabin class");
 if(id==="economy")return cabinBudget(model).seats;
 const u=c.options.find(o=>o.id===style)?.units;if(!u)throw Error("Invalid seat type");
 const reserved=CABIN_CLASSES.slice(1).filter(x=>x.id!==id).reduce((s,x)=>s+value[x.id].count*units(x,value),0);
 return Math.max(0,Math.floor((cabinBudget(model).seats*10-reserved)/u));
}
export function updateCabin(model,value,id,change){
 const next=copy(value);
 if(id==="economy"){
  // Economy is the remainder. Dragging right buys back space from premium,
  // then business, then first. Dragging left alone cannot create a gap.
  const target=Math.max(next.economy.count,Math.min(cabinBudget(model).seats,Math.floor(Number(change.count)||0)));
  let need=target*10-next.economy.count*10-cabinStats(model,next).remaining;
  for(const c of CABIN_CLASSES.slice(1)){
   if(need<=0)break;
   const u=units(c,next),remove=Math.min(next[c.id].count,Math.ceil(need/u));
   next[c.id].count-=remove;need-=remove*u;
  }
 }else{
  const c=CABIN_CLASSES.find(x=>x.id===id);if(!c)throw Error("Unknown cabin class");
  const style=change.style??next[id].style,max=cabinSliderMax(model,next,id,style);
  const count=change.count??next[id].count;
  if(!Number.isFinite(count))throw Error("Invalid seat count");
  next[id]={style,count:Math.max(0,Math.min(max,Math.floor(count)))};
 }
 return fillCabinEconomy(model,next);
}
// v0.0.3a saves had approximate capacities and three economy comfort modes.
// Keep premium styles/counts wherever possible; prioritize first/business/premium
// only if a corrected capacity is smaller. Refill economy with the new baseline.
export function migrateCabin(model,value){
 if(value==null)return null;
 const next=defaultCabin(model),limit=cabinBudget(model).seats;
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid legacy cabin");
 for(const c of CABIN_CLASSES){
  const v=value[c.id];
  if(!v||!Number.isSafeInteger(v.count)||v.count<0||v.count>1000)throw Error("Invalid legacy seats");
  if(c.id==="economy"){if(!["compact","standard","extra"].includes(v.style))throw Error("Invalid legacy economy style");continue;}
  if(!c.options.some(o=>o.id===v.style))throw Error("Invalid legacy seat type");
  next[c.id].style=v.style;
 }
 next.economy.count=0;
 for(const c of CABIN_CLASSES.slice(1).reverse())next[c.id].count=Math.min(value[c.id].count,cabinSliderMax(model,next,c.id));
 if(!limit&&model.role!=="cargo")return null;
 return validateCabin(model,fillCabinEconomy(model,next));
}

 // Strict compatibility path for cabins saved using the former public IF cap.
export function validateStoredCabin(model,value){
 try{return validateCabin(model,value);}catch(error){
  if(!Number.isSafeInteger(model.publishedMaxPassengers)||model.publishedMaxPassengers>=model.maxPassengers)throw error;
  const old=validateCabin({...model,maxPassengers:model.publishedMaxPassengers},value);
  return validateCabin(model,fillCabinEconomy(model,old));
 }
}
