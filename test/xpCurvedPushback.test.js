import test from "node:test";
import assert from "node:assert/strict";
import {buildXpStandAccessCandidates} from "../src/xplaneStandAccessTrial.js";
const surface={xy:([x,y])=>({x,y}),ll:({x,y})=>[x,y],paved:()=>true,runway:()=>false};
const source={nodes:[{id:1,coordinates:[-150,100]},{id:2,coordinates:[150,100]}],edges:[{from:1,to:2,kind:"taxiway",maxCode:"E",oneway:false,zones:[]}],stands:[{name:"Gate",coordinates:[0,0],headingTrue:180,maxCode:"E"}]};
test("Independent curved pushback preserves parked heading and forward taxi alignment",()=>{
 const before=JSON.stringify(source),[c]=buildXpStandAccessCandidates(source,surface,"E","pushback",[0],{extended:true});
 assert.ok(c);assert.equal(c.samples[0].heading,180);assert.deepEqual(c.samples[0].coordinates,[0,0]);assert.deepEqual(c.samples.at(-1).coordinates,c.taxiSamples[0].coordinates);
 assert.ok(Math.abs((c.samples.at(-1).heading-c.taxiSamples[0].heading+540)%360-180)<1e-6);assert.deepEqual(c.taxiSamples.at(-1).coordinates,source.nodes.find(n=>n.id===c.networkSourceNode).coordinates);assert.ok(c.minimumRadiusM>=30);assert.equal(JSON.stringify(source),before);
 for(const patch of [{maxCode:"D"},{oneway:true},{zones:[{runways:["29"]}]}])assert.deepEqual(buildXpStandAccessCandidates({...source,edges:[{...source.edges[0],...patch}]},surface,"E","pushback",[0],{extended:true}),[]);
});

test("Curved pushback retains both possible taxi directions instead of a single local optimum",()=>{
 const candidates=buildXpStandAccessCandidates(source,surface,"E","pushback",[0],{extended:true,alternatives:true});
 assert.ok(candidates.length>=2);assert.deepEqual([...new Set(candidates.map(c=>c.networkSourceNode))].sort(),[1,2]);
 for(const c of candidates){assert.equal(c.samples[0].heading,180);assert.deepEqual(c.samples.at(-1).coordinates,c.taxiSamples[0].coordinates);assert.ok(Math.abs((c.samples.at(-1).heading-c.taxiSamples[0].heading+540)%360-180)<1e-6);}
});

test("Forward arrival alternatives retain independent mapped approach directions",()=>{
 const before=JSON.stringify(source),candidates=buildXpStandAccessCandidates(source,surface,"E","arrival",[0],{extended:true,alternatives:true});
 assert.ok(candidates.length>=2);
 assert.deepEqual([...new Set(candidates.map(c=>c.networkSourceNode))].sort(),[1,2]);
 for(const c of candidates){assert.equal(c.direction,"arrival");assert.deepEqual(c.samples[0].coordinates,source.nodes.find(n=>n.id===c.networkSourceNode).coordinates);assert.deepEqual(c.samples.at(-1).coordinates,[0,0]);assert.equal(c.samples.at(-1).heading,180);assert.ok(c.minimumRadiusM>=30);assert.equal(c.operational,false);}
 assert.equal(JSON.stringify(source),before);
 for(const patch of [{maxCode:"D"},{zones:[{runways:["29"]}]}])assert.deepEqual(buildXpStandAccessCandidates({...source,edges:[{...source.edges[0],...patch}]},surface,"E","arrival",[0],{extended:true,alternatives:true}),[]);
 const directed=buildXpStandAccessCandidates({...source,edges:[{...source.edges[0],oneway:true}]},surface,"E","arrival",[0],{extended:true,alternatives:true});assert.ok(directed.length);assert.ok(directed.every(c=>c.networkSourceNode===1));
});
