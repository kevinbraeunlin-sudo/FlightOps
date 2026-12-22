import test from 'node:test';
import assert from 'node:assert/strict';
import {manualPushbackProfile,planReversePoseLeg,planManualPushback,reversePose} from '../src/manualPushback.js';
import {buildXpManualPushbackDraft,saveManualPushbackDraft,readManualPushbackDrafts,removeManualPushbackDraft} from '../src/xpManualPushback.js';
const a={x:0,y:0,heading:0};
test('straight reverse and two pose turn preserve tangent, continuity, position and heading',()=>{
 const middle=reversePose(a,30),end={x:-80,y:110,heading:90},plan=planManualPushback(a,[middle,end],'747-8');
 assert.equal(plan.legs.length,2);assert.equal(plan.legs[0].minimumRadiusM,null);
 assert.deepEqual(plan.samples[0],{...a,s:0});
 assert.deepEqual(plan.samples.at(-1),{...end,s:plan.lengthM});
 assert.equal(plan.samples.filter(s=>s.x===middle.x&&s.y===middle.y).length,1);
 assert.ok(plan.minimumRadiusM>=plan.profile.minRadiusM);
 assert.ok(plan.samples.every((p,i)=>i===0||p.s>plan.samples[i-1].s));
 assert.equal(plan.operational,false);
});
test('widebody cannot rotate in place or take narrow reverse turn; type-specific limits differ',()=>{
 const heavy=manualPushbackProfile('747-8'),small=manualPushbackProfile('a320-200');
 assert.ok(heavy.minRadiusM>small.minRadiusM);
 assert.throws(()=>planReversePoseLeg(a,{...a,heading:90},heavy.minRadiusM),/rotation in place/);
 assert.throws(()=>planReversePoseLeg(a,{x:0,y:-30,heading:0},heavy.minRadiusM),/forward move/);
 assert.throws(()=>planReversePoseLeg(a,{x:-10,y:10,heading:90},heavy.minRadiusM),/turning radius/);
 assert.doesNotThrow(()=>planReversePoseLeg(a,{x:-80,y:80,heading:90},heavy.minRadiusM));
});
test('manual draft storage is source scoped and does not change parked pose',()=>{
 const p={icao:'MMMX',sourceSha:'a'.repeat(40),correctionKey:'[]',operational:false,stands:[{id:'xp-stand/25',point:[0,0],heading:0}]};
 const poses=[reversePose(a,30),{x:-80,y:110,heading:90}],map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const draft=buildXpManualPushbackDraft(p,'xp-stand/25','747-8',poses);
 assert.equal(draft.status,'draft');assert.deepEqual(draft.poses[0],a);
 assert.equal(saveManualPushbackDraft(p,draft.standId,draft.modelId,poses,storage).length,1);
 assert.equal(readManualPushbackDrafts(p,storage).length,1);
 assert.deepEqual(readManualPushbackDrafts({...p,sourceSha:'b'.repeat(40)},storage),[]);
 assert.deepEqual(removeManualPushbackDraft(p,draft.standId,draft.modelId,storage),[]);
});
