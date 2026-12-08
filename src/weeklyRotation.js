import {advanceDispatch} from "./dispatcher.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {dutyRange} from "./dutyBoard.js";
import {DAY,MIN} from "./dispatchConstants.js";
const STEP=6*3600000;
const key=f=>f.routeId+":"+f.scheduled;
export function weeklyAircraftRotation(profile,aircraftId,now,{calendar=false}={}){
 const start=calendar?dutyRange(now,true).start:Math.floor(now/DAY)*DAY,end=start+7*DAY,rows=new Map(),d=profile.dispatch,aircraft=profile.fleet?.find(a=>a.id===aircraftId);
 if(!d||!aircraft||now<d.cursor||now-d.cursor>7*DAY)return {start,end,rows:[],available:false,truncated:false,asOf:now};
 const add=(f,source)=>{if(f&&f.aircraftId===aircraftId&&(f.arrival>start-(calendar?DAY:0)||calendar&&f.groundArrival?.blocked)&&f.departure<end)rows.set(key(f),{...f,source});};
 let state=advanceDispatch(profile,d,Math.floor(now/MIN)*MIN,null,true),truncated=false;
 const committed=new Set([...d.flights,...d.tails.map(t=>t.last).filter(Boolean)].map(key));
 for(const f of state.flights)add(f,calendar&&!committed.has(key(f))?"forecast":"record");
 for(const tail of state.tails)add(tail.last,calendar&&tail.last&&!committed.has(key(tail.last))?"forecast":"record");
 while(state.cursor<end){const before=state.cursor,next=advanceDispatch(profile,state,Math.min(end,before+STEP),null,true);if(next.cursor<=before)break;
 const newFlights=next.flights.filter(f=>f.scheduled>before);if(newFlights.length>=500)truncated=true;
 for(const f of newFlights)add(f,"forecast");state=next;}
 const flights=[...rows.values()].sort((a,b)=>a.departure-b.departure);
 return {start,end,available:true,truncated,asOf:now,rows:flights.map((f,i)=>({...f,ready:Math.min(f.arrival+turnaroundPrediction(f.destination.id,[aircraft.modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes*MIN,flights[i+1]?.departure??Infinity)}))};
}
