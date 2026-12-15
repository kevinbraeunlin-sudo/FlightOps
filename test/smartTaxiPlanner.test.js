import test from "node:test";
import assert from "node:assert/strict";
import {smartTaxiProfile,smartTurnCost,smartTaxiEdgeCost} from "../src/smartTaxiCost.js";
import {surfaceRunwayAllowed,requiredDepartureTow,surfaceEdgeRulesAllow} from "../src/airportSurfacePolicy.js";
import {computeTaxiRoute} from "../src/taxiRouting.js";
const a={lat:0,lon:0},b={lat:0,lon:.001},c={lat:.001,lon:.001};
test("automatic costs use type-specific turn profiles, reject reversals and penalize crossings",()=>{
 const p=smartTaxiProfile("a321neo",22.5),heavy=smartTaxiProfile("747-8",22.5);
 assert.ok(p&&heavy);
 assert.equal(smartTurnCost(p,a,b,{lat:0,lon:.002},100,100),0);
 assert.ok(smartTurnCost(p,a,b,c,100,100)>0);
 assert.equal(smartTurnCost(p,a,b,a,100,100),Infinity);
 assert.ok(smartTaxiEdgeCost(p,{1:a,2:b,3:c},{from:1,to:2,lengthM:100},{from:2,to:3,lengthM:100},true)>100);
});
test("automatic routing considers incoming direction and avoids geometrically impossible reversal",()=>{
 const nodes={1:a,2:b,3:{lat:.00001,lon:.0005},4:{lat:.0002,lon:.0015},5:{lat:.0002,lon:.002}};
 const edges=[[1,2,100],[2,3,50],[1,4,170],[4,3,150],[3,5,170]].map(([from,to,lengthM])=>({from,to,lengthM,kind:"taxiway",wayId:"way/"+from+to,oneway:"yes"}));
 const data={features:[{id:"way/1",kind:"parking_position"},{id:"way/9",kind:"runway",nodeIds:[5,9]}],graph:{nodes,edges,positions:[{featureId:"way/1",connectedNodeIds:[1]}]}};
 // No source coordinates changed or inferred; search may reject every route if the mapped turn is impossible.
 const req={direction:"departure",modelId:"a321neo",runwayId:"way/9",runwayNodeId:5,standId:"way/1",routeMode:"network",wayIds:[],speedKt:22.5};
 const before=JSON.stringify(data);
 try{const p=computeTaxiRoute(data,req);assert.ok(p.smartRouting);assert.ok(p.estimatedTaxiSeconds>0);assert.notDeepEqual(p.nodes,[1,2,3,5]);}catch(e){if(!/No connected taxi route/.test(e.message))throw e;}
 assert.equal(JSON.stringify(data),before);
});
test("MMMX historical Code F runway and towing procedures are hard constraints, not preferences",()=>{
 assert.equal(surfaceRunwayAllowed({icao:"MMMX"},"05L","747-8"),false);
 assert.equal(surfaceRunwayAllowed({icao:"MMMX"},"05R","747-8"),true);
 assert.equal(surfaceRunwayAllowed({icao:"MMMX"},"05L","a321neo"),true);
 assert.equal(requiredDepartureTow({icao:"MMMX"},{label:"35A"},"747-8"),true);
 assert.equal(requiredDepartureTow({icao:"MMMX"},{label:"33-A"},"a380-800"),true);
 assert.equal(requiredDepartureTow({icao:"MMMX"},{label:"26"},"747-8"),false);
 const rules=[{wayId:"way/3",mode:"exclude",modelIds:["747-8"]}];
 for(const movement of ["taxi","tow"])assert.equal(surfaceEdgeRulesAllow(rules,{wayId:"way/3",from:1,to:2},"747-8",movement),false);
 assert.equal(surfaceEdgeRulesAllow(rules,{wayId:"way/4",from:1,to:2},"747-8"),true);
});
