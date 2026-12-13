import test from "node:test";
import assert from "node:assert/strict";
import {createGhostStress,stepGhostStress,ghostStressMarkers,ghostStressReport} from "../src/mainMapGhostStress.js";
import {offset} from "../src/runwayPlanning.js";
import {liveStoppingShapes,liveShapesConflict,runwayBarriers} from "../src/liveAircraftGround.js";
const o={id:1,icao:"TEST",lat:48.35,lng:11.78},p=(a,h,m)=>offset(a,h,m/1852),coord=a=>({lat:a.lat,lon:a.lng});
function fixture(n){
 const nodes={},edges=[];
 for(let i=0;i<n;i++){const a=p(o,0,i*240),b=p(a,90,220);nodes[2*i+1]=coord(a);nodes[2*i+2]=coord(b);edges.push({from:2*i+1,to:2*i+2,kind:"taxiway",oneway:"yes"});}
 const r=p(o,180,1200),q=p(r,90,2000);
 return {graph:{nodes,edges},features:[{kind:"runway",ref:"09/27",geometry:[coord(r),coord(q)]}]};
}
for(const count of [10,50,100])test("shared main-map ground stress: "+count+" mixed aircraft",()=>{
 const data=fixture(count),s=createGhostStress(data,o,count,0),snapshot=JSON.stringify(data);
 for(let i=0;i<16;i++)stepGhostStress(s,[],100);
 assert.equal(s.vehicles.length,count);assert.equal(s.steps,16);assert.equal(JSON.stringify(data),snapshot);
 const shapes=s.vehicles.map(v=>liveStoppingShapes(v,o)),runways=runwayBarriers(data,o).map(b=>b.shape);
 for(let i=0;i<shapes.length;i++){
  assert.ok(!liveShapesConflict(shapes[i],runways));
  for(let j=i+1;j<shapes.length;j++)assert.ok(!liveShapesConflict(shapes[i],shapes[j]));
 }
 assert.ok(ghostStressMarkers(s).every(m=>m.id<0&&m.ghost&&m.airborne===false&&Number.isFinite(m.heading)));
 assert.ok(s.vehicles.some(v=>v.v>0));
 assert.ok(ghostStressReport(s).maxMs>=0);
});
test("ghost test retires conflicting ghosts without touching real marker or state",()=>{
 const s=createGhostStress(fixture(2),o,1,0);stepGhostStress(s,[],2);const v=s.vehicles[0],real={id:1,modelId:v.modelId,...v.pose,airborne:false};
 const before=JSON.stringify(real);stepGhostStress(s,[real],0);
 assert.equal(s.yielded,1);assert.equal(s.vehicles.length,0);assert.equal(JSON.stringify(real),before);
 assert.throws(()=>createGhostStress(fixture(1),o,101,0),/1–100/);
});
