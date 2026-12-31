import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {AIRCRAFT} from "../src/aircraft.js";
import {xpStagedAircraftReadiness,xpStagedAircraftSupported} from "../src/xpStagedAircraft.js";
import {airportAdmission} from "../src/airportAdmission.js";

test("full fleet acceptance matrix is exactly the canonical catalogue, including non-market records",()=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"flightops-full-fleet-"));
 try{
  execFileSync(process.execPath,[path.resolve("scripts/full-fleet-catalogue.mjs")],{cwd,env:{...process.env,GITHUB_OUTPUT:""}});
  const plan=JSON.parse(fs.readFileSync(path.join(cwd,"full-fleet-plan.json"),"utf8"));
  assert.deepEqual(plan.models.map(m=>m.modelId),AIRCRAFT.map(m=>m.id));
  assert.equal(new Set(plan.models.map(m=>m.modelId)).size,AIRCRAFT.length);
  for(const model of plan.models){
   assert.deepEqual({supported:model.supported,missing:model.missing},xpStagedAircraftReadiness(model.modelId));
   if(!model.supported)assert.ok(model.missing.length);
  }
  assert.ok(plan.models.some(m=>!m.marketEligible),"Non-market catalogue records must stay in the matrix");
 }finally{fs.rmSync(cwd,{recursive:true,force:true});}
});

test("missing per-model evidence is reported as missing, not successful",()=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"flightops-full-fleet-report-"));
 try{
  assert.throws(()=>execFileSync(process.execPath,[path.resolve("scripts/full-fleet-catalogue.mjs"),"--report",cwd],{cwd,env:{...process.env,GITHUB_STEP_SUMMARY:""},stdio:"pipe"}));
  const result=JSON.parse(fs.readFileSync(path.join(cwd,"fleet-summary.json"),"utf8"));
  assert.equal(result.counts.missing,AIRCRAFT.length);assert.equal(result.counts.completed,0);
  assert.deepEqual(result.models.map(r=>r.modelId),AIRCRAFT.map(a=>a.id));
 }finally{fs.rmSync(cwd,{recursive:true,force:true});}
});

test("all currently market-eligible types have their own native diagnostic profiles",()=>{
 for(const a of AIRCRAFT.filter(m=>m.marketEligible))assert.ok(xpStagedAircraftSupported(a.id),a.id+": "+xpStagedAircraftReadiness(a.id).missing.join(", "));
 for(const id of ["crj-900","dash-8-q400","e190","dc-10","dc-10f","md-11","md-11f","a350-900","747sp"])assert.ok(xpStagedAircraftSupported(id),id);
 assert.equal(xpStagedAircraftSupported("not-a-model"),false);
 // Native diagnostic coverage must never implicitly open an airport or model.
 assert.equal(airportAdmission.supports({id:4731,icao:"MMMX"},"md-11","departure"),false);
 assert.equal(airportAdmission.isAdmitted({id:2218,icao:"EDDM"}),false);
});
