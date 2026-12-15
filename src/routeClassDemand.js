import {FARE_CLASSES} from "./ticketFares.js";
import {marketPotential} from "./airportMarket.js";
export const ROUTE_CLASS_MODEL=1;
export const sumClasses=pool=>FARE_CLASSES.reduce((n,k)=>n+pool[k],0);
const validCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
export function validClassPool(pool,total){
 return !!pool&&typeof pool==="object"&&!Array.isArray(pool)&&Object.keys(pool).length===FARE_CLASSES.length&&FARE_CLASSES.every(k=>validCount(pool[k]))&&sumClasses(pool)===total;
}
function apportion(total,weights){
 if(!validCount(total))throw Error("Invalid passenger request count");
 const sum=weights.reduce((a,b)=>a+b,0),counts=weights.map(w=>Math.floor(total*w/sum));
 const order=weights.map((w,i)=>({i,rest:total*w%sum})).sort((a,b)=>b.rest-a.rest||a.i-b.i);
 for(let i=0,n=total-counts.reduce((a,b)=>a+b,0);i<n;i++)counts[order[i].i]++;
 return Object.fromEntries(FARE_CLASSES.map((k,i)=>[k,counts[i]]));
}
export function legacyClassDemand(total){return apportion(total,[82,8,9,1]);}
// Provisional game priors: longer trips favor premium products; major business
// markets and weekday travel increase premium mix; holiday destinations favor Y.
// No actual booking statistics, no capacity or fare input.
export function routeClassDemand(total,origin,destination,nm,at,dynamic=true){
 const m=marketPotential(origin,destination,nm),weekday=new Date(at).getUTCDay();
 const long=Math.min(1,Math.max(0,(nm-350)/2800));
 const work=Math.max(0,Math.min(1,.70*m.business+.30*m.destination.business-.30*m.leisure+(dynamic?(weekday===0||weekday===6?-.10:.05):0)));
 const tourism=Math.min(1,.70*m.leisure+.30*m.destination.tourism);
 const premium=Math.round(1000*(.015+.075*long+.020*work));
 const business=Math.round(1000*(.025+.055*long+.125*work*(1-.45*tourism)));
 const first=Math.round(1000*(long*(.002+.025*work)));
 return apportion(total,[1000-premium-business-first,premium,business,first]);
}
// Distribute each class over the same ordered set of departures. Rotate the
// remainder offset across classes, so both daily class totals and individual
// total-demand split are conserved exactly (including small pools).
export function classPoolAt(pool,index,count){
 if(!Number.isSafeInteger(count)||count<=0||!Number.isSafeInteger(index)||index<0||index>=count)throw Error("Invalid class pool split");
 let offset=0;
 return Object.fromEntries(FARE_CLASSES.map(k=>{
  const n=pool[k],base=Math.floor(n/count),extra=n%count;
  const receives=(index-offset+count)%count<extra;
  offset=(offset+extra)%count;
  return [k,base+Number(receives)];
 }));
}
