import test from "node:test";
import assert from "node:assert/strict";
import {airportWorkspaceList} from "../src/airportWorkspace.js";
test("airport inventory includes planned, disabled and owned aircraft locations without duplicating active airports",()=>{
 const a=(id,iata)=>({id,iata}),m=a(1,"MUC"),h=a(2,"HAM"),b=a(3,"BER"),f=a(4,"FRA"),s=a(5,"STR");
 const rows=airportWorkspaceList({homebase:m,routes:[{origin:m,destination:h,enabled:true},{origin:h,destination:b,enabled:false}],openedRoutes:[{origin:m,destination:f},{origin:m,destination:h}],fleet:[{location:s}]});
 assert.deepEqual(rows.map(r=>r.airport.id),[1,2,3,4,5]);
 assert.deepEqual(rows.map(r=>r.active),[true,true,false,false,false]);assert.equal(rows.filter(r=>r.homebase).length,1);assert.deepEqual(airportWorkspaceList({}),[]);
});
