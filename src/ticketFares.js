// USD one-way, synthetic game fares, not live ticket quotes. A fixed
// short-haul component plus declining marginal distance cost.
// Context: BTS 2025 domestic itinerary $387 (round trip or one way),
// not a direct worldwide one-way benchmark.
export const FARE_CLASSES=["economy","premium","business","first"];
export function suggestedFares(nm){
 if(!Number.isFinite(nm)||nm<0)throw Error("Invalid fare distance");
 const km=nm*1.852,e=55+.15*Math.min(km,1000)+.095*Math.min(Math.max(km-1000,0),3000)+.065*Math.max(km-4000,0);
 const round=x=>Math.max(5,Math.round(x/5)*5);
 const long=Math.min(1,km/5000);
 return {economy:round(e),premium:round(e*(1.45+.25*long)),business:round(e*(2.5+1.15*long)),first:round(e*(4.2+2.1*long))};
}
export function validateFares(raw){
 if(raw==null)return null;
 if(typeof raw!=="object"||Object.keys(raw).length!==4||!FARE_CLASSES.every(k=>Number.isSafeInteger(raw[k])&&raw[k]>=1&&raw[k]<=50000))throw Error("Invalid one-way ticket prices");
 return Object.fromEntries(FARE_CLASSES.map(k=>[k,raw[k]]));
}
