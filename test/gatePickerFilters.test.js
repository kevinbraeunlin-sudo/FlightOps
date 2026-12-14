import test from "node:test";
import assert from "node:assert/strict";
import {gateFilterModels,gateFilterScope,gateFilterRows,toggleFilteredGate,addFilteredGates,gateSearchMatches} from "../src/gatePickerFilters.js";
const stand=(id,label,standCode,extra={})=>({id,label,standCode,parkingVersion:2,position:{lat:1,lng:1},accessPath:[1,2],...extra});
const stands=[stand("c","A11","C"),stand("e","22","E"),stand("f","26","F"),stand("x","34A","F",{accessPath:[]}),stand("u","99",undefined)];
const models=gateFilterModels(["a318-100","a350-900","a380-800"]);
const rows=(code,q="",p={})=>gateFilterRows(stands,p,1,gateFilterScope(models,code),q);
test("code filters include larger compatible gates but do not grant widebody unknown capacity",()=>{
 assert.equal(models.length,3);
 assert.deepEqual(rows("E").filter(s=>s.eligible).map(s=>s.id),["e","f"]);
 assert.deepEqual(rows("F").filter(s=>s.eligible).map(s=>s.id),["f"]);
 assert.deepEqual(rows("C").filter(s=>s.eligible).map(s=>s.id),["c","e","f","u"]);
 assert.equal(rows("C").find(s=>s.id==="u").provisional,true);
 assert.equal(rows("F").find(s=>s.id==="x").eligible,false);
});
test("saved aircraft rules remain authoritative and search preserves selections",()=>{
 const profile={airportPreferences:[{airportId:1,aircraftGateRules:[{modelId:"a350-900",standIds:["f"]}]}]};
 assert.deepEqual(rows("E","",profile).filter(s=>s.eligible).map(s=>s.id),["f"]);
 const filtered=rows("E","26");
 assert.deepEqual(addFilteredGates(["c"],filtered),["c","f"]);
 assert.deepEqual(toggleFilteredGate(["c"],"e",filtered),["c"]);
 assert.deepEqual(toggleFilteredGate(["c","f"],"c",filtered),["f"]);
 assert.deepEqual(toggleFilteredGate([],"x",rows("F")),[]);
 assert.deepEqual(addFilteredGates(["c"],filtered,1),["c"]);
 assert.equal(gateSearchMatches({label:"34 A"},"34a"),true);
});
test("type scope is limited to actual route models",()=>{
 assert.equal(gateFilterScope(models,"E","a318-100").length,0);
 assert.equal(gateFilterScope(models,"E","a350-900").length,1);
});