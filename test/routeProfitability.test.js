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

test("finance state distinguishes unavailable, empty, in-progress and settled ledgers",async()=>{
 const {financeLedgerStatus}=await import("../src/routeProfitability.js");
 assert.equal(financeLedgerStatus(null).mode,"legacy");
 assert.equal(financeLedgerStatus(null,true).mode,"not-started");
 assert.equal(financeLedgerStatus({lifecycle:{cursor:t,records:{}}},true).mode,"initializing");
 const empty={economyVersion:1,lifecycle:{cursor:t,records:{}}};
 assert.deepEqual(financeLedgerStatus(empty,true),{active:true,mode:"active",settled:0,untracked:0,inProgress:0,asOf:t});
 const state={...empty,lifecycle:{cursor:t+day,records:{a:row(1,2,t,1000,800,10,20),b:{actual:{OUT:t}},c:{actual:{OUT:t,IN:t+1}},d:{actual:{}}}}};
 assert.deepEqual(financeLedgerStatus(state,true),{active:true,mode:"active",settled:1,untracked:1,inProgress:1,asOf:t+day});
});

test("POE display clock changes only catch-up flags and keeps committed projections",async()=>{
 const {poeViewAt}=await import("../src/poeOperations.js");
 const view={active:true,at:t,rewound:false,catchingUp:false,markers:[{id:1}],flights:[{routeId:1}],tails:[{id:1}],gateState:{occupied:[],reservations:[]}};
 assert.strictEqual(poeViewAt(view,t+59999),view);
 for(const [now,rewound,catchingUp] of [[t-1,true,false],[t+60000,false,true],[t,false,false]]){
  const next=poeViewAt(view,now);
  assert.equal(next.rewound,rewound);assert.equal(next.catchingUp,catchingUp);
  for(const key of ["markers","flights","tails","gateState"])assert.strictEqual(next[key],view[key]);
 }
 assert.equal(view.rewound,false);assert.equal(view.catchingUp,false);
 assert.equal(poeViewAt(null,t),null);
});
