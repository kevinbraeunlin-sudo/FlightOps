import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft} from "../src/aircraft.js";
import {genericLivery,liveryPreviewCandidates} from "../src/liveryCatalog.js";
test("Lufthansa A318 without a saved livery displays the same-type generic preview",()=>{
 const model=getAircraft("a318-100");
 assert.equal(model.liveries.some(l=>l.airline==="DLH"),false);
 assert.equal(genericLivery(model).image,"images/A318/generic.png");
 assert.deepEqual(liveryPreviewCandidates(null,model).map(l=>l.image),["images/A318/generic.png"]);
});
test("prefer assigned airline image and then generic, with no duplicate or other airline fallback",()=>{
 for(const id of ["a350-900","787-9"]){
  const m=getAircraft(id),l=m.liveries.find(l=>l.airline==="DLH"&&l.image),g=genericLivery(m);
  assert.ok(l&&g);
  assert.deepEqual(liveryPreviewCandidates(l,m),[l,g]);
  assert.deepEqual(liveryPreviewCandidates(g,m),[g]);
  assert.deepEqual(liveryPreviewCandidates({name:"Missing"},m),[g]);
 }
 assert.deepEqual(liveryPreviewCandidates(null,{liveries:[{name:"Other",airline:"AFR",image:"other.png"}]}),[]);
 assert.deepEqual(liveryPreviewCandidates(null,undefined),[]);
});
