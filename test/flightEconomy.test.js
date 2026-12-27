import test from "node:test";
import assert from "node:assert/strict";
import {suggestedFares,validateFares} from "../src/ticketFares.js";
import {flightSettlement,reconcileEconomy,restoreEconomy,applyEconomyProfile} from "../src/flightEconomy.js";
import {validateFleetBalance} from "../src/fleet.js";
import {getAircraft} from "../src/aircraft.js";
const at=Date.UTC(2026,11,15),H=3600000;
const a={id:1,lat:48.35,lng:11.78},b={id:2,lat:50.86,lng:7.14};
const model=getAircraft("a320neo"),classes={economy:100,premium:0,business:10,first:0},r={routeId:1,originId:1,destinationId:2,scheduled:at,aircraftId:1,actual:{OUT:at,OFF:at+600000,ON:at+H,IN:at+H+600000},booking:{booked:classes,transported:classes}};
const key="1:"+at;
const profile={startingCapital:100000,balance:100000,fleet:[{id:1,modelId:model.id,pricePaid:1,testFunded:true}],routes:[{id:1,origin:a,destination:b}]};
const runtime={bookingVersion:1,scenario:{profile,mappedAirports:[a,b],from:at- H,to:at+24*H},lifecycle:{cursor:at-H,records:{[key]:{...r,actual:{},booking:{booked:classes,transported:null}}}}};
test("synthetic one-way fare curve is monotonic, degressive and class-specific",()=>{
 const f=suggestedFares(500/1.852);assert.equal(f.economy,130);
 const g=suggestedFares(10000/1.852);assert.equal(g.economy,880);
 assert.ok(g.economy/10000<f.economy/500);
 assert.ok(g.first>g.business&&g.business>g.premium&&g.premium>g.economy);
 assert.deepEqual(validateFares(g),g);assert.throws(()=>validateFares({...g,economy:0}),/Invalid one-way/);
});
test("actual IN settlement recognizes manifest revenue once and reconciles cash",()=>{
 const init=reconcileEconomy(runtime),old=init.lifecycle.records[key],finished={...init,lifecycle:{cursor:r.actual.IN,records:{[key]:{...old,...r}}}};
 const done=reconcileEconomy(finished,init),x=done.lifecycle.records[key].settlement;
 assert.equal(x.revenue,old.fares.economy*100+old.fares.business*10);
 assert.equal(x.net,x.revenue-Object.values(x.costs).reduce((a,b)=>a+b,0));
 assert.ok(x.fuelKg>0);assert.equal(flightSettlement({...r,actual:{}},model,a,b),null);
 assert.deepEqual(reconcileEconomy(done,done),done);
 const applied=applyEconomyProfile(profile,done);
 assert.equal(applied.profile.balance,100000+x.net);
 assert.deepEqual(applyEconomyProfile(applied.profile,applied.runtime),applied);
 assert.equal(validateFleetBalance(100000,applied.profile.balance,profile.fleet,x.net),applied.profile.balance);
 assert.deepEqual(restoreEconomy(applied.runtime,applied.runtime),applied.runtime);
 const corrupt=JSON.parse(JSON.stringify(applied.runtime));corrupt.lifecycle.records[key].settlement.net++;
 assert.throws(()=>restoreEconomy(corrupt,corrupt),/Invalid flight settlement/);
});
test("booked flight retains original prices; low-demand completed flight can lose cash",()=>{
 const init=reconcileEconomy(runtime);
 const changed={...init,scenario:{...init.scenario,profile:{...profile,routes:[{...profile.routes[0],fares:{economy:1,premium:1,business:1,first:1}}]}}};
 assert.deepEqual(reconcileEconomy(changed,init).lifecycle.records[key].fares,init.lifecycle.records[key].fares);
 const loss=flightSettlement({...r,fares:{economy:1,premium:1,business:1,first:1}},model,a,b);
 assert.ok(loss.net<0);
 assert.equal(validateFleetBalance(100,100+loss.net,[],loss.net),100+loss.net);
 assert.throws(()=>validateFleetBalance(100,-10,[]),/Invalid airline finances/);
});

test("unlimited test funds preserve actual IN settlements and reconcile cash exactly once",()=>{
 const testProfile={...profile,unlimitedTestFunds:true},initial={...runtime,scenario:{...runtime.scenario,profile:testProfile}};
 const started=reconcileEconomy(initial),old=started.lifecycle.records[key];
 const airborne={...started,lifecycle:{cursor:r.actual.ON,records:{[key]:{...old,actual:{OUT:r.actual.OUT,OFF:r.actual.OFF,ON:r.actual.ON},booking:{booked:classes,transported:null}}}}};
 const pending=reconcileEconomy(airborne,started);
 assert.equal(pending.lifecycle.records[key].settlement,undefined);
 assert.equal(applyEconomyProfile(testProfile,pending).profile.balance,testProfile.balance);
 const finished={...pending,lifecycle:{cursor:r.actual.IN,records:{[key]:{...pending.lifecycle.records[key],...r}}}};
 const done=reconcileEconomy(finished,pending),settlement=done.lifecycle.records[key].settlement;
 assert.ok(settlement.revenue>0);assert.ok(Object.values(settlement.costs).every(n=>n>0));
 const applied=applyEconomyProfile(testProfile,done);
 assert.equal(applied.profile.unlimitedTestFunds,true);assert.equal(applied.profile.balance,testProfile.balance+settlement.net);
 assert.equal(applied.profile.operatingNetUsd,settlement.net);
 assert.deepEqual(applyEconomyProfile(applied.profile,applied.runtime),applied);
 assert.deepEqual(restoreEconomy(applied.runtime,applied.runtime),applied.runtime);
});

import {BOEING_ACTIVATED_IDS} from "../src/boeingRelease.js";
import {BOEING_V1_SETTLEMENT_MTOW} from "../src/flightEconomyHistory.js";
import {operatingNet} from "../src/flightEconomy.js";
test("v209 startup regression: all 32 released Boeing types restore old AND new exact settlements without repricing",()=>{
 for(const id of BOEING_ACTIVATED_IDS){
  const m=getAircraft(id),historicMtow=id==="787-9"?254011:75000;
  assert.deepEqual(BOEING_V1_SETTLEMENT_MTOW[id],[historicMtow,m.mtowKg],id);
  const p={...profile,fleet:[{...profile.fleet[0],modelId:id}]};
  const fares={economy:120,premium:220,business:400,first:800};
  const first={...r,fares},second={...first,scheduled:at+2*H,actual:Object.fromEntries(Object.entries(r.actual).map(([k,v])=>[k,v+2*H]))};
  first.settlement=flightSettlement(first,{...m,mtowKg:historicMtow},a,b);
  second.settlement=flightSettlement(second,m,a,b);
  const records={[key]:first,["1:"+second.scheduled]:second};
  const net=first.settlement.net+second.settlement.net;
  const saved={...runtime,economyVersion:1,economySince:at-H,scenario:{...runtime.scenario,profile:{...p,operatingNetUsd:net,balance:p.balance+net}},lifecycle:{cursor:second.actual.IN,records}};
  const reloaded=JSON.parse(JSON.stringify(saved));
  assert.deepEqual(restoreEconomy(reloaded,reloaded),saved,id);
  assert.deepEqual(reconcileEconomy(reloaded,reloaded),saved,id);
  assert.deepEqual(reconcileEconomy(reloaded),saved,id);
  assert.equal(operatingNet(reloaded),net,id);
  assert.deepEqual(applyEconomyProfile(saved.scenario.profile,reloaded).profile,saved.scenario.profile,id);
  const bad=JSON.parse(JSON.stringify(saved));bad.lifecycle.records[key].settlement.costs.fuel++;bad.lifecycle.records[key].settlement.net--;
  assert.throws(()=>restoreEconomy(bad,bad),/Invalid flight settlement/,id);
  assert.throws(()=>reconcileEconomy(bad,bad),/Invalid flight settlement/,id);
  const badRevenue=JSON.parse(JSON.stringify(saved));badRevenue.lifecycle.records[key].settlement.revenue++;badRevenue.lifecycle.records[key].settlement.net++;
  assert.throws(()=>restoreEconomy(badRevenue,badRevenue),/Invalid flight settlement/,id);
  const missing=JSON.parse(JSON.stringify(saved));delete missing.lifecycle.records[key].settlement;
  assert.throws(()=>restoreEconomy(missing,missing),/Invalid flight settlement/,id);
  const third={...first,scheduled:at+4*H,actual:Object.fromEntries(Object.entries(r.actual).map(([k,v])=>[k,v+4*H]))};delete third.settlement;
  const k3="1:"+third.scheduled,next={...reloaded,lifecycle:{cursor:third.actual.IN,records:{...reloaded.lifecycle.records,[k3]:third}}};
  const finished=reconcileEconomy(next,reloaded);
  assert.deepEqual(finished.lifecycle.records[key].settlement,first.settlement,id);
  assert.deepEqual(finished.lifecycle.records[k3].settlement,flightSettlement(third,m,a,b),id);
 }
});

test("new settlements pin the exact cost basis and accept reordered ledger fields",()=>{
 const init=reconcileEconomy(runtime),old=init.lifecycle.records[key],done=reconcileEconomy({...init,lifecycle:{cursor:r.actual.IN,records:{[key]:{...old,...r}}}},init),rec=done.lifecycle.records[key];
 assert.equal(rec.settlementBasis.modelId,model.id);assert.equal(rec.settlementBasis.mtowKg,model.mtowKg??75000);
 const copy=JSON.parse(JSON.stringify(done)),x=copy.lifecycle.records[key].settlement;copy.lifecycle.records[key].settlement={net:x.net,costs:{operations:x.costs.operations,handling:x.costs.handling,airport:x.costs.airport,fuel:x.costs.fuel},fuelKg:x.fuelKg,revenue:x.revenue,at:x.at,version:x.version};
 assert.deepEqual(restoreEconomy(copy,copy),copy);assert.deepEqual(reconcileEconomy(copy,copy),copy);
 copy.lifecycle.records[key].settlementBasis.mtowKg+=10000;assert.throws(()=>restoreEconomy(copy,copy),/recorded cost basis mismatch/);
});
test("unversioned historic cost inputs recover only a fully matching ledger, never a missing entry",()=>{
 const init=reconcileEconomy(runtime),old=init.lifecycle.records[key],rec={...old,...r};rec.settlement=flightSettlement(rec,{...model,mtowKg:82317},a,b);
 const saved={...init,lifecycle:{cursor:r.actual.IN,records:{[key]:rec}}};assert.deepEqual(restoreEconomy(saved,saved),saved);
 assert.deepEqual(reconcileEconomy(saved,saved),saved);assert.deepEqual(reconcileEconomy(saved,saved),saved);
 const bad=JSON.parse(JSON.stringify(saved));bad.lifecycle.records[key].settlement.costs.airport+=10000;bad.lifecycle.records[key].settlement.net-=10000;assert.throws(()=>restoreEconomy(bad,bad),/legacy cost inputs/);
});

test("reconcile economy preserves mixed historical and pending record totals in key order",()=>{
 const init=reconcileEconomy(runtime),old=init.lifecycle.records[key],secondKey="1:"+(at+2*H);
 const pending={...old,scheduled:at+2*H,actual:{},booking:{booked:classes,transported:null}};
 const finished={...init,lifecycle:{cursor:r.actual.IN,records:{[key]:{...old,...r},[secondKey]:pending}}};
 const done=reconcileEconomy(finished,init);
 assert.equal(operatingNet(done),done.lifecycle.records[key].settlement.net);
 assert.equal(done.lifecycle.records[secondKey].settlement,undefined);
 assert.deepEqual(reconcileEconomy(done,done),done);
 assert.deepEqual(restoreEconomy(done,done),done);
});

test("repeated reconciliation never trusts a changed pinned settlement or pays twice",()=>{
 const init=reconcileEconomy(runtime),old=init.lifecycle.records[key],done=reconcileEconomy({...init,lifecycle:{cursor:r.actual.IN,records:{[key]:{...old,...r}}}},init);
 assert.deepEqual(reconcileEconomy(done,done),done);
 assert.deepEqual(reconcileEconomy(structuredClone(done),structuredClone(done)),done);
 const applied=applyEconomyProfile(profile,done);
 assert.deepEqual(applyEconomyProfile(applied.profile,applied.runtime),applied);
 for(const mutate of [r=>{r.settlement.costs.fuel++;r.settlement.net--;},r=>r.settlementBasis.mtowKg+=10000,r=>r.booking.transported.economy++,r=>r.actual.IN+=H]){
  const bad=structuredClone(done);mutate(bad.lifecycle.records[key]);
  assert.throws(()=>reconcileEconomy(bad,bad),/Invalid flight settlement/);
  assert.throws(()=>restoreEconomy(bad,bad),/Invalid flight settlement/);
 }
});
