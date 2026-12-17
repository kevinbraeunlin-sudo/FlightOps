import test from "node:test";
import assert from "node:assert/strict";
import {networkAirportIds} from "../src/networkInfrastructure.js";
test("homebase and enabled route endpoints are deduplicated; invalid and disabled routes omitted",()=>{const ids=networkAirportIds({id:1},[{originAirportId:1,destinationAirportId:2},{originAirportId:2,destinationAirportId:3},{originAirportId:3,destinationAirportId:4,enabled:false},{originAirportId:null,destinationAirportId:-1}]);assert.deepEqual(ids,[1,2,3]);assert.deepEqual(networkAirportIds(null),[]);});

test("opening a route requests both endpoints even without flights or aircraft",()=>{
 const a={id:1},b={id:2},c={id:3};
 assert.deepEqual(networkAirportIds(a,[],[{origin:a,destination:b},{origin:b,destination:c}]),[1,2,3]);
 assert.deepEqual(networkAirportIds(a,[{origin:a,destination:b,enabled:false}],[{origin:b,destination:c}]),[1,2,3]);
 assert.deepEqual(networkAirportIds(a,[],[]),[1]);
});
