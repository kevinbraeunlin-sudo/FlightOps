import test from "node:test";
import assert from "node:assert/strict";
import {reviewEntries,reviewOverlay,previewAirportTaxi} from "../src/airportReview.js";
test("review layers preserve independent inbound/outbound saved profiles and do not write preferences",()=>{
 const profile={homebase:{id:1},airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],operatingRules:[{name:"IN",flow:"05",direction:"arrival",runwayEnd:"05L",standIds:["node/1"],wayIds:["way/2"],modelIds:[]},{name:"OUT",flow:"05",direction:"departure",runwayEnd:"05R",standIds:[],wayIds:["way/3"],modelIds:[]}]}]};
 const stands=[{id:"node/1",position:{lat:1,lng:2}}],features=[{id:"way/2",geometry:[{lat:1,lon:2},{lat:1,lon:3}]},{id:"way/3",geometry:[{lat:1,lon:2},{lat:2,lon:2}]}],before=JSON.stringify(profile);
 const entries=reviewEntries(profile,1,stands);
 assert.equal(entries.find(e=>e.id==="rule:IN").layer,"arrival");
 assert.equal(reviewOverlay(entries,["departure","arrival"],"rule:IN",features,{nodes:{}},stands).length,1);
 assert.equal(reviewOverlay(entries,["arrival"],"",features,{nodes:{}},stands)[0].lines.length,1);
 assert.equal(JSON.stringify(profile),before);
 assert.throws(()=>previewAirportTaxi({profile,airport:{id:1},stand:null},{}),/verified mapped stand/);
});
