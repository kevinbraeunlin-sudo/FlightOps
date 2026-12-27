import test from "node:test";
import assert from "node:assert/strict";
import {createOwnedLifecycleCopy} from "../src/ownedLifecycleCopy.js";
const clone=x=>JSON.parse(JSON.stringify(x)),key=i=>i+":"+i*1000;
const row=i=>({routeId:i,scheduled:i*1000,aircraftId:1,status:"planned",actual:{},demand:{classes:{economy:42}}});
function fixture(){
 const records=Object.fromEntries(Array.from({length:10},(_,i)=>[key(i+1),row(i+1)]));
 records[key(1)]={...records[key(1)],status:"complete",actual:{IN:0},arrivalStand:{status:"Released"},groundPreview:{stage:"On-block",history:[1,2,3]}};
 records[key(2)]={...records[key(2)],status:"complete",actual:{IN:0},arrivalStand:{status:"Occupied"}};
 records[key(3)]={...records[key(3)],status:"complete",actual:{IN:0},arrivalService:{status:"active"}};
 records[key(4)].status="assigned";
 return {version:1,cursor:0,records,tails:[{id:1,flightKey:key(4),arrivalServiceKey:key(3),nextIndex:0,duties:[4,5,6,7,8,9,10].map(row),tasks:[]}],queue:[],parkedStands:{1:{id:"G1"}}};
}
test("private copy shares detached history and distant future rows with exact JSON parity and order",()=>{
 const original=fixture(),owned=clone(original),copy=createOwnedLifecycleCopy(owned),next=copy(owned);
 assert.deepEqual(next,clone(owned));assert.deepEqual(Object.keys(next.records),Object.keys(owned.records));
 for(const i of [1,7,8,9,10])assert.equal(next.records[key(i)],owned.records[key(i)]);
 for(const i of [2,3,4,5,6])assert.notEqual(next.records[key(i)],owned.records[key(i)]);
 next.records[key(4)].demand.classes.economy=0;next.parkedStands[1].id="G2";
 assert.equal(owned.records[key(4)].demand.classes.economy,42);
 assert.equal(owned.parkedStands[1].id,"G1");
 assert.deepEqual(original,fixture());
});
test("future row is detached before it can become the next active duty",()=>{
 const owned=fixture(),copy=createOwnedLifecycleCopy(owned),first=copy(owned);
 assert.equal(first.records[key(7)],owned.records[key(7)]);
 first.tails[0].nextIndex=1;first.tails[0].flightKey=key(5);
 const next=copy(first);assert.notEqual(next.records[key(7)],first.records[key(7)]);
 next.records[key(7)].status="assigned";next.records[key(7)].actual.OUT=7000;
 assert.equal(first.records[key(7)].status,"planned");assert.deepEqual(owned.records[key(7)].actual,{});
});
test("queue, previous arrival, cleanup and current records always receive independent copies",()=>{
 const owned=fixture();owned.tails[0].nextIndex=2;owned.tails[0].flightKey=key(6);owned.records[key(6)].turnaround={previousFlightKey:key(1)};
 owned.queue.push({key:key(10),at:1});const next=createOwnedLifecycleCopy(owned)(owned);
 for(const i of [1,2,3,5,6,7,8,10])assert.notEqual(next.records[key(i)],owned.records[key(i)]);
 assert.equal(next.records[key(9)],owned.records[key(9)]);
});
test("changed identity, due time, unexpected lifecycle fields and removed keys are not reused",()=>{
 const owned=fixture();owned.records[key(8)].flightPlan={status:"ready"};
 const copy=createOwnedLifecycleCopy(owned),first=copy(owned);
 assert.notEqual(first.records[key(8)],owned.records[key(8)]);
 first.records[key(9)]={...first.records[key(9)],demand:{classes:{economy:7}}};
 first.cursor=7000;delete first.records[key(10)];
 const next=copy(first);assert.notEqual(next.records[key(7)],first.records[key(7)]);assert.notEqual(next.records[key(9)],first.records[key(9)]);
 assert.equal(Object.hasOwn(next.records,key(10)),false);assert.deepEqual(next,clone(first));
});
test("no shareable rows retains full JSON copy, including omitted values",()=>{
 const owned={version:1,cursor:0,tails:[],queue:[],records:{active:{status:"active",actual:{},value:undefined}},extra:{x:undefined,y:Infinity}};
 const next=createOwnedLifecycleCopy(owned)(owned);
 assert.deepEqual(next,clone(owned));assert.notEqual(next.records.active,owned.records.active);
});
