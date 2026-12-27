// Synthetic isolated copy benchmark, not an operational flight test.
import assert from "node:assert/strict";
import {cpus} from "node:os";
import {createOwnedLifecycleCopy} from "../src/ownedLifecycleCopy.js";
const n=Number(process.argv[2]??500),repeats=Number(process.argv[3]??100);
if(!Number.isSafeInteger(n)||n<10||n>5000||!Number.isSafeInteger(repeats)||repeats<1||repeats>10000)throw Error("Invalid benchmark size");
const clone=x=>JSON.parse(JSON.stringify(x)),records={};
for(let i=0;i<n;i++)records["old:"+i]={status:"complete",actual:{IN:0},groundPreview:{stage:"On-block",history:Array.from({length:20},(_,j)=>({j,pose:{lat:19,lng:-99}}))}};
for(let i=0;i<n;i++)records["future:"+i]={status:"planned",scheduled:1000+i,actual:{},demand:{classes:Array.from({length:30},(_,j)=>({j,requests:j+100}))}};
records.active={status:"active",actual:{OUT:0},groundPreview:{stage:"Taxi-out",points:Array.from({length:500},(_,j)=>({lat:19+j/1e6,lng:-99}))}};
const state={cursor:0,records,tails:[{flightKey:"active",nextIndex:0,duties:[],tasks:[]}],queue:[]};
const expected=clone(state),history=new Map(Object.entries(records).filter(([,r])=>r.status==="complete"));
// Previous private copy behavior for this specific fixture: share history only.
function previous(s){const entries=Object.entries(s.records),shared=new Map(),mutable=[];for(const [k,r] of entries){if(history.get(k)===r)shared.set(k,r);else mutable.push([k,r]);}const next=clone({...s,records:Object.fromEntries(mutable)});next.records=Object.fromEntries(entries.map(([k])=>[k,shared.has(k)?shared.get(k):next.records[k]]));return next;}
const nextCopy=createOwnedLifecycleCopy(state);
function run(fn,count){let s=state;const at=performance.now();for(let i=0;i<count;i++)s=fn(s);const ms=performance.now()-at;assert.deepEqual(s,expected);return ms;}
run(previous,5);run(nextCopy,5);const previousMs=run(previous,repeats),newMs=run(nextCopy,repeats);
console.log(JSON.stringify({kind:"synthetic-lifecycle-copy-only",node:process.version,cpu:cpus()[0]?.model,history:n,future:n,active:1,repeats,previousMs,newMs},null,2));
