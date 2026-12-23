// Fault injection only in cloned real POE checkpoints; no fabricated actual
// milestones or modified owner save. Test allocator recovery, not a live tow.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createXpMixedEnduranceScenario} from "../src/xpEnduranceScenario.js";
import {advanceLiveProgressiveDay,liveLabMarkers} from "../src/progressiveLiveLab.js";
import {reserveArrivalStand,arrivalStandPool} from "../src/progressiveArrivalStand.js";
import {createArrivalPlanProbe} from "../src/progressiveArrivalPlan.js";
import {airportRunwayCandidates} from "../src/runwayPlanning.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
const MIN=60000,dir="xp-conflict-results";fs.mkdirSync(dir,{recursive:true});
const result={revision:process.env.GITHUB_SHA??null,status:"preparing"};
try{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const f=createXpMixedEnduranceScenario(...raw,{conditionalTransfer:true}),normal=createXpMixedEnduranceScenario(...raw),{ctx,scenario,start}=f,airport=scenario.mappedAirports[0],at=start+775*MIN;
 const state=advanceLiveProgressiveDay(f.initial,at,ctx),owner=state.tails.find(t=>t.id===1),inbound=state.tails.find(t=>t.id===2),r=state.records[inbound.flightKey],old=r.arrivalStand,ownerKey=owner.flightKey;
 assert.equal(old?.status,"Reserved");assert.equal(old.stand.id,"xp-stand/57");assert.equal(old.releaseForecast?.aircraftId,owner.id);assert.equal(state.records[ownerKey].actual.OUT,undefined);
 const normalCase=normal.ctx.xpStagingCases.find(c=>c.arrival.airportId===airport.id&&c.arrival.modelId===inbound.modelId),alternate=normalCase.arrival.stands.find(s=>s.id==="xp-stand/46");
 assert.ok(alternate,"Independent exact Gate57A native arrival required");
 const cases=ctx.xpStagingCases.map(c=>c.arrival.airportId===airport.id&&c.arrival.modelId===inbound.modelId?{...c,arrival:{...c.arrival,stands:[...c.arrival.stands,alternate]}}:c);
 const expanded={...ctx,xpStagingCases:cases};
 const vs=liveLabMarkers(state,scenario).filter(x=>x.airportId===airport.id&&!x.airborne).map(x=>({id:x.id,modelId:x.modelId,pose:x}));
 const b=runwayBarriers(ctx.data,airport),runways=airportRunwayCandidates(airport,r.groundPreview.pose.heading,"arrival",ctx.environmentAt(at),ctx.profile,inbound.modelId);
 const probe=c=>createArrivalPlanProbe(c,inbound,r,at,b,runways);
 const prior=JSON.stringify(state);
 assert.ok(probe(expanded)(alternate),"Independent runway/exit/taxi forecast to alternate required");
 const sticky=reserveArrivalStand(expanded,state,inbound,r,at,b,vs,"Approach",null,probe(expanded));
 assert.equal(sticky.stand.id,old.stand.id);assert.equal(sticky.assignedAt,old.assignedAt);
 // Inject a departure blockage into the cloned current owner record.
 const blocked=structuredClone(state);blocked.records[ownerKey].activationWait="Injected diagnostic departure obstruction";
 const blockedBefore=JSON.stringify(blocked),blockedR=blocked.records[inbound.flightKey];
 const pending=reserveArrivalStand(ctx,blocked,inbound,blockedR,at,b,vs,"Approach",null,probe(ctx));
 assert.equal(pending.status,"Pending");assert.equal(pending.stand,null);assert.equal(pending.history.at(-1).standId,old.stand.id);
 const reassigned=reserveArrivalStand(expanded,blocked,inbound,blockedR,at,b,vs,"Approach",null,probe(expanded));
 assert.equal(reassigned.status,"Reserved");assert.equal(reassigned.stand.id,alternate.id);assert.equal(reassigned.assignedAt,at);assert.equal(reassigned.releaseForecast,undefined);assert.equal(reassigned.history.at(-1).standId,old.stand.id);
 assert.equal(arrivalStandPool(expanded,blocked,inbound,blockedR,at,b,vs).pick([old.stand]),null);
 // A competing exclusive claim on the fallback must also be respected.
 const rival=structuredClone(blocked),rivalScheduled=blockedR.scheduled-5*MIN,rivalKey=blockedR.routeId+":"+rivalScheduled;
 assert.notEqual(rivalKey,inbound.flightKey);assert.equal(rival.records[rivalKey],undefined);
 rival.tails.push({...inbound,id:99,flightKey:rivalKey});
 rival.records[rivalKey]={...structuredClone(blockedR),scheduled:rivalScheduled,aircraftId:99,arrivalStand:{...reassigned,tailId:99,flightKey:rivalKey}};
 const rivalCtx={...expanded,profile:{...expanded.profile,fleet:[...expanded.profile.fleet,{...expanded.profile.fleet.find(t=>t.id===inbound.id),id:99}]}};
 const noStand=reserveArrivalStand(rivalCtx,rival,inbound,rival.records[inbound.flightKey],at,b,vs,"Approach",null,probe(rivalCtx));
 assert.equal(noStand.status,"Pending");
 assert.equal(JSON.stringify(blocked),blockedBefore);assert.equal(JSON.stringify(state),prior);
 assert.equal(blockedR.actual.ON,undefined);assert.equal(blockedR.actual.IN,undefined);
 result.status="passed";Object.assign(result,{at,original:{stand:old.stand.id,assignedAt:old.assignedAt,forecast:old.releaseForecast},sticky:sticky.stand.id,blockedNoAlternate:pending.status,alternate:{stand:reassigned.stand.id,assignedAt:reassigned.assignedAt,plan:{runwayEnd:reassigned.arrivalPlan.runwayEnd,exitRef:reassigned.arrivalPlan.exitRef,taxiDistanceM:reassigned.arrivalPlan.taxiDistanceM},history:reassigned.history},alternateClaimed:noStand.status,immutable:true});
}catch(e){result.status="failed";result.error=String(e?.stack??e);process.exitCode=1;}
fs.writeFileSync(dir+"/summary.json",JSON.stringify(result,null,2));console.log("GATE_DISRUPTION "+JSON.stringify(result));
