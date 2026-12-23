import test from "node:test";
import assert from "node:assert/strict";
import {coordinateApproaches,approachRunwayKey,predictApproachProximity} from "../src/progressiveApproachControl.js";
import {beginApproach,stepApproach,makeLandingHandoff,reassessApproachRunway} from "../src/progressiveApproach.js";
import {offset,distance} from "../src/runwayPlanning.js";
const threshold={lat:48.69,lng:9.22},opposite=offset(threshold,90,1.6),dest={id:2,icao:"TEST",...threshold,elevationFt:1000};
const env={wall:0,runways:{2:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:9720,surface:"ASP"}]},winds:{2:{direction:90,speedKt:10,observedAt:0}}};
function aircraft(id,nm,modelId="a320neo"){
 const pose={...offset(threshold,270,nm),heading:90,groundSpeedKt:200,altitudeFt:1000+318*nm,aglFt:318*nm,airborne:true};
 const approach=beginApproach({status:"Awaiting Approach",at:0,modelId,flightKey:id+":0",routeId:id,actualOff:-1000,pose,destination:dest},dest,modelId,0,env);
 return {id,modelId,pose,approach:{...approach,stage:"Final",points:null}};
}
test("physical runway queue orders final leaders first and forbids second simultaneous handoff",()=>{
 const a=aircraft(1,9),b=aircraft(2,10);
 const out=coordinateApproaches([b,a],[],[],0);
 assert.equal(out[0].id,1);assert.equal(out[0].command.allowHandoff,true);
 assert.equal(out[1].id,2);assert.equal(out[1].command.allowHandoff,false);assert.equal(out[1].command.hold,true);assert.ok(out[1].currentLoss);
 assert.deepEqual(coordinateApproaches([a,b],[],[],0),out);
 const different={...b,approach:{...b.approach,destinationId:3}};
 assert.ok(coordinateApproaches([a,different],[],[],0).every(x=>x.command.allowHandoff));
 const reciprocal={...b,approach:{...b.approach,runway:{...b.approach.runway,ident:"27"}}};
 assert.equal(approachRunwayKey(a.approach),approachRunwayKey(reciprocal.approach));
});
test("wake-based handoff interval and actual runway owner block only their airport/runway",()=>{
 const a=aircraft(1,9),history=[{...a.approach,modelId:"a380-800",at:1000}];
 let q=coordinateApproaches([a],history,[],60000)[0];assert.equal(q.slotAt,181000);assert.equal(q.command.allowHandoff,false);
 q=coordinateApproaches([a],history,[],181000)[0];assert.equal(q.command.allowHandoff,true);
 q=coordinateApproaches([a],[],[{id:9,key:"2:09/27"}],0)[0];assert.ok(q.runwayBusy);assert.equal(q.command.hold,false);assert.equal(q.command.allowHandoff,true);
 assert.equal(coordinateApproaches([a],[],[{id:9,key:"3:09/27"}],0)[0].command.allowHandoff,true);
});
test("sequencing hold keeps moving and completes a full continuous orbit with deterministic replay",()=>{
 const a=aircraft(1,10),cmd={allowHandoff:false,hold:true,speedIasKt:170};
 let n=stepApproach(a.approach,a.pose,1000,cmd);assert.equal(n.approach.stage,"Hold");assert.equal(n.pose.altitudeFt,a.pose.altitudeFt);assert.ok(distance(n.pose,a.pose)>0);
 const run=(s,p)=>{for(let at=s.lastAt+1000;at<600000&&s.stage==="Hold";at+=1000)({approach:s,pose:p}=stepApproach(s,p,at,{allowHandoff:false,hold:false}));return {approach:s,pose:p};};
 const end=run(n.approach,n.pose),restored=JSON.parse(JSON.stringify(n));assert.deepEqual(run(restored.approach,restored.pose),end);
 assert.notEqual(end.approach.stage,"Hold");assert.equal(end.approach.holdCount,1);assert.ok(end.pose.groundSpeedKt>0);
});
test("handoff denial cannot fabricate a Tower landing event",()=>{
 const a=aircraft(1,6.001);const n=stepApproach(a.approach,a.pose,1000,{allowHandoff:false,hold:false});
 assert.equal(n.approach.stage,"Unresolved");assert.throws(()=>makeLandingHandoff(n.approach,n.pose,1000));
});

test("early approach can reselect on meaningful wind change, final remains geometrically locked",()=>{
 const a=aircraft(1,15),wind={...env,wall:60000,winds:{2:{direction:270,speedKt:12,observedAt:60000}}};
 const early={...a.approach,stage:"Entry"};
 const changed=reassessApproachRunway(early,a.pose,dest,60000,wind);
 assert.equal(changed.runway.ident,"27");assert.equal(changed.previousRunway,"09");assert.equal(changed.runwayReplans,1);
 assert.deepEqual(changed.initialPose,a.approach.initialPose);
 const locked=reassessApproachRunway(a.approach,a.pose,dest,60000,wind);
 assert.equal(locked.runway.ident,"09");assert.equal(locked.runwayUnavailable,false);
 const removed=reassessApproachRunway(a.approach,a.pose,dest,60000,{runways:{}});
 assert.equal(removed.runwayUnavailable,true);
 assert.equal(coordinateApproaches([{...a,approach:removed}],[],[],60000)[0].command.allowHandoff,false);
});
test("parallel runway ends use independent queues",()=>{
 const a=aircraft(1,9),b=aircraft(2,9);
 const left={...a,approach:{...a.approach,runway:{...a.approach.runway,ident:"09L"}}};
 const right={...b,approach:{...b.approach,runway:{...b.approach.runway,ident:"09R"}}};
 assert.ok(coordinateApproaches([left,right],[],[],0).every(x=>x.command.allowHandoff));
});

test("closing Base traffic gets sequenced before actual loss or the final merge",()=>{
 const a=aircraft(1,14),b=aircraft(2,18);
 const points={intercept:offset(threshold,270,13)};
 a.approach={...a.approach,stage:"Base",points};b.approach={...b.approach,stage:"Base",points};
 a.pose={...a.pose,groundSpeedKt:170,altitudeFt:4500};
 b.pose={...b.pose,groundSpeedKt:260,altitudeFt:4500};
 assert.ok(distance(a.pose,b.pose)>3);
 assert.ok(distance(b.pose,points.intercept)>4);
 assert.equal(predictApproachProximity(a,b),true);
 const q=coordinateApproaches([b,a],[],[],0).find(x=>x.id===2);
 assert.equal(q.currentLoss,false);assert.equal(q.predictedClose,true);
 assert.equal(q.command.allowHandoff,false);assert.equal(q.command.hold,true);
 assert.equal(predictApproachProximity(a,{...b,pose:{...b.pose,groundSpeedKt:170}}),false);
 assert.equal(predictApproachProximity(a,{...b,pose:{...b.pose,altitudeFt:6500}}),false);
});

import {finalWakeGapNm,finalTrafficGap,ghostHandoffWait} from "../src/progressiveApproachControl.js";
test("separated 10 NM arrival follows 2 NM Tower final without forced orbit",()=>{
 const leader=aircraft(1,2),follower=aircraft(2,10),rw=follower.approach.runway;
 const state={tails:[{id:1,modelId:leader.modelId,flightKey:"a"}],records:{a:{destinationId:2,groundPreview:{pose:leader.pose,landing:{stage:"Final",plan:rw}}}}};
 assert.equal(finalTrafficGap(state,2,rw,follower.pose,follower.modelId,null,true),null);
 const q=coordinateApproaches([follower],[],[{id:1,key:"2:09/27"}],0)[0];
 assert.equal(q.command.allowHandoff,true);assert.equal(q.command.hold,false);
 // Current directional arrival matrix: Medium follows Medium at 3 NM,
 // not the old 4 NM. Exercise both sides of the actual boundary.
 const separated=aircraft(1,6.8);state.records.a.groundPreview.pose=separated.pose;
 assert.equal(finalTrafficGap(state,2,rw,follower.pose,follower.modelId,null,true),null);
 const close=aircraft(1,7.2);state.records.a.groundPreview.pose=close.pose;
 assert.equal(finalTrafficGap(state,2,rw,follower.pose,follower.modelId,null,true).reason,"Final wake spacing");
 assert.equal(finalWakeGapNm("a320neo","a320neo"),3);assert.equal(finalWakeGapNm("a350-900","a320neo"),5);assert.equal(finalWakeGapNm("a380-800","a320neo"),7);
 state.records.a.groundPreview.pose=leader.pose;state.records.a.groundPreview.landingHandoff={...leader.approach,modelId:"a380-800",at:-30000};
 assert.equal(ghostHandoffWait(state,2,rw,follower.pose,follower.modelId,0),true);
 assert.equal(ghostHandoffWait(state,2,rw,follower.pose,follower.modelId,180000),false);
});
test("final leader not delayed by follower behind it; admission still protects follower",()=>{
 const a=aircraft(1,9),b=aircraft(2,10);
 const state={tails:[{id:2,modelId:b.modelId,flightKey:"b"}],records:{b:{destinationId:2,groundPreview:{pose:b.pose,approach:b.approach}}}};
 assert.equal(finalTrafficGap(state,2,a.approach.runway,a.pose,a.modelId,1),null);
 assert.ok(finalTrafficGap(state,2,a.approach.runway,a.pose,a.modelId,1,true));
});

import {coordinateFinalSpeeds} from "../src/progressiveApproachControl.js";
import {casToTas} from "../src/flightPerformance.js";
test("speed coordination includes Tower and Approach finals; only same runway and airport",()=>{
 const a=aircraft(1,5.5),b=aircraft(2,9.8),other=aircraft(3,8);
 a.pose.groundSpeedKt=casToTas(180,a.pose.altitudeFt);b.pose.groundSpeedKt=casToTas(195,b.pose.altitudeFt);
 const s={tails:[{id:1,modelId:a.modelId,flightKey:"a"},{id:2,modelId:b.modelId,flightKey:"b"},{id:3,modelId:other.modelId,flightKey:"c"}],records:{a:{destinationId:2,groundPreview:{pose:a.pose,landing:{stage:"Final",plan:a.approach.runway}}},b:{destinationId:2,groundPreview:{pose:b.pose,approach:b.approach}},c:{destinationId:3,groundPreview:{pose:other.pose,approach:other.approach}}}};
 const cmd=coordinateFinalSpeeds(s);assert.equal(cmd.get(1).speedIasKt,180);assert.equal(cmd.get(1).untilNm,5);assert.equal(cmd.get(2).leaderId,1);assert.ok(cmd.get(2).speedIasKt<170);assert.equal(cmd.has(3),false);
 const next=stepApproach(b.approach,b.pose,1000,{...cmd.get(2),allowHandoff:true});
 assert.ok(next.pose.groundSpeedKt<b.pose.groundSpeedKt);assert.ok(b.pose.groundSpeedKt-next.pose.groundSpeedKt<=1.5+1e-8);
 assert.deepEqual(coordinateFinalSpeeds(JSON.parse(JSON.stringify(s))),cmd);
});
test("speed reduction can hand off at model landing speed rather than hard 160 knot minimum",()=>{
 const a=aircraft(1,7.9);
 a.pose.groundSpeedKt=casToTas(145,a.pose.altitudeFt);
 const n=stepApproach(a.approach,a.pose,1000,{speedIasKt:145,allowHandoff:true});
 assert.equal(n.approach.stage,"Complete");assert.ok(n.approach.stabilized);
});

test("controller selects 200, 190, 170 or 160 for an already fast leader as distance permits",()=>{
 for(const [nm,ias,until] of [[9,200,8],[7,190,6],[4.5,170,4],[3.5,160,3]]){
  const a=aircraft(1,nm),b=aircraft(2,nm+4.3);
  a.pose.groundSpeedKt=casToTas(ias,a.pose.altitudeFt);b.pose.groundSpeedKt=casToTas(210,b.pose.altitudeFt);
  const state={tails:[{id:1,modelId:a.modelId,flightKey:"a"},{id:2,modelId:b.modelId,flightKey:"b"}],records:{a:{destinationId:2,groundPreview:{pose:a.pose,landing:{stage:"Final",plan:a.approach.runway}}},b:{destinationId:2,groundPreview:{pose:b.pose,approach:b.approach}}}};
  const commands=coordinateFinalSpeeds(state);
  assert.equal(commands.get(1).speedIasKt,ias);assert.equal(commands.get(1).untilNm,until);
  assert.ok(commands.get(2).speedIasKt<ias);
 }
});

import {finalGoAroundReason} from "../src/progressiveApproachControl.js";
test("only unrecoverable final follower spacing triggers missed approach",()=>{
 assert.equal(finalGoAroundReason({leaderId:1,gapNm:4.5,requiredNm:4,projectedGapNm:3.9,recoverable:true}),null);
 assert.ok(finalGoAroundReason({leaderId:1,gapNm:3.8,requiredNm:4,projectedGapNm:3.7,recoverable:false}));
 assert.ok(finalGoAroundReason({leaderId:1,gapNm:4.2,requiredNm:4,projectedGapNm:3.7,recoverable:false}));
 assert.equal(finalGoAroundReason({followerId:2}),null);
 const a=aircraft(2,9);
 let s=a.approach,p=a.pose;
 ({approach:s,pose:p}=stepApproach(s,p,1000,{goAroundReason:"Spacing"}));
 assert.equal(s.stage,"Go-around");assert.equal(s.goAroundCount,1);assert.ok(p.altitudeFt>a.pose.altitudeFt);
 for(let at=2000;at<600000&&s.stage==="Go-around";at+=1000)({approach:s,pose:p}=stepApproach(s,p,at));
 assert.equal(s.stage,"Entry");assert.equal(s.goAroundCount,1);assert.ok(p.airborne);
 assert.ok(coordinateApproaches([{...a,approach:{...a.approach,stage:"Go-around"}}],[],[],0).length===0);
});

test("early A220/A380 final coordination predicts leader deceleration and runway release",()=>{
 const a=aircraft(1,5.5,"a220-300"),b=aircraft(2,9.5,"a380-800");
 a.pose.groundSpeedKt=casToTas(145,a.pose.altitudeFt);b.pose.groundSpeedKt=casToTas(180,b.pose.altitudeFt);
 const s={tails:[{id:1,modelId:a.modelId,flightKey:"a"},{id:2,modelId:b.modelId,flightKey:"b"}],records:{a:{destinationId:2,groundPreview:{pose:a.pose,landing:{stage:"Final",plan:a.approach.runway}}},b:{destinationId:2,groundPreview:{pose:b.pose,approach:b.approach}}}};
 const command=coordinateFinalSpeeds(s).get(2);
 assert.ok(command);assert.equal(command.leaderId,1);assert.ok(command.speedIasKt<=160);
 assert.ok(command.predictedRunwayClearInSeconds>0);
 assert.equal(command.requiredNm,3);assert.ok(command.gapNm>command.requiredNm);
 assert.ok(command.predictedDecisionSeconds>=command.predictedRunwayClearInSeconds+8);
 const next=stepApproach(b.approach,b.pose,1000,{...command,allowHandoff:true});
 assert.ok(next.pose.groundSpeedKt<b.pose.groundSpeedKt);
 assert.ok(b.pose.groundSpeedKt-next.pose.groundSpeedKt<=1.5+1e-8);
});
test("predicted distant conflict is treated with speed before missed approach",()=>{
 const cmd={leaderId:1,gapNm:4.5,requiredNm:4,projectedGapNm:3.9,recoverable:false,conflictInSeconds:60};
 assert.equal(finalGoAroundReason(cmd),null);
 assert.ok(finalGoAroundReason({...cmd,conflictInSeconds:20}));
 assert.ok(finalGoAroundReason({...cmd,gapNm:3.9}));
});
test("final speed controller sees already-landed traffic with a known late exit",()=>{
 const a=aircraft(1,2,"a220-300"),b=aircraft(2,8,"a380-800");
 const state={tails:[{id:1,modelId:a.modelId,flightKey:"a"},{id:2,modelId:b.modelId,flightKey:"b"}],records:{a:{destinationId:2,groundPreview:{pose:{...a.pose,airborne:false},landing:{stage:"Landing roll",lastAt:0,touchdownAt:0,plan:a.approach.runway,exit:{startedAt:0,clearMs:180000}}}},b:{destinationId:2,groundPreview:{pose:b.pose,approach:b.approach}}}};
 const cmd=coordinateFinalSpeeds(state).get(2);assert.ok(cmd);assert.ok(cmd.speedIasKt<=160);assert.equal(cmd.predictedRunwayClearInSeconds,180);
});

import {forecastFinal,untrackedHandoffHistory} from "../src/progressiveApproachControl.js";
test("tracked aligned Tower final uses physical spacing rather than a duplicate handoff interval",()=>{
 const a=aircraft(1,2,"a380-800"),b=aircraft(2,10,"a320neo"),h={...a.approach,modelId:a.modelId,at:0};
 const l={stage:"Final",grantedAt:0,modelId:a.modelId,plan:{...a.approach.runway,airportId:2,vappIasKt:150}};
 const s={tails:[{id:1,modelId:a.modelId,flightKey:"a"}],records:{a:{destinationId:2,groundPreview:{pose:a.pose,landing:l,landingHandoff:h}}}};
 assert.deepEqual(untrackedHandoffHistory(s),[]);
 assert.equal(finalTrafficGap(s,2,b.approach.runway,b.pose,b.modelId,null,true),null);
 assert.equal(ghostHandoffWait(s,2,b.approach.runway,b.pose,b.modelId,0),false);
 l.stage="Go-around";assert.equal(untrackedHandoffHistory(s).length,1);assert.equal(ghostHandoffWait(s,2,b.approach.runway,b.pose,b.modelId,0),true);
 l.stage="Final";s.records.a.groundPreview.pose={...a.pose,heading:135};assert.equal(untrackedHandoffHistory(s).length,1);
});
test("forecast separates the 3NM departure guard from the 200ft landing decision",()=>{
 const a=aircraft(1,8),f=forecastFinal({nm:8,pose:a.pose,vapp:145,fieldFt:1000});
 assert.ok(f.gateSeconds>0&&f.decisionSeconds>f.gateSeconds&&f.touchdownSeconds>f.decisionSeconds);
 const s={tails:[{id:1,modelId:"a320neo",flightKey:"r"},{id:2,modelId:"a320neo",flightKey:"a"}],records:{r:{destinationId:2,groundPreview:{landing:{stage:"Runway exit",plan:a.approach.runway,lastAt:0,touchdownAt:0,exit:{startedAt:0,clearMs:Math.round((f.gateSeconds+5)*1000)}}}},a:{destinationId:2,groundPreview:{pose:a.pose,landing:{stage:"Final",plan:{...a.approach.runway,vappIasKt:145,fieldFt:1000},lastAt:0}}}}};
 assert.equal(coordinateFinalSpeeds(s).has(2),false);
 s.records.r.groundPreview.landing.exit.clearMs=Math.round((f.decisionSeconds+10)*1000);
 assert.ok(coordinateFinalSpeeds(s).get(2)?.predictedDecisionSeconds>0);
});

test("outer Approach final forecast retains its own nominal IAS before earliest Tower handoff",()=>{
 const a=aircraft(1,10,"a220-300"),row={nm:10,pose:{...a.pose,groundSpeedKt:casToTas(180,a.pose.altitudeFt)},vapp:145,fieldFt:1000};
 const approach=forecastFinal({...row,approachOwned:true}),tower=forecastFinal({...row,approachOwned:false});
 assert.ok(approach.samples[1].nm<tower.samples[1].nm);
 assert.ok(approach.decisionSeconds<tower.decisionSeconds);
 const restricted={speedIasKt:160,untilNm:3};
 assert.deepEqual(forecastFinal({...row,approachOwned:true},restricted),forecastFinal({...row,approachOwned:false},restricted));
 const inner={...row,nm:7};
 assert.deepEqual(forecastFinal({...inner,approachOwned:true}),forecastFinal({...inner,approachOwned:false}));
});
test("well separated A380 need not slow behind an A220 solely because it is heavier",()=>{
 const a=aircraft(1,5.5,"a220-300"),b=aircraft(2,12,"a380-800");
 a.pose.groundSpeedKt=casToTas(145,a.pose.altitudeFt);b.pose.groundSpeedKt=casToTas(180,b.pose.altitudeFt);
 const s={tails:[{id:1,modelId:a.modelId,flightKey:"a"},{id:2,modelId:b.modelId,flightKey:"b"}],records:{a:{destinationId:2,groundPreview:{pose:a.pose,landing:{stage:"Final",plan:a.approach.runway}}},b:{destinationId:2,groundPreview:{pose:b.pose,approach:b.approach}}}};
 assert.equal(coordinateFinalSpeeds(s).has(2),false);
});
