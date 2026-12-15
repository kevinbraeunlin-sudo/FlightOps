// Bounded, deterministic planning search. Uses the existing cabin-space
// constraints and weekly booking/economy engine; never edits a profile.
import {CABIN_CLASSES,cabinStats,defaultCabin,fillCabinEconomy,validateCabin} from "./cabin.js";
import {seatsPerRow} from "./cabinLayout.js";
import {priceDemandFactor} from "./priceResponse.js";
import {suggestedFares} from "./ticketFares.js";
import {cabinUpgradeBreakdown} from "./aircraftOrder.js";
import {recommendFrequency} from "./weeklyDemandPlanning.js";

const premium=CABIN_CLASSES.slice(1);
const key=cabin=>CABIN_CLASSES.map(({id})=>cabin[id].count+":"+cabin[id].style).join("|");
function targets(markets,nm,frequency){
 const reference=suggestedFares(nm),totals=Object.fromEntries(premium.map(({id})=>[id,0])),peaks={...totals};
 let flights=0;
 for(const {days,fares} of markets){
  for(const d of days){
   const f=frequency==null?d.scheduled:frequency;
   if(!f)continue;
   flights+=f;
   for(const {id} of premium){
    const n=(d.expectedByClass?.[id]??0)*priceDemandFactor(fares?.[id]??reference[id],reference[id],id);
    totals[id]+=n;peaks[id]=Math.max(peaks[id],Math.ceil(n/f));
   }
  }
 }
 return {average:Object.fromEntries(premium.map(({id})=>[id,flights?Math.ceil(totals[id]/flights):0])),peaks,flights};
}
function buildCabin(model,standard,counts,mask,nm,compact,scale=1){
 const base=defaultCabin(model),limit=model.maxPassengers*10;
 let requested=0;
 for(const [i,c] of premium.entries()){
  const style=compact?c.options[0].id:(c.id==="business"&&nm>=2500?"lieflat":standard[c.id]?.count>0?standard[c.id].style:c.options[0].id);
  const row=seatsPerRow(model,c.id,style);
  const count=mask&(1<<i)?Math.min(model.maxPassengers,Math.ceil(counts[c.id]*scale/row)*row):0;
  base[c.id]={count,style};requested+=count*c.options.find(o=>o.id===style).units;
 }
 // Scale to fit with some economy space if premium demand exceeds the cabin.
 // This is a candidate, not an externally certified cabin layout.
 if(requested>limit*.9){
  for(const c of premium){const v=base[c.id],row=seatsPerRow(model,c.id,v.style);v.count=Math.floor(v.count*limit*.9/requested/row)*row;}
 }
 return validateCabin(model,fillCabinEconomy(model,base));
}
export function candidateRouteCabins(model,standard,markets,nm,frequency){
 const unique=new Map(),add=c=>{if(cabinStats(model,c).valid&&!unique.has(key(c)))unique.set(key(c),c);};
 add(standard);
 const {average,peaks,flights}=targets(markets,nm,frequency);
 if(!flights)return [...unique.values()];
 add(defaultCabin(model));
 // Every combination of offered premium classes is considered. Include
 // mean, peak and conservative mixes, plus compact vs long-haul seat products.
 for(let mask=1;mask<=7;mask++)add(buildCabin(model,standard,average,mask,nm,false));
 add(buildCabin(model,standard,peaks,7,nm,false));
 add(buildCabin(model,standard,average,7,nm,false,.65));
 add(buildCabin(model,standard,average,7,nm,true));
 return [...unique.values()];
}
function compare(a,b){
 return b.result.net-a.result.net||b.result.booked-a.result.booked||a.upgradeCost-b.upgradeCost||a.frequency-b.frequency;
}
export function optimizeCabinAtFrequency({model,standard,markets,nm,frequency,preview,optimize=true}){
 const candidates=optimize?candidateRouteCabins(model,standard,markets,nm,frequency):[standard];
 const options=candidates.map(cabin=>{
  const result=preview(cabin,frequency);
  return result?{cabin,result,frequency,upgradeCost:cabinUpgradeBreakdown(model,cabin).total}:null;
 }).filter(Boolean);
 return options.sort(compare)[0]??null;
}
export function planAircraftCabin({model,standard,markets,nm,frequency,preview,optimize=true}){
 if(frequency!==undefined)return optimizeCabinAtFrequency({model,standard,markets,nm,frequency,preview,optimize});
 const evaluated=new Map();
 const recommendation=recommendFrequency(f=>{
  const plan=optimizeCabinAtFrequency({model,standard,markets,nm,frequency:f,preview,optimize});
  if(plan)evaluated.set(f,plan);
  return plan?.result??null;
 });
 return recommendation?evaluated.get(recommendation.frequency):null;
}
export const compareCabinPlans=compare;
