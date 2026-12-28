import test from "node:test";
import assert from "node:assert/strict";
import {chooseReplaySlices,runBoundedReplay,REPLAY_SLICE_MS as H,MAX_REPLAY_SLICES} from "../src/adaptiveCheckpoint.js";
const state=(cursor=0,revision=10)=>({revision,poeOperations:{lifecycle:{cursor}},anchorGame:8*H,anchorReal:123,ledger:[]});
function advance(s,target){const cursor=Math.floor(Math.min(target,s.poeOperations.lifecycle.cursor+H)/1000)*1000;return {...s,revision:s.revision+1,poeOperations:{lifecycle:{cursor}},ledger:[...s.ledger,cursor]};}
test("adaptive policy grows gradually from committed measurements, shrinks for expensive jobs and never exceeds four hours",()=>{
 const choose=(previous,lagMs=10*H,mode="worker",revision=11)=>chooseReplaySlices({previous,lagMs,mode,revision});
 assert.equal(choose(null),1);
 assert.equal(choose({revision:11,slices:1,computeMs:100}),2);
 assert.equal(choose({revision:11,slices:2,computeMs:200}),3);
 assert.equal(choose({revision:11,slices:3,computeMs:300}),4);
 assert.equal(choose({revision:11,slices:4,computeMs:400}),4);
 assert.equal(choose({revision:11,slices:4,computeMs:10000}),1);
 assert.equal(choose({revision:11,slices:4,computeMs:400},2.5*H),2);
 assert.equal(choose({revision:11,slices:4,computeMs:400},H),1);
 assert.equal(choose({revision:11,slices:4,computeMs:400},10*H,"local"),1);
 assert.equal(choose({revision:10,slices:4,computeMs:400}),1);
 assert.equal(choose({revision:11,slices:5,computeMs:1}),1);
});
test("four reference slices preserve all state except a single published revision",()=>{
 const s=state(),target=8*H;
 let count=0;const actual=runBoundedReplay(s,target,MAX_REPLAY_SLICES,x=>advance(x,target),{now:()=>0,onSlice:()=>count++});
 let expected=s;for(let i=0;i<4;i++)expected=advance(expected,target);
 assert.deepEqual(actual,{...expected,revision:s.revision+1});assert.equal(count,4);
 assert.deepEqual(s,state());assert.equal(actual.anchorReal,123);
});
test("budget stops after the last complete slice and never promises hard mid-slice cancellation",()=>{
 const s=state(),target=8*H;let ms=0;
 const actual=runBoundedReplay(s,target,4,x=>{ms+=1100;return advance(x,target);},{now:()=>ms});
 assert.equal(actual.poeOperations.lifecycle.cursor,2*H);assert.equal(actual.revision,11);
 assert.equal(runBoundedReplay(s,target,4,x=>{ms+=3000;return advance(x,target);},{now:()=>ms}).poeOperations.lifecycle.cursor,H);
});
test("partial final slice reaches the aligned target without overshooting",()=>{
 const target=H+12500,s=state(),actual=runBoundedReplay(s,target,4,x=>advance(x,target),{now:()=>0});
 assert.deepEqual(actual.ledger,[H,H+12000]);assert.equal(actual.poeOperations.lifecycle.cursor,H+12000);
});
test("failure or incorrect progress never returns an intermediate save",()=>{
 const s=state();let count=0;
 assert.throws(()=>runBoundedReplay(s,8*H,4,x=>{if(++count===2)throw Error("failed");return advance(x,8*H);},{now:()=>0}),/failed/);
 assert.deepEqual(s,state());
 assert.throws(()=>runBoundedReplay(s,8*H,4,x=>x,{now:()=>0}),/invalid progress/);
 assert.throws(()=>runBoundedReplay(s,8*H,5,x=>advance(x,8*H)),/Invalid adaptive/);
 assert.throws(()=>runBoundedReplay(s,0,1,x=>x),/Invalid adaptive/);
});
