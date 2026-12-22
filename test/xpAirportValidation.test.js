import test from 'node:test';
import assert from 'node:assert/strict';
import {createXpAirportValidator,summarizeXpAirportAudit} from '../src/xpAirportValidation.js';
const airport={id:43,icao:'MMMY',lat:25.778,lng:-100.107},source={icao:'MMMY',gitBlobSha:'a'.repeat(40),format:1200,eligibleForProduction:false};
const report=(icao='MMMY')=>({airport:icao,operational:false,productionReady:false,coverage:{stands:2,gates:1,models:1,cases:2},rows:[{standId:'xp-stand/0',status:'passed'},{standId:'xp-stand/1',status:'not-exercised'}],gates:[{standId:'xp-stand/0'}],remoteAccess:[{standId:'xp-stand/1',arrival:{status:'sampled'},departure:{status:'blocked'}}]});
test('audit summaries distinguish a tested gate from airport admission',()=>{
 const s=summarizeXpAirportAudit(report(),'MMMY');assert.equal(s.gatesWithPass,1);assert.equal(s.remoteArrivalSampled,1);assert.equal(s.remoteDepartureSampled,0);assert.equal(s.productionReady,false);
 for(const r of [{...report(),productionReady:true},{...report(),rows:[]},{...report(),airport:'MMMX'}])assert.throws(()=>summarizeXpAirportAudit(r,'MMMY'),/Incomplete/);
});
test('concurrent requests deduplicate; persistent cache reused only for exact source and airport reference',async()=>{
 let runs=0,saved=null;const deps={run:async()=>{runs++;return report();},read:async()=>saved,write:async r=>{saved=r;return true;}};
 const validate=createXpAirportValidator(deps),[a,b]=await Promise.all([validate(airport,source),validate(airport,source)]);assert.deepEqual(a,b);assert.equal(runs,1);assert.equal(a.persistent,true);assert.equal(a.productionReady,false);
 await createXpAirportValidator(deps)(airport,source);assert.equal(runs,1);
 await validate(airport,{...source,gitBlobSha:'b'.repeat(40)});assert.equal(runs,2);
 await validate({...airport,lat:25.779},{...source,gitBlobSha:'b'.repeat(40)});assert.equal(runs,3);
});
test('failed validation can be retried; unpublished or wrong source cannot be validated',async()=>{
 let attempts=0;const validate=createXpAirportValidator({run:async()=>{if(++attempts===1)throw Error('worker interrupted');return report();}});
 await assert.rejects(validate(airport,source),/worker interrupted/);assert.equal((await validate(airport,source)).persistent,false);assert.equal(attempts,2);
 assert.throws(()=>validate({...airport,icao:'MMMX'},source),/identity/);assert.throws(()=>validate(airport,{...source,eligibleForProduction:true}),/identity/);
});
test('different airport requests run sequentially, avoiding multiple expensive mobile workers',async()=>{
 let running=0,max=0;const validate=createXpAirportValidator({run:async a=>{running++;max=Math.max(max,running);await Promise.resolve();running--;return report(a.icao);}});
 const other={...airport,id:42,icao:'MMMX'};
 await Promise.all([validate(airport,source),validate(other,{...source,icao:'MMMX'})]);assert.equal(max,1);
});

test('taxiway corrections invalidate staged audit cache and are passed to worker',async()=>{
 let runs=0,saved=null;const validate=createXpAirportValidator({run:async(a,s)=>{runs++;if(runs===2)assert.equal(s.taxiwayCorrections[0].code,'E');return report();},read:async()=>saved,write:async r=>{saved=r;return true;}});
 const correction={id:'xp-edge/1',from:1,to:2,name:'A',originalCode:'C',code:'E'};
 await validate(airport,source);const changed={...source,taxiwayCorrections:[correction]};
 const result=await validate(airport,changed);assert.equal(runs,2);assert.notEqual(result.correctionKey,'[]');
 await validate(airport,changed);assert.equal(runs,2);
 await validate(airport,source);assert.equal(runs,3);
});
