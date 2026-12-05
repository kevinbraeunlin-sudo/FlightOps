import test from "node:test";
import assert from "node:assert/strict";
import {defaultRegistrationPrefix,generateRegistrations,nextRegistrationSuffix,manualRegistrations,resizeDeliverySelection,selectDeliveryStand} from "../src/purchasePlanning.js";
import {AIRLINES} from "../src/airlines.js";
test("all game airline countries have an editable nationality default",()=>{
 for(const a of AIRLINES)assert.ok(defaultRegistrationPrefix(a.countryCode),a.icao);
 assert.equal(defaultRegistrationPrefix("DE"),"D-");assert.equal(defaultRegistrationPrefix("MX"),"XA-");assert.equal(defaultRegistrationPrefix("US"),"N");
});
test("batch registration generation skips occupied registrations and preserves width",()=>{
 assert.deepEqual(generateRegistrations("D-","aaaa",4,["D-AAAB","DAAAD"]),["D-AAAA","D-AAAC","D-AAAE","D-AAAF"]);
 assert.deepEqual(generateRegistrations("D-","AAAZ",2),["D-AAAZ","D-AABA"]);
 assert.deepEqual(generateRegistrations("N","0098",3),["N0098","N0099","N0100"]);
 assert.equal(nextRegistrationSuffix("A9"),"B0");
 assert.throws(()=>generateRegistrations("D-","AAAA",2,["DAAAA"]),/already in use/);
 assert.throws(()=>generateRegistrations("D-","ZZZZ",2),/exhausted/);
});
test("manual registration overrides still validate unique identities",()=>{
 assert.deepEqual(manualRegistrations("D-AAAA\nD-AABX",2),["D-AAAA","D-AABX"]);
 assert.throws(()=>manualRegistrations("D-AAAA,D-AAAA",2));
 assert.throws(()=>manualRegistrations("D-AAAA",1,["DAAAA"]));
});
test("delivery selection preserves every aircraft and advances to next missing stand",()=>{
 const a=selectDeliveryStand([],3,0,"way/1");assert.deepEqual(a,{selected:["way/1","",""],index:1});
 const b=selectDeliveryStand(a.selected,3,1,"way/2");assert.equal(b.index,2);
 assert.equal(selectDeliveryStand(b.selected,3,2,"way/1"),null);
 const c=selectDeliveryStand(b.selected,3,2,"way/3");assert.deepEqual(c.selected,["way/1","way/2","way/3"]);
 assert.deepEqual(selectDeliveryStand(c.selected,3,0,"way/4").selected,["way/4","way/2","way/3"]);
 assert.deepEqual(resizeDeliverySelection(c.selected,2),["way/1","way/2"]);
});
