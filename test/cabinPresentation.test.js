import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft,AIRCRAFT} from "../src/aircraft.js";
import {defaultCabin,validateCabin} from "../src/cabin.js";
import {updateCabinRows,rowLimit} from "../src/cabinLayout.js";
import {cabinPresentation} from "../src/cabinPresentation.js";
import {cabinUpgradeBreakdown,orderQuote,defaultOptions} from "../src/aircraftOrder.js";
test("section geometry uses cabin space, not passenger count, and reconciles every seat",()=>{
 const m=getAircraft("a320neo"),initial=defaultCabin(m);
 let cabin=updateCabinRows(m,initial,"business",3,"lieflat");
 cabin=updateCabinRows(m,cabin,"first",2);
 const v=cabinPresentation(m,cabin),j=v.sections.find(s=>s.id==="business");
 assert.deepEqual(validateCabin(m,cabin),cabin);
 assert.equal(j.count,6);assert.deepEqual(j.layout,[1,1]);assert.equal(j.space,6*35);
 assert.equal(v.rows.reduce((n,r)=>n+r.count,0),v.stats.total);
 assert.ok(Math.abs(v.sections.reduce((n,s)=>n+s.share,0)+v.freeShare-1)<1e-10);
 assert.equal(v.sections.reduce((n,s)=>n+s.space,0),v.stats.used);
 assert.equal(initial.economy.count,m.maxPassengers);
});
test("class cost and total reconcile exactly with the authoritative order quote",()=>{
 const m=getAircraft("a350-900");
 let cabin=updateCabinRows(m,defaultCabin(m),"business",4,"lieflat");
 cabin=updateCabinRows(m,cabin,"premium",3,"extra");
 const v=cabinPresentation(m,cabin),cost=cabinUpgradeBreakdown(m,cabin);
 assert.equal(v.cost,orderQuote(m,cabin,defaultOptions(m.id)).cabin);
 assert.equal(v.cost,v.sections.reduce((n,s)=>n+s.cost,0));
 assert.equal(cost.classes.business,cabin.business.count*15000);
 assert.equal(cost.classes.premium,cabin.premium.count*3500);
 assert.equal(v.sections.find(s=>s.id==="economy").cost,0);
});
test("all passenger market models support bounded row editing and automatic economy fill",()=>{
 for(const m of AIRCRAFT.filter(a=>a.marketEligible&&a.role!=="cargo"&&Number.isSafeInteger(a.maxPassengers)&&a.maxPassengers>0)){
  let cabin=defaultCabin(m);
  for(const id of ["first","business","premium"]){
   const before=cabin,limit=rowLimit(m,cabin,id);
   cabin=updateCabinRows(m,cabin,id,Math.min(3,limit));
   for(const other of ["first","business","premium"].filter(k=>k!==id))assert.deepEqual(cabin[other],before[other]);
   const v=cabinPresentation(m,cabin);assert.ok(v.stats.valid,m.id);assert.ok(v.stats.remaining>=0&&v.stats.remaining<10,m.id);
   assert.equal(v.rows.reduce((n,r)=>n+r.count,0),v.stats.total,m.id);
  }
  assert.equal(cabinPresentation(m,defaultCabin(m)).cost,0,m.id);
 }
 const a220=getAircraft("a220-300"),v=cabinPresentation(a220,defaultCabin(a220));
 assert.deepEqual(v.sections.find(s=>s.id==="economy").layout,[2,3]);
});
