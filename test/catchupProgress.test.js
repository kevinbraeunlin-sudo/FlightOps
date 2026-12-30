import test from "node:test";
import assert from "node:assert/strict";
import {beginCatchup,committedCatchup,catchupProgress,formatCatchupDuration} from "../src/catchupProgress.js";
const min=60000,base=Date.UTC(2026,11,30),point=(revision,minutes,targetMinutes,wall)=>({revision,cursor:base+minutes*min,target:base+targetMinutes*min,wall});
const start=point(10,0,6000,0),one=point(11,60,6000,1500),two=point(12,180,6000,3500);
const track=()=>committedCatchup(committedCatchup(beginCatchup(null,start),one),two);
const status=(tracker,p,extra={})=>catchupProgress({tracker,...p,...extra});
test("no catch-up banner in live mode or after rewind",()=>{
 assert.equal(status(null,point(1,0,.5,100)),null);
 assert.equal(status(null,point(1,1,0,100)),null);
 assert.equal(status(null,{...start,cursor:null}),null);
});
test("only committed revisions advance progress; no speed from one checkpoint",()=>{
 const a=beginCatchup(null,start),b=committedCatchup(a,one);
 assert.equal(status(a,start).percent,0);
 assert.equal(status(a,{...start,target:start.target+min,wall:100}).percent,0);
 assert.equal(status(b,one).percent,1);
 assert.equal(status(b,one).etaMs,null);
 assert.equal(status(b,one).speed,null);
 assert.equal(beginCatchup(b,{...one,wall:2000}),b);
 assert.equal(committedCatchup(b,{...one,wall:2000}),null);
});
test("ETA includes actual elapsed saving/wait and advancing game target",()=>{
 const a=beginCatchup(null,start),p1=point(11,60,6001,2000),p2=point(12,120,6002,6000);
 const b=committedCatchup(committedCatchup(a,p1),p2),view=status(b,p2);
 assert.equal(view.remainingMs,5882*min);
 assert.equal(view.percent,1);
 assert.equal(view.speed,20);
 assert.equal(view.etaMs,5882*min*6000/(118*min));
});
test("a growing backlog reports measured speed without promising completion",()=>{
 const a=beginCatchup(null,start),p1=point(11,60,6100,1000),p2=point(12,120,6200,2000);
 const view=status(committedCatchup(committedCatchup(a,p1),p2),p2);
 assert.equal(view.speed,60);
 assert.equal(view.etaMs,null);
});
test("resets on revision mismatch, cursor regression or clock rewind",()=>{
 const a=track();
 assert.equal(status(a,{...two,revision:13}).percent,null);
 assert.equal(status(a,{...two,cursor:two.cursor-min}).speed,null);
 assert.equal(committedCatchup(a,point(14,240,6000,4000)),null);
 assert.equal(committedCatchup(a,point(13,100,6000,4000)),null);
 assert.equal(committedCatchup(a,point(13,240,5900,4000)),null);
 assert.equal(beginCatchup(a,point(20,0,6000,6000)).firstCursor,base);
});
test("failed/retried or stale samples cannot provide ETA; live threshold clears progress",()=>{
 const a=track();
 assert.equal(status(a,two,{failed:true,retryMs:4500}).phase,"retry-wait");
 assert.equal(status(a,two,{failed:true,retryMs:4500}).etaMs,null);
 assert.equal(status(a,{...two,wall:20000}).speed,null);
 assert.equal(committedCatchup(a,point(13,6000,6000,5000)),null);
 assert.equal(status(a,point(13,6000,6000,5000)),null);
});
test("rolling observations stay bounded; duration labels round upward",()=>{
 let p=start,t=beginCatchup(null,p);
 for(let i=1;i<=10;i++){p=point(10+i,60*i,6000,i*1000);t=committedCatchup(t,p);}
 assert.equal(t.samples.length,4);
 assert.equal(formatCatchupDuration(1),"1m");
 assert.equal(formatCatchupDuration(61000,{seconds:true}),"2m");
 assert.equal(formatCatchupDuration(1501*min),"1d 1h 1m");
});
