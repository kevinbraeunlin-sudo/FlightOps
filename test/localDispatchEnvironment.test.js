import test from "node:test";
import assert from "node:assert/strict";
import {createLocalDispatchLoader,dispatchAirports} from "../src/localDispatchEnvironment.js";
test("cold start awaits every local airport, including tail locations and over 30 destinations; shared concurrent reads",async()=>{
 const airport=id=>({id}),p={homebase:airport(1),fleet:[{location:airport(1)}],dispatch:{tails:[{location:airport(2)}]},routes:Array.from({length:35},(_,i)=>({enabled:true,origin:airport(1),destination:airport(i+3)}))};
 const airports=dispatchAirports(p),loaded=new Set(),calls=[];
 let unblock;const latch=new Promise(resolve=>unblock=resolve);
 const loader=createLocalDispatchLoader({ready:a=>loaded.has(a.id),load:async a=>{calls.push(a.id);await latch;loaded.add(a.id);}});
 assert.equal(airports.length,37);
 const first=loader.ensure(airports),second=loader.ensure(airports);await Promise.resolve();
 assert.equal(loader.ready(airports),false);
 unblock();await Promise.all([first,second]);
 assert.equal(loader.ready(airports),true);assert.equal(calls.length,37);
 await loader.ensure(airports);assert.equal(calls.length,37);
});
test("failed local read does not mark readiness and can be retried",async()=>{
 let ready=false,fail=true;
 const loader=createLocalDispatchLoader({ready:()=>ready,load:async()=>{if(fail)throw Error("storage");ready=true;}});
 await assert.rejects(loader.ensure([{id:1}]),/storage/);assert.equal(loader.ready([{id:1}]),false);
 fail=false;await loader.ensure([{id:1}]);assert.equal(loader.ready([{id:1}]),true);
});
