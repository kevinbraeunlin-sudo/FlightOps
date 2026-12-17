import test from 'node:test';
import assert from 'node:assert/strict';
import {auditXpStandPushbacks} from '../src/xplaneStandPushbackAudit.js';
const stands=[{name:'G1',kind:'gate'},{name:'G2',kind:'gate'},{name:'G3',kind:'gate'},{name:'G4',kind:'gate'},{name:'Remote',kind:'tie_down'}],models=[{id:'C'},{id:'E'}];
const input={stands,models,compatibility:(m,i)=>({eligible:i!==3&&(m.id==='C'||i===0),reason:'size'}),prepare:m=>m.id==='C'?[{standId:'xp-stand/0',id:1},{standId:'xp-stand/0',id:2},{standId:'xp-stand/1',id:3}]:[{standId:'xp-stand/0',id:4}],validate:(m,i,c)=>({status:c.id===1?'blocked':'passed',reason:'bad join'})};
test('all stands and models reported; missing candidates and uncovered gates cannot pass',()=>{
 const r=auditXpStandPushbacks(input);assert.equal(r.rows.length,10);assert.deepEqual(r.gates.map(g=>g.status),['passed','passed','blocked','not-exercised']);assert.equal(r.rows.find(x=>x.standId==='xp-stand/4'&&x.modelId==='C').status,'not-exercised');assert.equal(r.productionReady,false);
});
test('all candidates tested even after success, and incompatible models not exercised',()=>{
 const seen=[];auditXpStandPushbacks({...input,validate:(m,i,c)=>{seen.push(c.id);return {status:'passed'};}});assert.deepEqual(seen,[1,2,4,3]);
});
test('adapter failures cannot silently disappear or become success',()=>{
 const r=auditXpStandPushbacks({...input,prepare:m=>{if(m.id==='E')throw Error('unsupported');return input.prepare(m);},validate:()=>({})});assert.equal(r.gates[0].status,'blocked');assert.equal(r.rows.find(x=>x.modelId==='E'&&x.standId==='xp-stand/0').reason,'unsupported');assert.equal(r.rows.find(x=>x.modelId==='C'&&x.standId==='xp-stand/0').attempts[0].status,'blocked');
});

test('unknown dimensions, stand capacity and identity are blockers rather than exclusions',()=>{for(const reason of ['missing-dimensions','unknown-stand-size','source-identity-mismatch']){const r=auditXpStandPushbacks({...input,compatibility:()=>({eligible:false,reason})});assert.ok(r.rows.every(x=>x.status==='blocked'));assert.ok(r.gates.every(x=>x.status==='blocked'));}});
