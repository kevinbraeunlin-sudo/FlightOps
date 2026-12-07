import test from "node:test";import assert from "node:assert/strict";
import {EARLY_DEPARTURE_MS,departureSlot,earlyTurnaroundEligible,departureAttemptTimes} from "../src/departurePunctuality.js";
const m=60000,s=Date.UTC(2026,11,7,11),tail=readyAt=>({readyAt,last:{arrival:readyAt-60*m}});
test("stable six-slot variation includes the entire five-minute window",()=>{
 const counts=new Set();for(let i=1;i<=200;i++){const slot=departureSlot(i,s);assert.equal(slot,departureSlot(i,s));assert.ok(slot>=s-5*m&&slot<=s);counts.add((s-slot)/m);}
 assert.equal(counts.size,6);assert.equal(EARLY_DEPARTURE_MS,5*m);
});
test("early-ready aircraft waits for its slot and unfinished turnaround cannot depart",()=>{
 for(const delta of [15,10,6,5,4,3,2,1])assert.equal(earlyTurnaroundEligible(tail(s-delta*m),s,s-m),true);
 assert.equal(earlyTurnaroundEligible(tail(s-3*m),s,s-4*m),false);
 assert.equal(earlyTurnaroundEligible(tail(s-15*m),s,s-6*m),false);
 assert.equal(earlyTurnaroundEligible({readyAt:s-3*m,last:null},s,s-3*m),false);
 assert.equal(earlyTurnaroundEligible({...tail(s-3*m),service:{mode:"arrival"}},s,s-3*m),false);
 assert.equal(earlyTurnaroundEligible(tail(s-3*m),s,s-3*m,s-2*m),false);
 const id=Array.from({length:200},(_,i)=>i+1).find(i=>departureSlot(i,s)===s-5*m);
 assert.deepEqual(departureAttemptTimes(id,s,s-6*m,s-3*m),[s-5*m,s-4*m,s-3*m]);
 assert.deepEqual(departureAttemptTimes(id,s,s-3*m,s),[s-2*m,s-m,s]);
 assert.deepEqual(departureAttemptTimes(id,s,s,s+m),[]);
});
