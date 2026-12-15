import test from "node:test";
import assert from "node:assert/strict";
import {weeklyMarket,weeklyAircraftPreview,recommendFrequency,rankWeeklyAircraft,minimumDailyFleet,roundTripWeeklyPreview} from "../src/weeklyDemandPlanning.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
const now=Date.UTC(2026,11,14,12),DAY=86400000,a={id:1,iata:"MUC",lat:48.35,lng:11.78,zone:"Europe/Berlin"},b={id:2,iata:"HAM",lat:53.63,lng:9.99,zone:"Europe/Berlin"};
const profile={airlineIcao:"DLH",createdAt:now,reputation:70,settings:{dynamicDemand:true},blockHistory:[]};
const model=getAircraft("a320neo"),cabin=defaultCabin(model);
const leg={id:1,origin:a,destination:b,enabled:true,timeBasis:"utc",departure:"09:00",days:[0,2,4],modelIds:[model.id]};
test("next seven UTC days count directional schedule and retain demand on days without service",()=>{
 const market=weeklyMarket(profile,a,b,now,[leg,{...leg,id:2,origin:b,destination:a}]);
 assert.equal(market.length,7);assert.equal(market[0].at,now-12*3600000);
 assert.equal(market[6].at-market[0].at,6*DAY);assert.equal(market.reduce((n,d)=>n+d.scheduled,0),3);
 const p=weeklyAircraftPreview(profile,a,b,market,model,cabin,null);
 assert.equal(p.departures,3);assert.equal(p.seats,3*195);
 assert.ok(p.days[1].expected>0);assert.equal(p.days[1].requested,0);assert.equal(p.days[1].booked,0);assert.equal(p.days[1].costs,0);
 assert.equal(p.requested,p.days.reduce((n,d)=>n+d.requested,0));assert.equal(p.unserved,Math.max(0,p.marketTotal-p.booked));assert.equal(p.net,p.revenue-p.costs);
});
test("price slider changes weekly demand and bookings using the real pricing model",()=>{
 const market=weeklyMarket(profile,a,b,now,[leg]),preview=(f,m)=>weeklyAircraftPreview(profile,a,b,market,model,cabin,f,m);
 const low=preview(2,.65),high=preview(2,1.7);
 assert.equal(low.departures,14);assert.equal(low.marketTotal,high.marketTotal);assert.equal(low.seats,high.seats);assert.ok(low.airlineDemand>high.airlineDemand);assert.ok(low.requested>high.requested);assert.ok(low.booked>=high.booked);assert.ok(low.booked<=low.seats);
 const recommendation=recommendFrequency(f=>preview(f,1));assert.ok(recommendation.frequency>=0&&recommendation.frequency<=12);
 assert.ok(recommendation.result.net>=0);
});
test("aircraft ranking prefers weekly operating result rather than arbitrary coverage",()=>{
 const opts=[{model:{id:"a"},result:{coverage:.8,net:1000}},{model:{id:"b"},result:{coverage:.91,net:100}},{model:{id:"c"},result:{coverage:.95,net:200}}];
 assert.deepEqual(rankWeeklyAircraft(opts).map(x=>x.model.id),["a","c","b"]);
 assert.equal(weeklyAircraftPreview(profile,a,b,weeklyMarket(profile,a,b,now),{...model,rangeNm:1},cabin,2),null);
});

test("frequency stops at profitable demand and can recommend no service",()=>{
 const rows=[{booked:0,net:0},{booked:240,net:120},{booked:300,net:200},{booked:300,net:250},{booked:301,net:100}];
 assert.equal(recommendFrequency(i=>rows[i]??null).frequency,2);
 assert.equal(recommendFrequency(i=>({booked:i*10,net:-i*100})).frequency,0);
 assert.equal(recommendFrequency(i=>({booked:0,net:0})).frequency,0);
});
test("27h cycles distinguish daily flight frequency from fleet floor",()=>{
 assert.equal(minimumDailyFleet(0,1620),0);assert.equal(minimumDailyFleet(1,1620),2);assert.equal(minimumDailyFleet(2,1620),3);assert.equal(minimumDailyFleet(3,1620),4);
 const out=weeklyMarket(profile,a,b,now),back=weeklyMarket(profile,b,a,now),pair=roundTripWeeklyPreview(profile,a,b,out,back,model,cabin,1);
 assert.equal(pair.net,pair.outbound.net+pair.inbound.net);assert.equal(pair.departures,14);assert.ok(pair.cycleMinutes>pair.outbound.blockMinutes+pair.inbound.blockMinutes);
});
