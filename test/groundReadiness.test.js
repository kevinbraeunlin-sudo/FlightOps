import test from "node:test";
import assert from "node:assert/strict";
import {groundReadiness} from "../src/groundReadiness.js";
const data=(oneway="")=>({features:[{id:"node/3",kind:"parking_position"}],graph:{edges:[{from:1,to:2,kind:"runway"},{from:2,to:3,kind:"taxiway",oneway}],positions:[{featureId:"node/3",connectedNodeIds:[3]}]}});
test("shared mapped route both directions",()=>assert.deepEqual(groundReadiness(data()),{usable:true,connectedStands:1,stands:1}));
test("one-way connection is partial",()=>{assert.equal(groundReadiness(data("yes")).usable,false);assert.equal(groundReadiness(data("-1")).usable,false);});
test("disconnected or missing geometry is not ready",()=>{const d=data();d.graph.positions[0].connectedNodeIds=[4];assert.equal(groundReadiness(d).usable,false);assert.equal(groundReadiness(null).usable,false);});
