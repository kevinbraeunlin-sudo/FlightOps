import test from "node:test";
import assert from "node:assert/strict";
import {forbiddenPlayerModule,playerRuntimeGuard} from "../scripts/player-runtime-guard.mjs";
test("reject isolated movement, scenario and injection imports in both app and worker paths",()=>{
 for(const id of ["/repo/src/MunichDayLab.tsx","C:\\repo\\src\\poeGhostTraffic.js","/repo/src/progressiveLifecycleLab.js?worker","/repo/src/progressiveMappedLab.js","/repo/src/airportLabScenario.js","/repo/src/poeAirportLab.js","/repo/src/xpEnduranceWorker.js"])assert.equal(forbiddenPlayerModule(id),true,id);
 for(const id of ["/repo/src/progressiveLiveLab.js","/repo/src/progressiveLifecycleInitialization.js","/repo/src/poeStandOccupancy.js","/repo/src/legacyGhostRetirement.js","/repo/src/simulationWorker.js","/repo/src/XpAirportTestPanel.tsx"])assert.equal(forbiddenPlayerModule(id),false,id);
});
test("fails even before tree shaking, and checks generated chunks as well",()=>{
 const plugin=playerRuntimeGuard(),ctx={error:message=>{throw Error(message);}};
 assert.throws(()=>plugin.moduleParsed.call(ctx,{id:"/src/poeGhostTraffic.js"}),/Isolated test dependency/);
 assert.throws(()=>plugin.generateBundle.call(ctx,{},{"assets/main.js":{type:"chunk",modules:{"/src/progressiveMappedLab.js":{}}}}),/Isolated test dependency/);
 assert.throws(()=>plugin.generateBundle.call(ctx,{},{"assets/xpEnduranceWorker-abc.js":{type:"asset"}}),/Isolated test worker/);
 assert.doesNotThrow(()=>plugin.generateBundle.call(ctx,{},{"assets/main.js":{type:"chunk",modules:{"/src/progressiveLiveLab.js":{}}}}));
});
