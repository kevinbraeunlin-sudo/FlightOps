import React from "react";
import {FARE_CLASSES} from "./ticketFares.js";
import {currency} from "./gameConfig.js";
export const cabinNames=["Economy","Premium Economy","Business","First"];
type Prices=Record<string,number>;
export default function FareSliders({base,reference,mixed=[],changes,offered,onChange,onReset,disabled=false}:{base:Prices;reference:Prices;mixed?:string[];changes:Prices;offered:string[];onChange:(k:string,n:number)=>void;onReset:()=>void;disabled?:boolean}){
 return <div className="fare-sliders"><div className="compact-title"><strong>Ticket prices · USD one way</strong><button disabled={disabled||!Object.keys(changes).length} onClick={onReset}>Reset</button></div>{FARE_CLASSES.filter(k=>offered.includes(k)).map(k=>{
 const price=changes[k]??base[k],isMixed=mixed.includes(k)&&changes[k]==null;
 const min=Math.max(1,Math.min(base[k],Math.round(reference[k]*.4),price)),max=Math.min(50000,Math.max(base[k],Math.round(reference[k]*2.5),price, min+1));
 return <div className="fare-slider-row" key={k}><div className="compact-title"><strong>{cabinNames[FARE_CLASSES.indexOf(k)]}</strong><span>{isMixed?"Mixed · ":changes[k]!=null?"New · ":""}{currency(price)}</span></div><div className="fare-slider-input"><button aria-label={"Decrease "+k+" fare"} disabled={disabled||price<=min} onClick={()=>onChange(k,Math.max(min,price-5))}>−</button><input type="range" aria-label={k+" ticket price"} min={min} max={max} step="1" value={price} disabled={disabled} onChange={e=>onChange(k,Number(e.target.value))}/><button aria-label={"Increase "+k+" fare"} disabled={disabled||price>=max} onClick={()=>onChange(k,Math.min(max,price+5))}>+</button></div>{isMixed&&<small>Different configured fares. Adjust to set this class only.</small>}<label className="fare-exact">Exact USD<input type="number" aria-label={k+" exact fare in USD"} min="1" max="50000" step="1" value={price} disabled={disabled} onChange={e=>{const n=Number(e.target.value);if(Number.isSafeInteger(n)&&n>=1&&n<=50000)onChange(k,n);}}/></label></div>;
 })}{!offered.length&&<small>No passenger cabins available in the selected forecast.</small>}</div>;
}
