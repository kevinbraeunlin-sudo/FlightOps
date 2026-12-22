import test from 'node:test';
import assert from 'node:assert/strict';
import {manualTaxiHandoffs} from '../src/xpManualNativeHandoff.js';
const feature={id:'xp-edge/0',kind:'taxiway',area:false,xpMaxCode:'E',xpZones:[],nodeIds:[1,2],xpSourceNodes:[67,68]};
const edge={from:1,to:2,kind:'taxiway',wayId:feature.id,oneway:'yes'};
const pack={source:'x-plane-apt.dat',code:'MMMY',eligibleForProduction:false,features:[feature],graph:{nodes:{1:{lon:0,lat:0},2:{lon:100,lat:0}},edges:[edge]}};
const surface={xy:([x,y])=>({x,y}),paved:()=>true,runway:()=>false};
const release={coordinates:[30,.2],heading:90};
test('manual release uses exact pose and permitted mapped forward source node without snapping',()=>{
 const choices=manualTaxiHandoffs(pack,surface,release,'777-300er');
 assert.equal(choices.length,1);const c=choices[0];
 assert.equal(c.sourceNode,68);assert.equal(c.to,2);assert.deepEqual(c.samples[0].coordinates,release.coordinates);assert.deepEqual(c.samples[1].coordinates,[100,0]);
 assert.equal(manualTaxiHandoffs(pack,surface,{...release,heading:270},'777-300er').length,0);
 assert.equal(manualTaxiHandoffs(pack,surface,{...release,coordinates:[30,2]},'777-300er').length,0);
 assert.equal(manualTaxiHandoffs(pack,surface,release,'747-8').length,0);
});
test('runway zones, runway nodes, unknown capacity and reverse-only direction remain blocked',()=>{
 for(const patch of [{xpZones:[{runways:['11']}]},{xpMaxCode:null}]){
  assert.deepEqual(manualTaxiHandoffs({...pack,features:[{...feature,...patch}]},surface,release,'777-300er'),[]);
 }
 assert.deepEqual(manualTaxiHandoffs({...pack,features:[feature,{kind:'runway',nodeIds:[2,3]}]},surface,release,'777-300er'),[]);
 assert.deepEqual(manualTaxiHandoffs({...pack,graph:{...pack.graph,edges:[{...edge,oneway:'-1'}]}},surface,release,'777-300er'),[]);
 assert.deepEqual(manualTaxiHandoffs(pack,{...surface,runway:()=>true},release,'777-300er'),[]);
});
