import test from 'node:test';
import assert from 'node:assert/strict';
import {heavyReleasePoses} from '../src/xpHeavyReleaseSearch.js';
const feature={id:'xp-edge/0',kind:'taxiway',ref:'B',area:false,xpMaxCode:'F',xpZones:[],nodeIds:[1,2],xpSourceNodes:[67,68]};
const edge={from:1,to:2,kind:'taxiway',wayId:feature.id,oneway:'yes'};
const pack={source:'x-plane-apt.dat',code:'MMMY',eligibleForProduction:false,features:[feature],graph:{nodes:{1:{lon:-100,lat:-90},2:{lon:100,lat:-90}},edges:[edge]}};
const surface={xy:([x,y])=>({x,y}),paved:()=>true,runway:()=>false};
const stand={point:[0,0],heading:0};
test('heavy release poses only use existing allowed forward edges, no E or runway waiver',()=>{
 const poses=heavyReleasePoses(pack,surface,stand,'747-8');
 assert.ok(poses.length);assert.ok(poses.every(p=>p.code==='F'&&p.sourceNode===68&&p.pose.heading===90&&p.pose.y===90));
 for(const patch of [{xpMaxCode:'E'},{xpMaxCode:null},{xpZones:[{runways:['11']}]}])assert.deepEqual(heavyReleasePoses({...pack,features:[{...feature,...patch}]},surface,stand,'747-8'),[]);
 assert.deepEqual(heavyReleasePoses({...pack,features:[feature,{kind:'runway',nodeIds:[2,3]}]},surface,stand,'747-8'),[]);
 assert.deepEqual(heavyReleasePoses(pack,{...surface,paved:()=>false},stand,'747-8'),[]);
});
