import test from "node:test";
import assert from "node:assert/strict";
import {improvesInfrastructure,inspectInfrastructure} from "../scripts/infrastructure-quality.mjs";
const old={status:"incomplete",runways:1,taxiEdges:20,locatedStands:0,connectedStands:0};
test("repair must improve and must not regress existing geometry",()=>{
 assert.equal(improvesInfrastructure(old,{...old}),false);
 assert.equal(improvesInfrastructure(old,{...old,locatedStands:2,connectedStands:1,status:"basic-connected"}),true);
 assert.equal(improvesInfrastructure(old,{...old,runways:0,locatedStands:2}),false);
 assert.equal(improvesInfrastructure(old,{...old,status:"invalid",locatedStands:2}),false);
 assert.equal(improvesInfrastructure({status:"invalid"},old),true);
});
test("invalid package remains explicitly invalid",()=>{
 const a={id:1,icao:"TEST",lat:48,lng:9,type:"small_airport"};
 assert.equal(inspectInfrastructure({code:"OA-1"},a).status,"invalid");
});
