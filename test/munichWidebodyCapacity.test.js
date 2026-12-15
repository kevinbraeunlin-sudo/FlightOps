import test from "node:test";
import assert from "node:assert/strict";
import {sceneryStandCapacity} from "../src/standReference.js";
import {standCapacity} from "../src/standCodes.js";
import {standTypeCompatibility} from "../src/gatePlanning.js";
const rows=[{"featureId":"way/511525997","ref":"214","lat":48.3541124,"lon":11.7926518,"code":"F"},{"featureId":"way/509623366","ref":"250","lat":48.3547355,"lon":11.7977602,"code":"F"},{"featureId":"way/509473634","ref":"317","lat":48.3531879,"lon":11.7998039,"code":"F"},{"featureId":"way/509618265","ref":"318","lat":48.3524213,"lon":11.7999643,"code":"F"}];
test("reviewed Munich simulator positions preserve exact feature and geometry guards",()=>{
 for(const r of rows){
  const f={id:r.featureId,ref:r.ref,geometry:[{lat:r.lat,lon:r.lon}]};
  const source=sceneryStandCapacity("EDDM",f);
  assert.equal(source.code,"F");assert.equal(source.sourceType,"ifatc-simulation");
  const cap=standCapacity("EDDM",r.ref,null,source);
  assert.equal(cap.capacitySource,"ifatc-simulation");
  assert.equal(standTypeCompatibility({airportPreferences:[]},2218,"787-9",{id:r.featureId,...cap}).ok,true);
  assert.equal(standTypeCompatibility({airportPreferences:[]},2218,"787-9",{id:r.featureId,...standCapacity("EDDM",r.ref,35,source)}).ok,false);
  assert.equal(sceneryStandCapacity("MMMX",f),null);
  assert.equal(sceneryStandCapacity("EDDM",{...f,ref:r.ref+"A"}),null);
  assert.equal(sceneryStandCapacity("EDDM",{...f,geometry:[{lat:r.lat+.01,lon:r.lon}]}),null);
 }
});
