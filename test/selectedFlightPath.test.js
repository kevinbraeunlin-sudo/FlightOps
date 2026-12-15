import test from "node:test";
import assert from "node:assert/strict";
import {recordedFlightPath,selectedFlightPath} from "../src/selectedFlightPath.js";
import {planAtLevel,cruisePredictions,performancePosition,PERFORMANCE_VERSION} from "../src/flightPerformance.js";
import {offset,distance} from "../src/runwayPlanning.js";
test("selected legacy flight overlay contains recorded takeoff through landing and actual curve nodes",()=>{
 const a={lat:48.35,lng:11.78,elevationFt:1487},b={lat:48.69,lng:9.22,elevationFt:1276};
 const rp={departure:{ident:"08R",heading:80,threshold:a,opposite:offset(a,80,2)},arrival:{ident:"25",heading:250,threshold:b,opposite:offset(b,250,2)}};
 for(const version of [2,3,PERFORMANCE_VERSION]){
  const best=cruisePredictions(a,b,"crj-900",rp)[0];assert.ok(best);
  const p=planAtLevel(a,b,"crj-900",rp,best.cruiseFt,version);assert.ok(p);
  const f={origin:a,destination:b,departure:0,arrival:p.durationMs,runwayPlan:rp,motionProfile:{version,modelId:"crj-900",cruiseFt:p.cruiseFt}};
  const path=selectedFlightPath({motionFlight:f}),phases=path.features.map(x=>x.properties.phase);
  for(const phase of ["Takeoff","Climb","Cruise","Descent","Downwind","Base","Final","Landing"])assert.ok(phases.includes(phase),phase);
  assert.equal(recordedFlightPath(f),path);
  for(const x of path.features){assert.ok(!x.properties.estimated);assert.ok(x.geometry.coordinates.length>=2);}
  const end=path.features.at(-1).geometry.coordinates.at(-1),pose=performancePosition(f,f.arrival);
  assert.ok(distance({lat:end[1],lng:end[0]},pose)<.001);
  if(version>=3)assert.ok(path.features.filter(x=>["Climb","Base","Downwind"].includes(x.properties.phase)).some(x=>x.geometry.coordinates.length>50));
 }
});
test("no invented route for parked aircraft; controller intent explicitly estimated",()=>{
 assert.equal(selectedFlightPath({}).features.length,0);
 const path=selectedFlightPath({flightIntent:[{phase:"En route",points:[{lat:10,lng:179},{lat:11,lng:-179}]}]});
 assert.equal(path.features[0].properties.estimated,true);
 assert.equal(path.features[0].geometry.type,"MultiLineString");
});

test("controller long-haul path follows the great circle through the actual remaining fixes",()=>{const a={lat:19.436,lng:-99.072},b={lat:48.354,lng:11.786},path=selectedFlightPath({modelId:"787-9",flightIntent:[{phase:"En route",points:[a,b]}]});const coords=path.features[0].geometry.coordinates;assert.ok(coords.length>100);assert.deepEqual(coords[0],[a.lng,a.lat]);assert.deepEqual(coords.at(-1),[b.lng,b.lat]);assert.ok(Math.max(...coords.map(p=>p[1]))>50);});
test("controller terminal path retains assigned fixes and rounds fly-by corners as an estimate",()=>{const a={lat:48.1,lng:11.3},b={lat:48.3,lng:11.3},c={lat:48.3,lng:11.6},d={lat:48.35,lng:11.78},path=selectedFlightPath({modelId:"787-9",flightIntent:[{phase:"Downwind",points:[a,b]},{phase:"Base",points:[b,c]},{phase:"Final",points:[c,d]}]});assert.deepEqual(path.features.map(x=>x.properties.phase),["Downwind","Base","Final"]);assert.ok(path.features.every(x=>x.properties.estimated));assert.ok(path.features.some(x=>x.geometry.coordinates.length>20));assert.ok(distance({lat:path.features.at(-1).geometry.coordinates.at(-1)[1],lng:path.features.at(-1).geometry.coordinates.at(-1)[0]},d)<.001);});
