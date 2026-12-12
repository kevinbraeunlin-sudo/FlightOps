import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft} from "../src/aircraft.js";
import {liveryPreviewCandidates} from "../src/liveryCatalog.js";
test("Lufthansa A318 without assigned livery displays its own generic preview",()=>{
 const m=getAircraft("a318-100"), candidates=liveryPreviewCandidates(null,m);
 assert.equal(candidates.length,1);
 assert.equal(candidates[0].name,"Generic");
 assert.equal(candidates[0].image,"images/A318/generic.png");
});
test("assigned airline livery remains first and missing image can fall back to same-model generic",()=>{
 const m=getAircraft("a350-900"),selected=m.liveries.find(l=>l.airline==="DLH"&&l.image);
 assert.ok(selected);
 const candidates=liveryPreviewCandidates(selected,m);
 assert.equal(candidates[0],selected);
 assert.equal(candidates[1].image,"images/A359/generic.png");
 assert.deepEqual(liveryPreviewCandidates(candidates[1],m),[candidates[1]]);
 assert.deepEqual(liveryPreviewCandidates({name:"Missing"},m),[candidates[1]]);
 assert.deepEqual(liveryPreviewCandidates(null,{liveries:[]}),[]);
});
