import test from "node:test";
import assert from "node:assert/strict";
import {plannerCanAdvance,plannerMapPick,plannerNext} from "../src/plannerNavigation.js";
const draft={name:"Schengen 08L",runwayEnd:"08L",standIds:[],collectionWayId:null,wayIds:[],modelIds:[]};
const features={standIds:["node/1","node/2"],wayIds:["way/1","way/2","way/3"]};
test("taxi wizard does not advance until movement and unique name are valid",()=>{
 assert.equal(plannerNext(3,{...draft,name:""},[],undefined,["08L"]),3);
 assert.equal(plannerNext(3,draft,[{name:draft.name}],undefined,["08L"]),3);
 assert.equal(plannerNext(3,draft,[{name:draft.name}],draft.name,["08L"]),4);
 assert.equal(plannerNext(3,draft,[],undefined,["08R"]),3);
 assert.equal(plannerNext(3,draft,[],undefined,["08L"]),4);
});
test("optional aircraft, stand and taxi selections can be skipped",()=>{
 for(const step of [4,5,6])assert.equal(plannerNext(step,draft,[],undefined,["08L"]),step+1);
 assert.equal(plannerNext(7,draft,[],undefined,["08L"]),7);
});
test("map taps toggle only the correct feature for the current step",()=>{
 let d=plannerMapPick(draft,5,"collection","node/1",features);
 assert.deepEqual(d.standIds,["node/1"]);
 assert.equal(plannerMapPick(d,5,"collection","way/1",features),d);
 d=plannerMapPick(d,5,"collection","node/2",features);
 d=plannerMapPick(d,5,"collection","node/1",features);
 assert.deepEqual(d.standIds,["node/2"]);
 assert.equal(plannerMapPick(d,4,"collection","node/1",features),d);
 assert.deepEqual(draft.standIds,[]);
});
test("collection and ordered common taxiways are independent, unique and removable",()=>{
 let d=plannerMapPick(draft,6,"collection","way/1",features);
 d=plannerMapPick(d,6,"common","way/2",features);
 d=plannerMapPick(d,6,"common","way/3",features);
 assert.deepEqual(d.wayIds,["way/2","way/3"]);
 assert.equal(plannerMapPick(d,6,"common","way/1",features),d);
 d=plannerMapPick(d,6,"collection","way/2",features);
 assert.deepEqual(d.collectionWayIds,["way/1","way/2"]);assert.deepEqual(d.wayIds,["way/3"]);
 d=plannerMapPick(d,6,"collection","way/2",features);assert.equal(d.collectionWayId,"way/1");assert.deepEqual(d.collectionWayIds,["way/1"]);
 d=plannerMapPick(d,6,"common","way/3",features);assert.deepEqual(d.wayIds,[]);
});
test("selection limits prevent invalid stored preferences",()=>{
 const d={...draft,wayIds:Array.from({length:12},(_,i)=>"way/"+(i+10))};
 assert.equal(plannerMapPick(d,6,"collection","way/1",features),d);
 assert.equal(plannerMapPick(d,6,"common","way/1",features),d);
 assert.equal(plannerCanAdvance(6,{...d,collectionWayId:"way/1"}),false);
 const s={...draft,standIds:Array.from({length:2000},(_,i)=>"node/"+(i+10))};
 assert.equal(plannerMapPick(s,5,"collection","node/1",features),s);
});

test("collector selection is independent, bounded and preserves legacy selection",()=>{
 let d={...draft,collectionWayId:"way/1"};
 d=plannerMapPick(d,6,"collection","way/2",features);
 assert.deepEqual(d.collectionWayIds,["way/1","way/2"]);
 d=plannerMapPick(d,6,"collection","way/1",features);
 assert.deepEqual(d.collectionWayIds,["way/2"]);
 const full={...draft,collectionWayIds:Array.from({length:8},(_,i)=>"way/"+(i+10))};
 assert.equal(plannerMapPick(full,6,"collection","way/1",features),full);
});
