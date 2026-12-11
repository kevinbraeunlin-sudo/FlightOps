import test from "node:test";
import assert from "node:assert/strict";
import {assignTug,releaseTug,findAvailableTug,tugPoolAt,validateTugPool} from "../src/tugDispatcher.js";
const at=Date.UTC(2026,11,11),state=()=>({cursor:at,tails:[{id:1,modelId:"a320neo"},{id:2,modelId:"a321neo"},{id:3,modelId:"crj-900"}],groundTows:{}});
const assign=(s,a,airport=1)=>{const t=s.tails.find(x=>x.id===a),v=assignTug(s,airport,a,t.modelId,s.cursor);s.groundTows[a]={aircraftId:a,airportId:airport,tugId:v.id,requestedAt:s.cursor};return v;};
test("airport game pool: exclusive class reservation, deterministic IDs, separate airports and release",()=>{
 const s=state();assert.equal(tugPoolAt(s,1).length,4);assert.equal(s.groundTugs,undefined);
 const a=assign(s,1);assert.equal(a.id,"GSE:1:tld_tpx_100_e");
 assert.equal(findAvailableTug(s,1,"a321neo"),null);
 assert.throws(()=>assign(s,2),/No available tug/);
 assert.equal(assign(s,3).vehicleId,"schopf_f59");
 assert.equal(assign(s,2,2).id,"GSE:2:tld_tpx_100_e");
 assert.equal(validateTugPool(s),s);
 const r=JSON.parse(JSON.stringify(s));validateTugPool(r);
 releaseTug(r,r.groundTows[1],at);delete r.groundTows[1];
 assert.equal(findAvailableTug(r,1,"a320neo").id,a.id);
 assert.equal(r.groundTugs[a.id].lastCompletedAt,at);validateTugPool(r);
 assert.equal(s.groundTugs[a.id].assignedAircraftId,1);
});
test("reject invalid saved assignments, keep pre-pool active jobs readable without duplicate allocation",()=>{
 const s=state();s.groundTows[1]={aircraftId:1,airportId:1,requestedAt:at};
 assert.equal(validateTugPool(s),s);assert.equal(findAvailableTug(s,1,"crj-900"),null);
 releaseTug(s,s.groundTows[1],at);delete s.groundTows[1];const a=assign(s,1);
 for(const edit of [x=>delete x.groundTugs[a.id],x=>x.groundTugs[a.id].assignedAircraftId=2,x=>x.groundTugPoolVersion=999,x=>x.groundTows[1].tugId="fake",x=>delete x.groundTugs]){
  const r=JSON.parse(JSON.stringify(s));edit(r);assert.throws(()=>validateTugPool(r));
 }
});
