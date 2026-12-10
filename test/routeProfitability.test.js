import test from "node:test";
import assert from "node:assert/strict";
import {routeProfitability} from "../src/routeProfitability.js";
const day=86400000,t=Date.UTC(2026,11,10);
const row=(a,b,at,revenue,cost,pax,seats)=>({originId:a,destinationId:b,actual:{IN:at},settlement:{at,revenue,costs:{fuel:cost},net:revenue-cost},booking:{transported:{economy:pax}},demand:{seats}});
test("directional route results aggregate actual settlements only and reconcile across time windows",()=>{
 const records=[row(1,2,t,1000,800,10,20),row(1,2,t+day,500,700,5,20),row(2,1,t,2000,800,20,20),{originId:1,destinationId:2,actual:{OUT:t},demand:{seats:20}}];
 const result=routeProfitability(records);
 assert.equal(result.length,2);assert.equal(result[0].key,"2:1");
 const x=result[1];assert.equal(x.net,0);assert.equal(x.flights,2);assert.equal(x.passengers,15);assert.equal(x.loadFactor,.375);assert.equal(x.revenue,1500);assert.equal(x.costs,1500);
 assert.equal(routeProfitability(records,{from:t+day,to:t+2*day})[0].net,-200);
 assert.equal(routeProfitability(records,{from:t+2*day}).length,0);
});
