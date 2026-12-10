// Read-only market grouping and order summary; authoritative pricing stays in orderQuote.
import {aircraftFamily} from "./aircraftGroups.js";
import {orderQuote} from "./aircraftOrder.js";
import {cabinStats} from "./cabin.js";
const finite=v=>Number.isFinite(v);
export function marketFamilies(records,sort="name"){
 const groups=new Map();
 for(const a of records){
  const family=aircraftFamily(a),key=a.maker+":"+family;
  if(!groups.has(key))groups.set(key,{key,maker:a.maker,family,models:[]});
  groups.get(key).models.push(a);
 }
 const cmp={name:(a,b)=>a.model.localeCompare(b.model,undefined,{numeric:true}),price:(a,b)=>(a.gamePriceUsd??Infinity)-(b.gamePriceUsd??Infinity),range:(a,b)=>(b.rangeNm??-1)-(a.rangeNm??-1),seats:(a,b)=>(b.maxPassengers??-1)-(a.maxPassengers??-1)};
 return [...groups.values()].map(g=>{
  const prices=g.models.map(a=>a.gamePriceUsd).filter(finite);
  return {...g,models:[...g.models].sort((a,b)=>(cmp[sort]??cmp.name)(a,b)||cmp.name(a,b)),minPrice:prices.length?Math.min(...prices):null,maxPrice:prices.length?Math.max(...prices):null,offered:g.models.filter(a=>a.marketEligible).length};
 }).sort((a,b)=>a.maker.localeCompare(b.maker)||a.family.localeCompare(b.family,undefined,{numeric:true}));
}
export function marketOrderSummary(model,cabin,options,quantity,profile){
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>50)throw Error("Choose 1–50 aircraft");
 const quote=orderQuote(model,cabin,options),total=quote.total*quantity,unlimited=!!profile.unlimitedTestFunds||profile.balance===null;
 const affordable=unlimited||profile.balance>=total;
 return {quote,total,affordable,remaining:unlimited?null:profile.balance-total,seats:cabinStats(model,cabin).total};
}
