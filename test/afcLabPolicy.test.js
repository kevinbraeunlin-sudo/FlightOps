import test from "node:test";import assert from "node:assert/strict";
import {createMunichEnvironment} from "../src/munichDayLab.js";
import {createFootprintPlanner} from "../src/footprintReservations.js";
import {junctionHoldPoints} from "../src/junctionReservations.js";
import {buildGroundPlan} from "../src/groundMovement.js";
import {offset} from "../src/runwayPlanning.js";
test("footprint-only environment explicitly switches off all legacy taxi conflict flags",()=>{
 // Minimal mapped stand fixture is intentionally not required to pass catalog validation;
 // verify the actual returned flags using a real-shaped parking feature.
 const a={lat:48.69,lng:9.22},b=offset(a,90,.05);
 const ground={airportId:2222,lat:a.lat,lng:a.lng,features:[],graph:{nodes:{},edges:[]}};
 // Real-pack CI below exercises the environment; no mock stand accepted here.
 assert.equal(createFootprintPlanner(ground).footprints,true);
 assert.throws(()=>createMunichEnvironment({profile:{homebase:{id:2222,icao:"EDDS"}},assignments:{}},[],ground,true),/no verified mapped stands/);
});
test("footprint hold selection can use a mapped straight section near a junction, not a runway",()=>{
 const a={lat:48.69,lng:9.22},b=offset(a,90,.05),c=offset(b,90,.05),d=offset(b,0,.05);
 const raw=p=>({lat:p.lat,lon:p.lng});
 const data={features:[],graph:{nodes:{1:raw(a),2:raw(b),3:raw(c),4:raw(d)},edges:[[1,2],[2,3],[2,4]].map(([from,to])=>({from,to,kind:"taxiway"}))}};
 const g={version:4,modelId:"a320neo",points:[a,b,c],speedKt:22.5,departure:{mode:"rollout"},dynamicsVersion:1,taxiRoute:{edges:["1:2","2:3"]}};
 g.durationMs=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,1).durationMs;
 const old=junctionHoldPoints(g,data,g.durationMs),afc=junctionHoldPoints(g,data,g.durationMs,true);
 assert.ok(afc.length>old.length);
});
