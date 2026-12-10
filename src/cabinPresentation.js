// Display-only cabin summary. Widths are based on game space units, not
// physical cabin dimensions, certified pitch/width or deck geometry.
import {CABIN_CLASSES,cabinStats,cabinBudget} from "./cabin.js";
import {cabinLayout,seatsPerRow,rowLimit,cabinSeatRows} from "./cabinLayout.js";
import {cabinUpgradeBreakdown} from "./aircraftOrder.js";
export const CABIN_CODES=Object.freeze({economy:"Y",premium:"W",business:"J",first:"F"});
export function cabinPresentation(model,value){
 const budget=cabinBudget(model),stats=cabinStats(model,value);
 const cost=stats.valid?cabinUpgradeBreakdown(model,value):null;
 const sections=[...CABIN_CLASSES].reverse().map(c=>{
  const {style,count}=value[c.id],option=c.options.find(o=>o.id===style),layout=cabinLayout(model,c.id,style),perRow=seatsPerRow(model,c.id,style),space=count*option.units;
  return {id:c.id,label:c.label,code:CABIN_CODES[c.id],style,product:option.label,count,layout,perRow,rows:Math.ceil(count/perRow),partial:count%perRow,maxRows:c.id==="economy"?Math.ceil(count/perRow):rowLimit(model,value,c.id),space,share:stats.capacity?space/stats.capacity:0,cost:cost?.classes[c.id]??null};
 });
 return {budget,stats,sections,rows:cabinSeatRows(model,value),cost:cost?.total??null,freeShare:stats.capacity?Math.max(0,stats.remaining)/stats.capacity:0};
}
