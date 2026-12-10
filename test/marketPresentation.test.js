import test from "node:test";
import assert from "node:assert/strict";
import {marketFamilies,marketOrderSummary} from "../src/marketPresentation.js";
import {AIRCRAFT,getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
import {defaultOptions,orderQuote} from "../src/aircraftOrder.js";
test("market groups every model once by maker and family, with verified offered price bounds",()=>{
 const groups=marketFamilies(AIRCRAFT,"price");
 assert.equal(groups.flatMap(g=>g.models).length,AIRCRAFT.length);
 assert.equal(new Set(groups.map(g=>g.key)).size,groups.length);
 for(const g of groups){assert.ok(g.models.every(m=>m.maker===g.maker));const prices=g.models.map(m=>m.gamePriceUsd).filter(Number.isFinite);assert.equal(g.minPrice,prices.length?Math.min(...prices):null);assert.equal(g.offered,g.models.filter(m=>m.marketEligible).length);assert.deepEqual(prices,[...prices].sort((a,b)=>a-b));}
 assert.ok(groups.some(g=>g.family==="A320neo Family"));
});
test("market quote uses authoritative equipment and cabin price times quantity",()=>{
 const model=getAircraft("a320neo"),cabin=defaultCabin(model),options=defaultOptions(model.id),base=orderQuote(model,cabin,options);
 const profile={balance:base.total*3},summary=marketOrderSummary(model,cabin,options,2,profile);
 assert.deepEqual(summary.quote,base);assert.equal(summary.total,base.total*2);assert.equal(summary.remaining,base.total);assert.equal(summary.seats,model.maxPassengers);assert.ok(summary.affordable);
 const upgraded=marketOrderSummary(model,cabin,{...options,engine:"pw1100"},2,profile);
 assert.equal(upgraded.total-summary.total,700000);
 assert.equal(marketOrderSummary(model,cabin,options,4,profile).affordable,false);
 assert.equal(marketOrderSummary(model,cabin,options,4,{balance:0,unlimitedTestFunds:true}).remaining,null);
 assert.throws(()=>marketOrderSummary(model,cabin,options,0,profile),/1–50/);
 assert.equal(profile.balance,base.total*3);
});

test("747 model order follows generations, with SP between -200 and -300 and -8 last",()=>{
 const family=marketFamilies(AIRCRAFT.filter(a=>a.maker==="Boeing")).find(g=>g.family==="747 Family");
 assert.deepEqual(family.models.map(m=>m.id),["747-100","747-200","747sp","747-300","747-400","747-8"]);
 const filtered=marketFamilies(family.models.filter(m=>["747-8","747-400","747-200"].includes(m.id)))[0];
 assert.deepEqual(filtered.models.map(m=>m.id),["747-200","747-400","747-8"]);
 const byPrice=marketFamilies(family.models,"price")[0];assert.equal(byPrice.models[0].id,"747-100");assert.equal(byPrice.models.at(-1).id,"747-8");
});
