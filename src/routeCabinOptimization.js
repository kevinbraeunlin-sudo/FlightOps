// Bounded, deterministic planning search. Uses the existing cabin-space
// constraints and weekly booking/economy engine; never edits a profile.
import {CABIN_CLASSES,cabinStats,defaultCabin,fillCabinEconomy,validateCabin} from "./cabin.js";
import {seatsPerRow,updateCabinRows} from "./cabinLayout.js";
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
 return {mean:Object.fromEntries(premium.map(({id})=>[id,flights?totals[id]/flights:0])),average:Object.fromEntries(premium.map(({id})=>[id,flights?Math.ceil(totals[id]/flights):0])),peaks,flights};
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
 const {average,mean,peaks,flights}=targets(markets,nm,frequency);
 const firstRow=seatsPerRow(model,"first",standard.first.style),regional=model.role==="regional";
 // Require meaningful price-adjusted First demand before adding a new cabin
 // product. The standard itself is always retained, including legacy First.
 const firstEligible=!regional&&(mean.first>=Math.ceil(firstRow/2)||peaks.first>=firstRow);
 const unique=new Map(),add=c=>{if(regional&&c.business.count>standard.business.count)return;if(!firstEligible&&c.first.count>standard.first.count)return;if(cabinStats(model,c).valid&&!unique.has(key(c)))unique.set(key(c),c);};
 add(standard);
 if(!flights)return [...unique.values()];
 add(defaultCabin(model));
 // A small First cabin can be added without rebuilding the other classes.
 // Whole rows, using the existing cabin-space rules and economy remainder.
 if(firstEligible){for(const rows of [1,2]){const c=updateCabinRows(model,standard,"first",Math.ceil(standard.first.count/firstRow)+rows);if(c.economy.count>=Math.ceil(model.maxPassengers*.10))add(c);}}
 // Every combination of offered premium classes is considered. Include
 // mean, peak and conservative mixes, plus compact vs long-haul seat products.
 for(let mask=1;mask<=7;mask++)add(buildCabin(model,standard,average,mask,nm,false));
 add(buildCabin(model,standard,peaks,7,nm,false));
 add(buildCabin(model,standard,average,7,nm,false,.65));
 add(buildCabin(model,standard,average,7,nm,true));
 return [...unique.values()];
}
function compare(a,b){
 return b.result.net-a.result.net||b.result.booked-a.result.booked||a.upgradeCost-b.upgradeCost||(a.result.fleetFloor??0)-(b.result.fleetFloor??0)||a.frequency-b.frequency;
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

export function planWeeklyCabin({model,standard,markets,nm,patterns,preview,optimize=true,feasible=()=>true,fixed=false}){
 const options=[];
 for(const pattern of patterns){
  const dated=markets.map((m,i)=>({...m,days:m.days.map((d,j)=>({...d,scheduled:(i===0?pattern.outCounts:pattern.backCounts)[j]}))}));
  const cabins=optimize?candidateRouteCabins(model,standard,dated,nm,null):[standard];
  for(const cabin of cabins){
   if(!feasible(cabin,pattern))continue;
   const result=preview(cabin,pattern);
   if(result)options.push({cabin,result,frequency:pattern.weekly,upgradeCost:cabinUpgradeBreakdown(model,cabin).total});
  }
 }
 if(fixed)return options.sort(compare)[0]??null;
 const groups=new Map();
 for(const x of options){const n=x.frequency;if(!groups.has(n))groups.set(n,[]);groups.get(n).push(x);}
 let most=-1,best=null;
 for(const n of [...groups.keys()].sort((a,b)=>a-b)){
  const group=groups.get(n),eligible=group.filter(x=>n===0||x.result.booked>Math.max(0,most));
  most=Math.max(most,...group.map(x=>x.result.booked));
  for(const x of eligible)if(!best||compare(x,best)<0)best=x;
 }
 return best;
}
