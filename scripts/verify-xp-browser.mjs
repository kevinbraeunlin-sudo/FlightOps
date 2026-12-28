import {chromium} from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import {verifyPlayerRecorder} from "./verify-player-recorder.mjs";
import {verifyActualTaxiPaths} from "./verify-actual-taxi-paths.mjs";
const dir="xp-activation-candidates",summary={status:"running",scope:"real native packages, built Chromium Web Workers, Cache Storage and IndexedDB"};
const save=()=>fs.writeFileSync(dir+"/browser-summary.json",JSON.stringify(summary,null,2));save();
let browser;
try{
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(String(e)));
 const url="http://127.0.0.1:4173/xp-browser-harness.html";
 await page.goto(url);await page.waitForFunction(()=>!!globalThis.flightopsNativeBrowserTest);
 summary.setup=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.setup());save();
 summary.adaptiveParity=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.verifyAdaptiveReplay());
 assert.ok(summary.adaptiveParity.exact&&summary.adaptiveParity.uncommitted&&summary.adaptiveParity.maxSlices>1&&summary.adaptiveParity.completedFlights>0);save();
 const first=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.advanceTo(1440));
 assert.equal(first.completed,4);assert.ok(first.quietCenterParity?.exact&&first.quietCenterParity.skipped>0,"Real-source quiet Center path was not exercised");summary.first=first;
 const backup=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.backup());
 summary.actualTaxiPaths=verifyActualTaxiPaths(backup,dir);
 fs.writeFileSync(dir+"/browser-checkpoint.json",JSON.stringify(backup));save();
 // Require restart to load both actual airport packages from local Cache
 // Storage and not make any package HTTP requests.
 let packageRequests=0;
 await page.route("**/xplane-preview/activation/**",route=>{packageRequests++;return route.abort();});
 await page.reload();await page.waitForFunction(()=>!!globalThis.flightopsNativeBrowserTest);
 const restored=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.resume());
 assert.equal(restored.digest,first.digest);assert.equal(restored.revision,first.revision);assert.equal(restored.cursor,first.cursor);
 summary.restored=restored;
 const end=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.advanceTo(2880));
 assert.equal(end.completed,8);assert.equal(end.rows.length,8);assert.equal(end.tailAirport,4731);assert.equal(packageRequests,0);
 assert.ok(end.archiveParity?.archivedCount>0&&end.archiveParity.exact,"Real source archive was not exercised with reference parity");
 assert.ok(end.archiveParity.toCursor>end.archiveParity.fromCursor);
 assert.ok(end.quietCenterParity?.exact&&end.quietCenterParity.skipped>0,"Quiet Center parity not exercised after restart");
 for(const row of end.rows)assert.deepEqual([row.stand,row.runway],row.destinationId===4731?["xp-stand/57","23L"]:["xp-stand/69","29"]);
 for(const row of first.rows.filter(r=>r.actual.IN!=null))assert.deepEqual(end.rows.find(r=>r.routeId===row.routeId&&r.scheduled===row.scheduled).actual,row.actual);
 summary.durableArchive=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.verifyDurableArchive());
 assert.ok(summary.durableArchive.archivedCount>0&&summary.durableArchive.unchangedGeneration&&summary.durableArchive.abortVerified&&summary.durableArchive.staleRejected&&summary.durableArchive.backupAndUndo);
 const full=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.backup());
 summary.actualTaxiPathsAfterRestart=verifyActualTaxiPaths(full,dir);
 await page.reload();await page.waitForFunction(()=>!!globalThis.flightopsNativeBrowserTest);
 summary.durableRestart=await page.evaluate(()=>globalThis.flightopsNativeBrowserTest.resume());
 assert.equal(summary.durableRestart.digest,end.digest);
 assert.equal(summary.durableRestart.revision,full.state.revision);
 assert.equal(packageRequests,0);
 const legacyContext=await browser.newContext();
 try{
  const legacyPage=await legacyContext.newPage();legacyPage.on("pageerror",e=>errors.push(String(e)));
  await legacyPage.goto(url);await legacyPage.waitForFunction(()=>!!globalThis.flightopsNativeBrowserTest);
  summary.version2Upgrade=await legacyPage.evaluate(b=>globalThis.flightopsNativeBrowserTest.verifyVersion2Upgrade(b),full);
  assert.ok(summary.version2Upgrade.fullCheckpointPreserved&&summary.version2Upgrade.archivedCount>0&&summary.version2Upgrade.missingArchiveRejected&&summary.version2Upgrade.rawRecoveryVerified);
 }finally{await legacyContext.close();}
 const v3Context=await browser.newContext();
 try{
  const v3Page=await v3Context.newPage();v3Page.on("pageerror",e=>errors.push(String(e)));
  await v3Page.goto(url);await v3Page.waitForFunction(()=>!!globalThis.flightopsNativeBrowserTest);
  summary.version3Upgrade=await v3Page.evaluate(b=>globalThis.flightopsNativeBrowserTest.verifyVersion2Upgrade(b,3),full);
  assert.ok(summary.version3Upgrade.fullCheckpointPreserved&&summary.version3Upgrade.archivedCount>0&&summary.version3Upgrade.missingArchiveRejected&&summary.version3Upgrade.rawRecoveryVerified);
 }finally{await v3Context.close();}
 summary.playerRecorder=await verifyPlayerRecorder(page,url,full,dir);save();
 assert.deepEqual(errors,[]);
 summary.status="completed";summary.final=end;summary.packageRequestsAfterReload=packageRequests;save();
 console.log("NATIVE BROWSER RESULT",JSON.stringify({status:summary.status,completed:end.completed,worker:end.worker,storage:end.storage,exactRestart:true,archiveParity:end.archiveParity,quietCenterParity:end.quietCenterParity,packageRequestsAfterReload:packageRequests,adaptiveParity:summary.adaptiveParity,actualTaxiPaths:summary.actualTaxiPaths,actualTaxiPathsAfterRestart:summary.actualTaxiPathsAfterRestart,playerRecorder:summary.playerRecorder}));
}catch(e){summary.status="failed";summary.error=String(e?.stack||e);save();console.error(summary.error);process.exitCode=1;}finally{await browser?.close();}
