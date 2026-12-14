import test from "node:test";
import assert from "node:assert/strict";
import {routeOverview,sortRouteOverview} from "../src/routeOverview.js";
import {routeDailyDemand} from "../src/passengerDemand.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
import {suggestedFares} from "../src/ticketFares.js";
import {distanceNm} from "../src/schedule.js";
const now=Date.UTC(2026,11,14,0),DAY=86400000;
const a={id:1,iata:"MUC",lat:48.35,lng:11.78,zone:"Europe/Berlin"},b={id:2,iata:"HAM",lat:53.63,lng:9.99,zone:"Europe/Berlin"};
const m=getAircraft("a320neo"),n=getAircraft("a318-100");
const leg={id:1,origin:a,destination:b,enabled:true,timeBasis:"utc",departure:"09:00",days:[0,2,4],modelIds:[m.id]};
const tail={id:1,modelId:m.id,cabin:defaultCabin(m)},other={id:2,modelId:n.id,cabin:defaultCabin(n)};
const p={airlineIcao:"DLH",createdAt:now,reputation:70,settings:{dynamicDemand:true},homebase:a,blockHistory:[],fleet:[tail,other],routes:[leg]};
const sum=x=>Object.values(x).reduce((a,b)=>a+b,0);
test("route forecast shares each directional day market and retains no-service demand",()=>{
 const profile={...p,routes:[leg,{...leg,id:2,departure:"14:00"},{...leg,id:3,origin:b,destination:a,returnOfId:1}]};
 const [r]=routeOverview(profile,now);
 assert.equal(r.departures,9);assert.equal(r.outbound.departures,6);assert.equal(r.inbound.departures,3);
 const market=Array.from({length:7},(_,i)=>routeDailyDemand(profile,a,b,now+i*DAY).expected).reduce((a,b)=>a+b,0);
 assert.equal(r.outbound.total,market);assert.equal(r.outbound.capacity,6*m.maxPassengers);
 assert.equal(r.outbound.remaining,r.outbound.total-r.outbound.bookings);
 assert.equal(r.net,r.outbound.net+r.inbound.net);
 assert.ok(r.outbound.bookings<=r.outbound.capacity);
 const [inactive]=routeOverview({...profile,routes:[{...leg,enabled:false}]},now);
 assert.equal(inactive.outbound.total,market);assert.equal(inactive.outbound.bookings,0);assert.equal(inactive.net,0);
 assert.equal(inactive.departures,0);
});
test("mixed cabins and fares use per-service inputs; no fictitious assignment",()=>{
 const reference=suggestedFares(distanceNm(a,b)),high=Object.fromEntries(Object.entries(reference).map(([k,v])=>[k,v*2]));
 const profile={...p,routes:[leg,{...leg,id:2,departure:"14:00",modelIds:[n.id],fares:high}]};
 const [r]=routeOverview(profile,now);
 assert.equal(r.outbound.capacity,3*(m.maxPassengers+n.maxPassengers));assert.equal(r.outbound.estimated,6);
 const [cheap]=routeOverview({...profile,routes:[leg,{...profile.routes[1],fares:reference}]},now);
 assert.equal(cheap.outbound.total,r.outbound.total);assert.deepEqual(cheap.outbound.market,r.outbound.market);assert.ok(cheap.outbound.airlineDemand>r.outbound.airlineDemand);
 const [unknown]=routeOverview({...profile,fleet:[tail]},now);
 assert.equal(unknown.outbound.unassigned,3);assert.equal(unknown.outbound.capacity,3*m.maxPassengers);
 assert.equal(sum(unknown.outbound.unserved),unknown.outbound.airlineRemaining);assert.equal(unknown.outbound.remaining,Math.max(0,unknown.outbound.marketTotal-unknown.outbound.bookings));
});
test("dated assignments override fallback cabins and explicit unassigned legs remain unknown",()=>{
 const scheduled=now+9*3600000,record={routeId:1,scheduled,originId:a.id,destinationId:b.id,aircraftId:other.id,fares:suggestedFares(distanceNm(a,b))};
 const runtime={lifecycle:{records:{x:record}}};
 const [r]=routeOverview(p,now,runtime);
 assert.equal(r.outbound.capacity,n.maxPassengers+2*m.maxPassengers);
 const [unassigned]=routeOverview(p,now,{lifecycle:{records:{x:{...record,aircraftId:null}}}});
 assert.equal(unassigned.outbound.unassigned,1);assert.equal(unassigned.outbound.capacity,2*m.maxPassengers);
 assert.equal(sortRouteOverview([unassigned,r],"net")[0],r);
});

test("opened route without flight has weekly demand and no synthetic operations",async()=>{
 const {openRoutePair,validateOpenedRoutes}=await import("../src/routeGroups.js");
 const full=x=>({...x,ident:x.iata,name:x.iata,icao:x.iata});
 const profile=openRoutePair({...p,routes:[]},full(a),full(b));
 const [r]=routeOverview(profile,now);
 assert.equal(r.departures,0);assert.equal(r.legs.length,0);assert.equal(r.outbound.capacity,0);assert.equal(r.outbound.remaining,r.outbound.total);assert.ok(r.outbound.total>0);
 assert.equal(openRoutePair(profile,full(b),full(a)),profile);
 assert.equal(validateOpenedRoutes(JSON.parse(JSON.stringify(profile.openedRoutes))).length,1);
 assert.throws(()=>openRoutePair(profile,full(a),full(a)));
 assert.equal(routeOverview({...profile,routes:[leg]},now).length,1);
});

test("live price preview changes demand and estimated bookings without editing another flight or saved fares",async()=>{
 const {previewDirectionalFares}=await import("../src/routeOverview.js");
 const ref=suggestedFares(distanceNm(a,b)),second={...leg,id:2,departure:"14:00"},profile={...p,routes:[{...leg,fares:ref},second]};
 const before=JSON.stringify(profile);
 const base=previewDirectionalFares(profile,a,b,now,null,null,1);
 const other=previewDirectionalFares(profile,a,b,now,null,null,2);
 const high=previewDirectionalFares(profile,a,b,now,null,{economy:ref.economy*2},1);
 assert.ok(high.requested.economy<base.requested.economy);
 assert.ok(high.booked.economy<=base.booked.economy);
 assert.equal(high.capacity,base.capacity);assert.equal(high.marketTotal,base.marketTotal);assert.equal(high.total,base.total);assert.deepEqual(high.market,base.market);assert.deepEqual(high.allocatedMarket,base.allocatedMarket);assert.ok(high.airlineDemand<base.airlineDemand);
 assert.deepEqual(previewDirectionalFares(profile,a,b,now,null,null,2),other);
 assert.equal(JSON.stringify(profile),before);
 const record={routeId:1,scheduled:now+9*3600000,originId:a.id,destinationId:b.id,aircraftId:tail.id,fares:ref};
 const one={...profile,routes:[{...leg,days:[0],fares:ref}]};
 const runtime={lifecycle:{records:{r:record}}};
 assert.deepEqual(previewDirectionalFares(one,a,b,now,runtime,{economy:ref.economy*2},1),previewDirectionalFares(one,a,b,now,runtime,null,1));
});

test("market class totals stay fixed across prices and service counts, directional share is not duplicated",async()=>{
 const {previewDirectionalFares}=await import("../src/routeOverview.js");
 const ref=suggestedFares(distanceNm(a,b)),second={...leg,id:2,departure:"14:00"},profile={...p,routes:[{...leg,fares:ref},second]};
 const [r]=routeOverview(profile,now),[single]=routeOverview(p,now);
 assert.deepEqual(r.outbound.market,single.outbound.market);
 const x=previewDirectionalFares(profile,a,b,now,null,null,1),y=previewDirectionalFares(profile,a,b,now,null,null,2);
 assert.deepEqual(x.market,y.market);assert.deepEqual(x.market,r.outbound.market);
 for(const k of Object.keys(x.market))assert.ok(x.allocatedMarket[k]+y.allocatedMarket[k]<=x.market[k]);
 const low=previewDirectionalFares(profile,a,b,now,null,{economy:Math.max(1,Math.round(ref.economy/2))},1);
 assert.deepEqual(low.market,x.market);assert.equal(low.capacity,x.capacity);assert.ok(low.bookings>=x.bookings);assert.ok(low.remaining>=0);
});
