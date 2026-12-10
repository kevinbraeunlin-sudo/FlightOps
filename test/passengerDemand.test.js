import test from "node:test";
import assert from "node:assert/strict";
import {routeDailyDemand,attachPassengerDemand,validateFlightDemand,aircraftSeatCapacity} from "../src/passengerDemand.js";
import {defaultCabin} from "../src/cabin.js";
import {getAircraft} from "../src/aircraft.js";
const DAY=86400000,at=Date.UTC(2026,11,14),a={id:1,lat:48.35,lng:11.78,zone:"UTC"},b={id:2,lat:50.86,lng:7.14,zone:"UTC"};
const model=getAircraft("a320neo"),cabin=defaultCabin(model);
const leg=(id,departure,origin=a,destination=b)=>({id,origin,destination,departure,enabled:true,days:[0,1,2,3,4,5,6],timeBasis:"utc",modelIds:["a320neo"]});
const row=(r,scheduled,aircraftId)=>({routeId:r.id,originId:r.origin.id,destinationId:r.destination.id,scheduled,aircraftId,actual:{}});
const r1=leg(1,"08:00"),r2=leg(2,"16:00"),r3=leg(3,"19:00",b,a);
const profile={airlineIcao:"DLH",createdAt:at,reputation:70,settings:{dynamicDemand:true},fleet:[{id:1,modelId:"a320neo",cabin}],routes:[r1,r2,r3]};
const first=row(r1,at+8*3600000,1),second=row(r2,at+16*3600000,null),back=row(r3,at+19*3600000,1),key=r=>r.routeId+":"+r.scheduled;
const runtime=(records=[first,second,back],cursor=at,p=profile)=>({scenario:{profile:p,mappedAirports:[a,b]},lifecycle:{cursor,records:Object.fromEntries(records.map(r=>[key(r),r]))}});
test("weekday, directional and seasonal market estimates are deterministic and independent of frequencies",()=>{
 const d=routeDailyDemand(profile,a,b,at);
 assert.deepEqual(d,routeDailyDemand(JSON.parse(JSON.stringify(profile)),a,b,at+1000));
 assert.deepEqual(d,routeDailyDemand({...profile,routes:[],fleet:[]},a,b,at));
 assert.ok(new Set(Array.from({length:7},(_,i)=>routeDailyDemand(profile,a,b,at+i*DAY).expected)).size>1);
 assert.ok(new Set(Array.from({length:10},(_,i)=>routeDailyDemand(profile,a,b,at+i*7*DAY).scenario)).size>1);
 assert.notEqual(d.expected,routeDailyDemand(profile,a,b,Date.UTC(2026,6,13)).expected);
 assert.notEqual(d.expected,routeDailyDemand(profile,b,a,at).expected);
 assert.ok(d.scenario>=d.low&&d.scenario<=d.high);
 const flat={...profile,settings:{dynamicDemand:false}};
 assert.equal(routeDailyDemand(flat,a,b,at).scenario,routeDailyDemand(flat,a,b,at+7*DAY).scenario);
});
test("daily directional pool is split across flights; capacity uses purchased cabin and no aircraft means zero",()=>{
 const rt=attachPassengerDemand(runtime()),x=rt.lifecycle.records[key(first)].demand,y=rt.lifecycle.records[key(second)].demand,z=rt.lifecycle.records[key(back)].demand;
 const daily=routeDailyDemand(profile,a,b,at);
 assert.equal(x.expectedRequests+y.expectedRequests,daily.expected);
 assert.equal(x.scenarioRequests+y.scenarioRequests,daily.scenario);
 assert.equal(z.scenarioRequests,routeDailyDemand(profile,b,a,at).scenario);
 assert.equal(x.seats,cabin.economy.count);assert.equal(y.seats,0);assert.equal(y.potentialUnserved,y.scenarioRequests);
 assert.equal(x.potentialServed+x.potentialUnserved,x.scenarioRequests);
 assert.deepEqual(aircraftSeatCapacity(undefined),{economy:0,premium:0,business:0,first:0});
 assert.deepEqual(attachPassengerDemand(runtime([first])).lifecycle.records[key(first)].demand,x);
 assert.deepEqual(attachPassengerDemand(rt,rt),rt);
 assert.throws(()=>validateFlightDemand({...x,potentialServed:x.seats+1},first),/Invalid flight demand/);
});
test("network changes cannot redraw already due flight demand; future flights share residual daily demand",()=>{
 const rt=attachPassengerDemand(runtime([first,second],first.scheduled)),extra=leg(4,"20:00"),nextRow=row(extra,at+20*3600000,1),p={...profile,routes:[...profile.routes,extra]};
 const next=attachPassengerDemand(runtime([first,second,nextRow],first.scheduled,p),rt),xs=Object.values(next.lifecycle.records).map(r=>r.demand);
 assert.deepEqual(xs[0],rt.lifecycle.records[key(first)].demand);
 assert.equal(xs.reduce((s,d)=>s+d.scenarioRequests,0),routeDailyDemand(profile,a,b,at).scenario);
 assert.equal(xs.reduce((s,d)=>s+d.expectedRequests,0),routeDailyDemand(profile,a,b,at).expected);
});

import {airportMarket,marketPotential} from "../src/airportMarket.js";
import {validateHomebase} from "../src/homebase.js";
test("airport category and leisure profiles influence hypothetical market demand",()=>{
 const hub={...a,iata:"MUC",type:"large_airport",scheduled:true},regional={...b,iata:"ZZZ",type:"small_airport",scheduled:true},large={...b,iata:"ZZZ",type:"large_airport",scheduled:true};
 assert.ok(routeDailyDemand(profile,hub,large,at).expected>routeDailyDemand(profile,hub,regional,at).expected);
 assert.ok(routeDailyDemand(profile,hub,{...regional,scheduled:false},at).expected<routeDailyDemand(profile,hub,regional,at).expected);
 const pmi={...b,iata:"PMI",type:"large_airport"},jan=Date.UTC(2026,0,5),jul=Date.UTC(2026,6,6);
 assert.ok(routeDailyDemand(profile,hub,pmi,jul).expected>routeDailyDemand(profile,hub,pmi,jan).expected);
 assert.ok(airportMarket(pmi).tourism>airportMarket(hub).tourism);
 assert.equal(airportMarket(b).source,"unknown-category-fallback");
 assert.ok(marketPotential(hub,large,250).base>marketPotential(hub,large,5000).base);
 const snap=validateHomebase({...hub,ident:"EDDM",icao:"EDDM",name:"Munich",country:"DE"});
 assert.equal(snap.type,"large_airport");assert.equal(snap.scheduled,true);assert.equal(snap.country,"DE");
});
test("existing market dates retain previous model during upgrade and new dates adopt airport model",()=>{
 const old=attachPassengerDemand(runtime([first,second]));
 const legacy=routeDailyDemand(profile,a,b,at,{legacy:true});
 const records=Object.fromEntries([first,second].map((r,i)=>{
  const d={...old.lifecycle.records[key(r)].demand,expectedRequests:Math.floor(legacy.expected/2)+(i===0?legacy.expected%2:0),scenarioRequests:Math.floor(legacy.scenario/2)+(i===0?legacy.scenario%2:0)};
  delete d.marketModel;d.potentialServed=Math.min(d.seats,d.scenarioRequests);d.potentialUnserved=d.scenarioRequests-d.potentialServed;
  return [key(r),{...r,demand:d}];
 }));
 const prior={...old,lifecycle:{cursor:first.scheduled,records}};
 const tomorrow=row(r1,first.scheduled+DAY,1);
 const next=attachPassengerDemand(runtime([first,second,tomorrow],first.scheduled),prior);
 assert.deepEqual(next.lifecycle.records[key(first)].demand,records[key(first)].demand);
 assert.equal(next.lifecycle.records[key(second)].demand.marketModel,1);
 assert.equal(next.lifecycle.records[key(tomorrow)].demand.marketModel,2);
 assert.equal(next.lifecycle.records[key(first)].demand.scenarioRequests+next.lifecycle.records[key(second)].demand.scenarioRequests,legacy.scenario);
});
