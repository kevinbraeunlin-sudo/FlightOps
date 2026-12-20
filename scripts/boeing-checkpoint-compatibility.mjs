// Deterministic phase-boundary sample for pre-versioned POE state.
// Run in the unchanged parent and again with the actual candidate overlay.
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {beginDeparture,stepDeparture} from "../src/progressiveDeparture.js";
import {beginCenter,stepCenter,makeApproachHandoff} from "../src/progressiveCenter.js";
import {beginApproach,stepApproach} from "../src/progressiveApproach.js";
import {landingPlan,beginLanding,stepLanding} from "../src/progressiveLanding.js";
import {towerTakeoffProfile} from "../src/progressiveTower.js";
import {pinnedPerformanceVersion} from "../src/flightPerformance.js";
const copy=x=>JSON.parse(JSON.stringify(x));
export function legacyPhaseSamples(id,tag=null){
 const version=tag??5,versionField=tag==null?{}:{performanceVersion:tag};
 const old=x=>{const y=copy(x);if(tag==null)delete y.performanceVersion;return y;};
 const origin={lat:48.69,lng:9.22},pose={...origin,heading:90,groundSpeedKt:280,altitudeFt:4000,aglFt:3000,airborne:true};
 const destination={id:2,icao:"TEST",...offset(origin,90,200),elevationFt:1000};
 const departure=old(beginDeparture(pose,id,0,destination,null,version)),d=stepDeparture(departure,pose,id,1000);
 const centerPose={...pose,altitudeFt:10000,aglFt:9000};
 const h={...versionField,status:"Awaiting Center",at:0,modelId:id,flightKey:"1:0",routeId:1,actualOff:-1000,pose:centerPose,destination};
 const center=old(beginCenter(h,destination,id,0)),n=stepCenter(center,centerPose,1000);
 const near={...destination,...offset(origin,90,5)},complete=beginCenter({...h,destination:near},near,id,0);
 assert.equal(makeApproachHandoff(complete,centerPose,0).performanceVersion,version);
 const threshold=origin,opposite=offset(origin,90,2.1),dest={id:2,icao:"TEST",...threshold,elevationFt:1000},runway={ident:"09",threshold,opposite,heading:90,lengthFt:12759};
 const env={wall:0,runways:{2:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:12759,surface:"ASP"}]},winds:{2:{direction:90,speedKt:10,observedAt:0}}};
 const ap={...offset(threshold,270,15),heading:90,groundSpeedKt:250,altitudeFt:6000,aglFt:5000,airborne:true};
 const a=old(beginApproach({...versionField,status:"Awaiting Approach",at:0,modelId:id,flightKey:"1:0",routeId:1,actualOff:-1000,pose:ap,destination:dest},dest,id,0,env));
 assert.ok(a.runway,"approach fixture");const an=stepApproach(a,ap,1000);
 const lp={...offset(threshold,270,7.5),heading:90,groundSpeedKt:200,altitudeFt:3500,aglFt:2500,airborne:true};
 const lh={...versionField,status:"Awaiting Tower landing",at:0,flightKey:"1:0",routeId:1,modelId:id,actualOff:-1000,pose:lp,destinationId:2,runway,fieldFt:1000};
 const plan=landingPlan(lh,id);assert.ok(plan);const l=old(beginLanding(lh,plan,0)),ln=stepLanding(l,lp,1000);
 assert.equal(pinnedPerformanceVersion(departure),version);assert.equal(pinnedPerformanceVersion(center),version);assert.equal(pinnedPerformanceVersion(a),version);assert.equal(pinnedPerformanceVersion(l),version);
 return copy({tower:towerTakeoffProfile(id,version),departure:d,center:n,approach:an,landing:ln});
}
