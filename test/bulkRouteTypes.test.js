import test from "node:test";import assert from "node:assert/strict";
import {bulkTypeOptions,addTypeToRoutes} from "../src/bulkRouteTypes.js";
import {validateSchedule} from "../src/schedule.js";
const now=Date.UTC(2026,11,7,6),airport=(id,lng)=>({id,ident:"A"+id,name:"Airport "+id,icao:"",iata:"",lat:48,lng,zone:"UTC"}),a=airport(1,10),b=airport(2,12),c=airport(3,14),far={...airport(4,-100),lat:20};
const route=(id,origin,destination,departure,extra={})=>validateSchedule({id,origin,destination,flightNumber:String(id),departure,days:[0,1,2,3,4,5,6],modelIds:["a320-200"],blockMinutes:60,enabled:true,timeBasis:"utc",...extra});
const out=route(1,a,b,"07:00"),back=route(2,b,a,"09:30",{returnOfId:1}),independent=route(3,a,c,"10:00"),p={homebase:a,operationsMode:"point",routes:[out,back,independent],fleet:[{id:1,modelId:"a320-200"},{id:2,modelId:"737-800"}],dispatch:{flights:[{routeId:1}]},balance:99};
test("batch adds an owned type to both directions without changing schedule or dispatch",()=>{
 const opts=bulkTypeOptions(p,"737-800",now);assert.equal(opts.filter(g=>g.eligible).length,2);
 const n=addTypeToRoutes(p,{modelId:"737-800",routeKeys:["1:2","1:3"]},now);
 assert.ok(n.routes.every(r=>r.modelIds.join()==="a320-200,737-800"));
 assert.deepEqual(n.routes.map(r=>({...r,modelIds:["a320-200"]})),p.routes);assert.equal(n.dispatch,p.dispatch);assert.equal(n.balance,p.balance);assert.equal(p.routes[0].modelIds.length,1);
 assert.equal(addTypeToRoutes(n,{modelId:"737-800",routeKeys:["1:2"]},now),n);
});
test("out of range, unknown selection, unowned type and insufficient turnaround cannot partially update",()=>{
 const q={...p,routes:[...p.routes,route(4,a,far,"14:00")]};
 assert.ok(bulkTypeOptions(q,"737-800",now).find(g=>g.key==="1:4").problem);
 assert.throws(()=>addTypeToRoutes(q,{modelId:"737-800",routeKeys:["1:2","1:4"]},now),/range/);
 assert.throws(()=>addTypeToRoutes(p,{modelId:"a350-900",routeKeys:["1:2"]},now),/owned/);
 assert.throws(()=>addTypeToRoutes(p,{modelId:"737-800",routeKeys:["99:100"]},now),/no longer/);
 const short={...p,routes:[out,{...back,departure:"08:30"},independent]};
 assert.ok(bulkTypeOptions(short,"737-800",now).find(g=>g.key==="1:2").problem);
 assert.equal(q.routes[0].modelIds.length,1);
});

test("batch removes a type from all legs, clears obsolete overrides and cannot empty a flight type list",()=>{
 const n=addTypeToRoutes(p,{modelId:"737-800",routeKeys:["1:2","1:3"]},now);
 n.routes=n.routes.map(r=>({...r,rotationTurnaroundByModel:{"737-800":70}}));
 const removed=addTypeToRoutes(n,{modelId:"737-800",mode:"remove",routeKeys:["1:2","1:3"]},now);
 assert.ok(removed.routes.every(r=>r.modelIds.join()==="a320-200"&&Object.keys(r.rotationTurnaroundByModel).length===0));
 assert.throws(()=>addTypeToRoutes(removed,{modelId:"a320-200",mode:"remove",routeKeys:["1:2"]},now),/eligible aircraft types/);
 assert.equal(removed.dispatch,p.dispatch);
});
