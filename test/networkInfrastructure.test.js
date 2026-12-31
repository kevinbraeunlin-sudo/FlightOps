import test from "node:test";
import assert from "node:assert/strict";
import {networkAirportIds,xpNetworkOutcome,acquireNetworkGroundSource} from "../src/networkInfrastructure.js";
test("homebase and enabled route endpoints are deduplicated; invalid and disabled routes omitted",()=>{const ids=networkAirportIds({id:1},[{originAirportId:1,destinationAirportId:2},{originAirportId:2,destinationAirportId:3},{originAirportId:3,destinationAirportId:4,enabled:false},{originAirportId:null,destinationAirportId:-1}]);assert.deepEqual(ids,[1,2,3]);assert.deepEqual(networkAirportIds(null),[]);});

test("opening a route requests both endpoints even without flights or aircraft",()=>{
 const a={id:1},b={id:2},c={id:3};
 assert.deepEqual(networkAirportIds(a,[],[{origin:a,destination:b},{origin:b,destination:c}]),[1,2,3]);
 assert.deepEqual(networkAirportIds(a,[{origin:a,destination:b,enabled:false}],[{origin:b,destination:c}]),[1,2,3]);
 assert.deepEqual(networkAirportIds(a,[],[]),[1]);
});

test("X-Plane source results never authorize a legacy fallback or live admission",()=>{assert.equal(xpNetworkOutcome({status:"staged",validation:{status:"audited"}}).state,"staged");assert.equal(xpNetworkOutcome({status:"staged",validation:{status:"audited"}}).retry,false);assert.equal(xpNetworkOutcome({status:"not-published"}).state,"unavailable");assert.equal(xpNetworkOutcome({status:"not-published"}).retry,true);assert.equal(xpNetworkOutcome({status:"unavailable"}).retry,false);assert.equal(xpNetworkOutcome({status:"staged",validation:{status:"error",reason:"Worker interrupted"}}).state,"error");assert.equal(xpNetworkOutcome({status:"error",reason:"HTTP 503"}).retry,true);assert.equal(xpNetworkOutcome(null).state,"error");});

test("network preparation always requests X-Plane; existing legacy data is not an acquisition shortcut",async()=>{
 const airport={id:1,icao:"MMMX",legacyCache:{source:"OSM",airportId:1}},calls=[];
 const staged={status:"staged",validation:{status:"audited"}};
 const messages=[];
 const result=await acquireNetworkGroundSource(airport,async(a,progress)=>{calls.push(a);progress("Validating MMMX");return staged;},m=>messages.push(m));
 assert.deepEqual(calls,[airport]);assert.deepEqual(messages,["Validating MMMX"]);assert.equal(result,staged);
 assert.equal(airport.legacyCache.source,"OSM");
});

test("Only an explicitly selected founding candidate or persisted review hub joins the acquisition queue",async()=>{
 const {setupHubAirportId}=await import("../src/networkInfrastructure.js");
 assert.equal(setupHubAirportId(null,2218),null);
 assert.equal(setupHubAirportId({step:"settings"},2218),null);
 assert.equal(setupHubAirportId({step:"homebase"},null),null);
 assert.equal(setupHubAirportId({step:"homebase"},2218),2218);
 assert.deepEqual(networkAirportIds(null,[],[],2218),[2218]);
 assert.deepEqual(networkAirportIds(null,[],[],4731),[4731]);
 assert.equal(setupHubAirportId({step:"review",homebase:{id:4731}},2218),4731);
 assert.deepEqual(networkAirportIds(null,[],[],4731),networkAirportIds({id:4731}));
 assert.deepEqual(networkAirportIds({id:4731},[],[{origin:{id:4731},destination:{id:4732}}]),[4731,4732]);
});
