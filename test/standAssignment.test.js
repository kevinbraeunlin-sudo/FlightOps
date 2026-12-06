import test from "node:test";import assert from "node:assert/strict";
import {compareStandLottery,linkedDepartureStands} from "../src/standAssignment.js";
import {selectStand} from "../src/gatePlanning.js";
const a={id:1,zone:"UTC",lat:48,lng:10},b={id:2,zone:"UTC",lat:49,lng:11},t=Date.UTC(2026,11,6,9),fleet=[{id:1,modelId:"a350-900",acquiredAt:t,location:a}];
const stands=Array.from({length:4},(_,i)=>({id:"node/"+(i+1),label:"G"+(i+1),remote:false,maxWingspanM:null}));
const base={fleet,homebase:a,routes:[{id:1,origin:b,destination:a,arrivalStandIds:stands.map(s=>s.id)}]};
test("equivalent gates are varied across flights, deterministic and independent of list order",()=>{
 const picked=new Set();
 for(let i=0;i<60;i++){
  const choose=(list,occ=[],res=[])=>selectStand(base,1,1,t,list,occ,res,[],"1:"+i,t,1);
  const x=choose(stands);picked.add(x.id);assert.equal(choose([...stands].reverse()).id,x.id);
  assert.notEqual(choose(stands,[],[{airportId:1,aircraftId:2,routeId:99,scheduled:t,stand:x}]).id,x.id);
 }
 assert.equal(picked.size,4);
 assert.deepEqual([...stands].sort((a,b)=>compareStandLottery(a,b,"a")),[...stands].reverse().sort((a,b)=>compareStandLottery(a,b,"a")));
});
test("linked next departure preferred at arrival without overriding explicit arrival or occupation",()=>{
 const out={id:1,origin:b,destination:a},ret={id:2,returnOfId:1,origin:a,destination:b,enabled:true,modelIds:["a350-900"],departure:"12:00",timeBasis:"utc",days:[6],blockMinutes:60,departureStandIds:[stands[2].id]};
 const profile={fleet,homebase:a,routes:[out,ret]};
 assert.deepEqual(linkedDepartureStands(profile,1,1,"a350-900",t),[stands[2].id]);
 const choose=p=>selectStand(p,1,1,t,stands,[],[],[],"1:123",t,1);
 assert.equal(choose(profile).id,stands[2].id);
 assert.equal(choose({...profile,routes:[{...out,arrivalStandIds:[stands[0].id]},ret]}).id,stands[0].id);
 assert.deepEqual(linkedDepartureStands({...profile,routes:[out,{...ret,enabled:false}]},1,1,"a350-900",t),[]);
});
