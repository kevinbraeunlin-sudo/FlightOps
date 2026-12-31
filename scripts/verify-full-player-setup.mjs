// End-to-end acceptance from a blank browser: only normal player controls
// create or advance the airline. IndexedDB and Cache Storage are observed
// read-only; there is no harness API, fixture save or synthetic OOOI injection.
import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {AIRPORT_ADMISSION_REGISTRY} from "../src/airportAdmissionRegistry.js";
import {verifyActualTaxiPaths} from "./verify-actual-taxi-paths.mjs";
import {beginPlayerMapProfile} from "./profile-player-map-start.mjs";
const START=Date.UTC(2026,11,7),DAY=86400000,munich=process.argv.includes("--munich"),END=START+(munich?2:1)*DAY;
const entry=icao=>AIRPORT_ADMISSION_REGISTRY.airports.find(a=>a.icao===icao);
const home=entry("MMMX"),destination=entry(munich?"EDDM":"MMMY");
const nativeCache="flightops-native-activation-v1";
async function primary(page){
 return page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("flightops-local");
  req.onupgradeneeded=()=>req.transaction.abort();
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction("saves","readonly"),get=tx.objectStore("saves").get("primary");
   tx.oncomplete=()=>{db.close();resolve(get.result?.state??null);};
   tx.onabort=()=>{db.close();reject(tx.error);};
  };
 }));
}
async function waitState(page,predicate,label,timeout=90000){
 const deadline=Date.now()+timeout;
 do{
  const state=await primary(page);
  if(predicate(state))return state;
  await page.waitForTimeout(250);
 }while(Date.now()<deadline);
 throw Error("Player state did not reach "+label);
}
async function nativeCached(page,airport){
 return page.evaluate(async ({sha,cacheName})=>!!await caches.match(new URL("xplane-preview/activation/"+sha+".json",location.href).href,{cacheName}),{sha:airport.packageSha,cacheName:nativeCache});
}
async function waitNative(page,airport){
 const end=Date.now()+90000;
 do{if(await nativeCached(page,airport))return;await page.waitForTimeout(250);}while(Date.now()<end);
 throw Error("Committed airport package not cached: "+airport.icao);
}
async function confirmClick(page,button,pattern){
 const pending=page.waitForEvent("dialog",{timeout:90000});
 const clicked=button.click({timeout:90000});
 const dialog=await pending;
 if(dialog.type()!=="confirm"||!pattern.test(dialog.message())){
  await dialog.dismiss();await clicked;throw Error("Unexpected confirmation: "+dialog.message());
 }
 await dialog.accept();await clicked;
}
async function downloadJSON(page,button){
 const pending=page.waitForEvent("download");
 await button.click({timeout:90000});
 const file=await pending;
 return JSON.parse(fs.readFileSync(await file.path(),"utf8"));
}
async function verifyFullPlayerSetup(browser,url,dir){
 const context=await browser.newContext({acceptDownloads:true}),page=await context.newPage(),errors=[],requests=[],sourceRequests=[];
 const stages=[],progress={status:"running",stages};let mapProfileTrace;
 const save=()=>fs.writeFileSync(dir+"/full-player-setup-summary.json",JSON.stringify(progress,null,2));
 function stage(name,detail={}){stages.push({name,...detail});save();console.log("PLAYER SETUP STAGE",name,JSON.stringify(detail));}
 page.on("pageerror",e=>errors.push(String(e)));
 page.on("request",req=>{const path=new URL(req.url()).pathname;if(path.includes("/xplane-preview/activation/"))requests.push(path);if(path.includes("/xplane-preview/")&&path.endsWith(".dat"))sourceRequests.push(path);});
 const button=(name,root=page)=>root.getByRole("button",{name,exact:true});
 const mainNav=()=>page.getByRole("navigation",{name:"Main navigation"});
 const mapNav=()=>page.getByRole("navigation",{name:"Map navigation"});
 const setupNav=()=>page.getByRole("navigation",{name:"Setup navigation"});
 const settings=async(fromMap=false)=>{
  await button("More",fromMap?mapNav():mainNav()).click({timeout:90000});
  await button("Settings").click();
 };
 const clock=async(target)=>{
  await page.getByLabel("Set UTC date and time").fill(new Date(target).toISOString().slice(0,16));
  await button("Set UTC time").click();
  await waitState(page,s=>s?.anchorGame===target&&s.paused===true,"paused player clock "+target);
  await page.getByText("Saved on this device",{exact:true}).waitFor();
 };
 try{
  await page.goto(new URL("index.html",url).href);
  await page.getByRole("heading",{name:"Select your airline",exact:true}).waitFor({timeout:120000});
  const blank=await primary(page);assert.ok(blank&&!blank.airlineProfile&&!blank.poeOperations);
  assert.equal(await nativeCached(page,home),false);assert.equal(await nativeCached(page,destination),false);
  // Setup has no gameplay dock. The explicit recovery/settings entry retains access to the clock.
  assert.equal(await setupNav().count(),0);assert.equal(await mainNav().count(),0);
  await button("Save & restore").click();
  await button("Simulation & diagnostics →").click();
  await button("Enable developer mode").click();
  await page.getByLabel("Set UTC date and time").waitFor();
  await clock(START);
  await button("← Airline setup").click();
  await page.getByLabel("Search by airline, code or country").fill("AMX");
  await page.getByRole("group",{name:"Airlines"}).getByRole("button",{name:/AMX ·/}).click();
  await page.getByRole("heading",{name:"Game difficulty",exact:true}).waitFor();
  await page.getByRole("button",{name:/^Sandbox Unlimited funds/}).click();
  await page.getByRole("heading",{name:"Game configuration",exact:true}).waitFor();
  await button("Choose homebase →").click();
  // Configuration opens the actual map; return via its Back to setup control to
  // the normal searchable homebase wizard, not a programmatic draft action.
  await button("Back to setup").click({timeout:120000});
  await page.getByRole("heading",{name:"Choose your homebase",exact:true}).waitFor();
  await page.getByLabel("Search airport",{exact:true}).fill("EIDW");
  await page.getByRole("button",{name:/^EIDW · DUB/}).waitFor();
  assert.equal(requests.length,0,"Unselected hub browsing fetched an operational package");assert.equal(sourceRequests.length,0,"Unselected hub browsing fetched source bytes");
  await page.getByRole("button",{name:/^EIDW · DUB/}).click();
  await page.getByText("Source downloaded and verified",{exact:true}).waitFor({timeout:90000});
  assert.equal(await button("Establish hub →").isEnabled(),false,"Unadmitted source cannot authorize a hub");
  assert.equal(requests.length,0);assert.ok(sourceRequests.some(p=>/\/EIDW(?:\/EIDW)?\.dat$/.test(p)));
  assert.equal(await setupNav().count(),0);assert.equal(await mainNav().count(),0);
  assert.equal((await primary(page)).airlineDraft.step,"homebase");
  stage("dub-source-verified",{admitted:false,sourceRequests:[...sourceRequests]});
  await button("← Back").click();
  await page.getByLabel("Search airport",{exact:true}).fill("MMMX");
  await page.getByRole("button",{name:/^MMMX · MEX/}).click();
  await page.getByRole("heading",{name:"Airport details",exact:true}).waitFor();
  assert.equal(await setupNav().count(),0);assert.equal(await mainNav().count(),0);
  await page.getByText("Verified native package ready",{exact:true}).waitFor({timeout:90000});
  await waitNative(page,home);
  await page.waitForFunction(()=>document.querySelector('[aria-label="X-Plane hub preparation"]')?.textContent?.includes("mapped source stands"),{},{timeout:90000});
  assert.ok(sourceRequests.some(p=>/\/MMMX(?:\/MMMX)?\.dat$/.test(p)));
  await button("Establish hub →").click();
  await page.getByRole("heading",{name:"Review your airline",exact:true}).waitFor();
  const draft=await waitState(page,s=>s?.airlineDraft?.step==="review","review draft");
  assert.equal(draft.airlineDraft.homebase.id,home.airportId);
  assert.equal(await nativeCached(page,home),true);
  assert.equal(await nativeCached(page,destination),false);
  assert.equal(await setupNav().count(),0);assert.equal(await mainNav().count(),0);
  assert.ok(requests.length>=1&&requests.every(p=>p.endsWith(home.packageSha+".json")),"Only the selected hub package may be fetched before founding");
  assert.ok(sourceRequests.length>=1&&sourceRequests.every(p=>/\/(MMMX|EIDW)(?:\/\1)?\.dat$/.test(p)),"Only explicitly selected hub sources may be fetched before founding");
  await button("Create airline →").click();
  const founded=await waitState(page,s=>s?.poeMode===true&&s.airlineProfile?.homebase?.id===home.airportId,"founded airline");
  assert.equal(founded.airlineProfile.airlineIcao,"AMX");assert.equal(founded.airlineProfile.difficulty,"sandbox");
  assert.equal(founded.airlineProfile.fleet.length,0);assert.equal(founded.airlineProfile.routes.length,0);
  await waitNative(page,home);assert.equal(await nativeCached(page,destination),false);
  await mainNav().waitFor();
  stage("founded",{revision:founded.revision,homebase:home.icao,draftDownloaded:true,setupNavigationHidden:true});
  // Normal market order and cart checkout with a real admitted stand.
  async function purchase(modelId,query,registration,standId,count){
   await button("Fleet",mainNav()).click();
   await button("Aircraft market",page.getByRole("navigation",{name:"Fleet workspace"})).click();
   await page.getByRole("searchbox",{name:"Search aircraft"}).fill(query);
   await page.locator("button[data-model-id='"+modelId+"']").click();
  await page.getByRole("combobox",{name:"Livery",exact:true}).selectOption("");
  await page.getByRole("button",{name:"Edit registrations manually",exact:true}).click();
  await page.getByLabel("Registrations (one per line)").fill(registration);
  await page.locator("summary").filter({hasText:/^Delivery ·/}).click();
  await button("Choose on map").click({timeout:90000});
  await page.getByRole("combobox",{name:"Available stands",exact:true}).selectOption(standId,{timeout:90000});
  await page.getByRole("button",{name:/^Add 1 to cart ·/}).click({timeout:90000});
  await confirmClick(page,page.getByRole("button",{name:/^Purchase all ·/}),/^Purchase all 1 aircraft/);
   const purchased=await waitState(page,s=>s?.airlineProfile?.fleet?.length===count,"purchased "+modelId);
   assert.equal(purchased.airlineProfile.fleet.at(-1).modelId,modelId);
   assert.equal(purchased.airlineProfile.fleet.at(-1).registration,registration);
   assert.equal(await nativeCached(page,destination),false);
   stage("purchased",{revision:purchased.revision,registration,modelId});
  }
  await purchase("777-300er","777-300ER","XA-TST","xp-stand/57",1);
  if(munich)await purchase("787-9","787-9","XA-TSU","xp-stand/46",2);
  await button("Flights",mainNav()).click();
  await button("Routes",page.getByRole("navigation",{name:"Flights workspace"})).click();
  await button("+ New route").click();
  await page.getByRole("searchbox",{name:"Destination airport"}).fill(destination.icao);
  await page.getByRole("button",{name:munich?/^EDDM · MUC/:/^MMMY · MTY/}).click();
  assert.equal(await nativeCached(page,destination),false,"Uncommitted route acquired airport");
  await button("Open route →").click({timeout:90000});
  const opened=await waitState(page,s=>s?.airlineProfile?.openedRoutes?.some(x=>x.origin.id===home.airportId&&x.destination.id===destination.airportId),"opened route");
  await waitNative(page,destination);
  assert.equal(opened.airlineProfile.routes.length,0);
  stage("network",{revision:opened.revision,airports:[home.icao,destination.icao],destinationDownloadedAfterOpening:true});
  async function rotation(label,number,departure,returnNumber,returnDeparture,modelId="777-300er"){
   await button(label).click({timeout:90000});
   await page.getByLabel("Outbound flight number").fill(number);
   await page.getByLabel("Outbound off-block").fill(departure);
   await button("Daily").click();
   if(munich){
    const cards=page.locator(".flight-aircraft-card");
    assert.equal(await cards.count(),2);
    for(let i=0;i<await cards.count();i++){
     const card=cards.nth(i),want=(await card.innerText()).includes(modelId==="777-300er"?"777-300ER":"787-9");
     if((await card.getAttribute("aria-pressed")==="true")!==want)await card.click();
    }
    for(const day of ["Tue","Wed","Thu","Fri","Sat","Sun"]){
     const b=button(day,page.locator(".schedule-days"));
     await b.click();
    }
   }
   await page.getByText("Change return flight",{exact:true}).click();
   await page.getByLabel("Return flight number").fill(returnNumber);
   await page.getByLabel("Return off-block").fill(returnDeparture);
   await page.getByText("Advanced flight settings",{exact:true}).click();
   await page.getByLabel("Outbound block minutes").fill(munich?"840":"95");
   await page.getByLabel("Return block minutes").fill(munich?"840":"95");
   await button("Create rotation").click({timeout:90000});
   await waitState(page,s=>s?.airlineProfile?.routes?.some(x=>x.flightNumber===number)&&s.airlineProfile.routes.some(x=>x.flightNumber===returnNumber),"saved rotation "+number);
  }
  if(munich){await rotation("Manual flight setup","101","10:30","102","05:00","777-300er");await rotation("+ New flight","103","12:30","104","07:00","787-9");}
  else{await rotation("Manual flight setup","101","05:00","102","09:00");await rotation("+ New flight","103","13:00","104","17:00");}
  const planned=await primary(page);
  assert.equal(planned.airlineProfile.routes.length,4);
  for(const [number,departure,from,to] of (munich?[["101","10:30",home,destination],["102","05:00",destination,home],["103","12:30",home,destination],["104","07:00",destination,home]]:[["101","05:00",home,destination],["102","09:00",destination,home],["103","13:00",home,destination],["104","17:00",destination,home]])){
   const route=planned.airlineProfile.routes.find(r=>r.flightNumber===number);
   assert.ok(route,number);assert.deepEqual([route.origin.id,route.destination.id,route.departure,route.timeBasis,route.blockMinutes],[from.airportId,to.airportId,departure,"utc",munich?840:95]);
   assert.deepEqual(route.days,munich?[from===home?0:1]:[0,1,2,3,4,5,6]);assert.deepEqual(route.modelIds,[munich&&Number(number)>=103?"787-9":"777-300er"]);assert.equal(route.enabled,true);
  }
  stage("schedules",{revision:planned.revision,flights:4});
  await button("Today",page.getByRole("navigation",{name:"Flights workspace"})).click();
  await confirmClick(page,button("Start operations"),/^Start POE operations/);
  const started=await waitState(page,s=>s?.poeOperations?.scenario?.nativeSourceMode==="admitted-native-v1","native player operations");
  assert.equal(started.poeOperations.lifecycle.cursor,START);
  assert.equal(started.airlineProfile.dispatch,undefined);
  assert.equal(started.poeOperations.lifecycle.tails.length,munich?2:1);
  assert.equal(started.poeOperations.lifecycle.parkedStands?.[started.poeOperations.lifecycle.tails[0].id]?.id??started.poeOperations.lifecycle.initialStands?.[started.poeOperations.lifecycle.tails[0].id]?.id,"xp-stand/57");
  stage("started",{revision:started.revision,source:started.poeOperations.scenario.nativeSourceMode,cursor:START});
  await settings();
  const recorder=page.getByRole("region",{name:"Gameplay recorder"});
  await recorder.getByLabel("Recording duration").selectOption("0");
  await button("Start recording",recorder).click();
  await recorder.getByText("Recording locally",{exact:true}).waitFor();
  await button("Simulation & diagnostics →").click();
  mapProfileTrace=await beginPlayerMapProfile(page,dir);
  await clock(END);
  await mapProfileTrace.mark("clock-saved");
  await button("Map",mainNav()).click();
  await page.locator(".full-map").waitFor({timeout:120000});
  await mapProfileTrace.mark("map-visible");
  // The recorder observes adopted player state, not just an IndexedDB write.
  // Stop profiling as soon as the first automatic checkpoint is adopted, or
  // at the bounded wall-time limit; continue the normal acceptance unchanged.
  const profileDone=page.waitForFunction(revision=>{try{return JSON.parse(localStorage.getItem("flightops-test-recorder-v1")||"null")?.lastRevision>=revision;}catch{return false;}},started.revision+2,{timeout:45000}).then(async()=>{await mapProfileTrace.mark("first-checkpoint-observed");return mapProfileTrace.stop("first-checkpoint-observed");},()=>mapProfileTrace.stop("first-checkpoint-observation-timeout"));
  profileDone.catch(e=>console.warn("Map profile:",String(e)));
  // No direct simulation calls: normal automatic checkpoint scheduler runs.
  const final=await waitState(page,s=>s?.poeOperations?.lifecycle?.cursor>=END,"normal automatic sync",360000);
  assert.equal(final.poeOperations.lifecycle.cursor,END);
  await page.waitForFunction(t=>{try{return JSON.parse(localStorage.getItem("flightops-test-recorder-v1")||"null")?.lastCursor>=t;}catch{return false;}},END,{timeout:65000});
  await settings(true);
  await button("Stop recording",recorder).click();
  await recorder.getByText("Recording stopped",{exact:true}).waitFor();
  const recording=await downloadJSON(page,button("Download recording (JSON)",recorder));
  const backup=await downloadJSON(page,button("Download backup"));
  assert.equal(backup.format,"flightops-save");assert.equal(backup.state.poeOperations.lifecycle.cursor,END);
  const runtime=backup.state.poeOperations,rows=Object.values(runtime.lifecycle.records).filter(r=>r.scheduled>=START&&r.scheduled<END);
  // Persist the actual exported player evidence before assertions, even when
  // a flight fails. No state injection or alternative simulation path.
  fs.writeFileSync(dir+"/full-player-setup-backup.json",JSON.stringify(backup));
  fs.writeFileSync(dir+"/full-player-setup-recording.json",JSON.stringify(recording));
  const evidence={cursor:runtime.lifecycle.cursor,weather:runtime.weather,preferences:runtime.scenario.profile.airportPreferences,rows:rows.map(r=>({number:r.number,scheduled:r.scheduled,aircraftId:r.aircraftId,status:r.status,actual:r.actual,reason:r.reason,activationWait:r.activationWait,arrivalStand:r.arrivalStand&&{status:r.arrivalStand.status,reason:r.arrivalStand.reason,stand:r.arrivalStand.stand?.id},preview:r.groundPreview&&{stage:r.groundPreview.stage,reason:r.groundPreview.reason,runwayEnd:r.groundPreview.runwayEnd,arrivalIntent:r.groundPreview.arrivalIntent,approach:r.groundPreview.approach&&{stage:r.groundPreview.approach.stage,runway:r.groundPreview.approach.runway?.ident},landing:r.groundPreview.landing?.plan?.ident,taxiIn:r.groundPreview.taxiIn?.limit?.kind,pose:r.groundPreview.pose}})),tails:runtime.lifecycle.tails.map(t=>({id:t.id,modelId:t.modelId,phase:t.phase,airportId:t.airportId,flightKey:t.flightKey})),parked:Object.fromEntries(Object.entries(runtime.lifecycle.parkedStands??{}).map(([id,s])=>[id,s.id]))};
  progress.flightEvidence=evidence;save();
  console.log("PLAYER ACTUAL FLIGHT EVIDENCE",JSON.stringify(evidence));
  assert.equal(rows.length,4);
  for(const row of rows){
   const a=row.actual;assert.ok([a.OUT,a.OFF,a.ON,a.IN].every(Number.isSafeInteger),"Incomplete actual OOOI: "+row.number);
   assert.ok(a.OUT<=a.OFF&&a.OFF<=a.ON&&a.ON<=a.IN&&a.IN<=END);
   const modelId=runtime.scenario.profile.fleet.find(a=>a.id===row.aircraftId)?.modelId;
   const expect=row.destinationId===home.airportId?[modelId==="787-9"?"xp-stand/46":"xp-stand/57","23L"]:munich?[modelId==="787-9"?"xp-stand/115":"xp-stand/102","08L"]:["xp-stand/69","29"];
   assert.deepEqual([row.arrivalStand?.stand?.id,row.groundPreview?.landing?.plan?.ident],expect);
   const observed=recording.flights.find(f=>f.routeId===row.routeId&&f.scheduled===row.scheduled);
   assert.ok(observed,"Completed duty missing from actual recording");assert.deepEqual(observed.actual,a);
   assert.ok(row.settlement,"Actual arrival did not settle flight");
  }
  assert.ok(runtime.lifecycle.tails.every(t=>t.airportId===home.airportId));
  if(munich)for(const modelId of ["777-300er","787-9"]){const tail=runtime.scenario.profile.fleet.find(a=>a.modelId===modelId),legs=rows.filter(r=>r.aircraftId===tail.id);assert.equal(legs.length,2);assert.ok(legs.some(r=>r.destinationId===home.airportId)&&legs.some(r=>r.destinationId===destination.airportId));}
  progress.actualTaxiPaths=verifyActualTaxiPaths(backup,dir);
  assert.equal(recording.engine,"POE");assert.equal(recording.active,false);assert.equal(recording.lastCursor,END);
  assert.ok(recording.samples.some(s=>s.simulation?.mode==="worker"&&s.source==="admitted-native-v1"));
  const maxRecordedSlices=Math.max(0,...recording.samples.map(s=>s.simulation?.checkpointCounts?.["poe-replay-slices"]??0));
  const checkpointRevisions=final.revision-started.revision-1; // one player clock action; all other revisions are automatic sync
  assert.ok(maxRecordedSlices>1&&maxRecordedSlices<=4,"Player recorder did not observe a committed multi-hour batch");
  assert.ok(checkpointRevisions>0&&checkpointRevisions<(munich?48:24),"Actual player UI did not reduce 24 hourly checkpoint commits");
  progress.adaptive={checkpointRevisions,maxRecordedSlices,hourlyReference:munich?48:24};
  await button("Simulation & diagnostics →").click();
  await page.getByText("Performance diagnostics",{exact:true}).click();
  const performanceReport=await downloadJSON(page,button("Export performance diagnostics"));
  assert.equal(performanceReport.movementBreakdown,1);
  assert.ok(performanceReport.simulation.lastCheckpointCounts["poe-movement-ticks"]>0);
  assert.ok(performanceReport.simulation.lastCheckpointCounts["poe-movement-simulated-seconds"]>=performanceReport.simulation.lastCheckpointCounts["poe-movement-ticks"]);
  for(const phase of ["ground-prepare","ground-move","center-control","departure","center","approach","landing","tower-finish","ground-recovery"]){
   const t=performanceReport.timings["poe-phase-"+phase];assert.ok(t?.samples>0&&Number.isFinite(t.last), "Missing actual movement phase "+phase);
  }
  fs.writeFileSync(dir+"/full-player-performance.json",JSON.stringify(performanceReport,null,2));
  // Real automatic player commits, not a harness or fixture write. The
  // paired snapshot must be from the same attempt, not unrelated percentiles.
  const storage=performanceReport.storageCheckpoints;
  assert.equal(storage.schema,1);
  assert.equal(storage.committed,checkpointRevisions);
  assert.ok(storage.attempts>=storage.committed);
  assert.equal(storage.last.outcome,"committed");
  assert.equal(storage.last.committedRevision,final.revision);
  assert.equal(storage.last.expectedRevision+1,storage.last.committedRevision);
  assert.equal(storage.last.mode,"worker");
  for(const name of ["totalMs","readyMs","requestPostMs","workerMs"]){
   assert.ok(Number.isFinite(storage.last[name])&&storage.last[name]>=0,"Missing paired storage phase "+name);
  }
  // Cross-context timestamps may be unavailable or quantized in a browser;
  // never infer a negative transfer delay.
  for(const name of ["requestTransitMs","replyTransitMs"])if(name in storage.last)assert.ok(Number.isFinite(storage.last[name])&&storage.last[name]>=0);
  assert.ok(storage.slowest.totalMs>=storage.last.totalMs);
  assert.ok(performanceReport.timings["storage-cold-ready-wait"]?.samples>=1);
  progress.storageCheckpoints=storage;
  try{const profile=await profileDone;progress.mapStartProfile=profile;}catch(e){progress.mapStartProfile={status:"unavailable",error:String(e)};}
  progress.movementBreakdown=true;
  // Normal player actions on the production map, after the measured sync.
  await button("Map",mainNav()).click();await button("Hub").click();
  const onlineMap=page.locator(".map-visible .flightops-map-host");
  if(await onlineMap.waitFor({state:"visible",timeout:45000}).then(()=>true,()=>false)){
   await page.locator(".map-visible .airport-map-pin.homebase").click({timeout:60000});
   await button("Zoom to airport").click();
   await page.waitForFunction(()=>{const e=document.querySelector(".map-visible .flightops-map-host");return Number(e?.getAttribute("data-xplane-runways"))===2&&Number(e?.getAttribute("data-xplane-taxiways"))>2000&&Number(e?.getAttribute("data-xplane-pavement"))>0;},{},{timeout:90000});
   progress.xplaneMap=await onlineMap.evaluate(e=>({status:"source-layers-loaded",runways:Number(e.dataset.xplaneRunways),taxiwaysAndMarkings:Number(e.dataset.xplaneTaxiways),pavement:Number(e.dataset.xplanePavement)}));
   await button("Layers").click();const runway=page.getByLabel("X-Plane runways"),taxi=page.getByLabel("X-Plane taxiways & pavement");
   await runway.uncheck();await taxi.uncheck();await page.waitForFunction(()=>{const e=document.querySelector(".map-visible .flightops-map-host");return e?.dataset.xplaneRunwaysVisible==="false"&&e.dataset.xplaneTaxiwaysVisible==="false";});
   await runway.check();await taxi.check();await page.waitForFunction(()=>{const e=document.querySelector(".map-visible .flightops-map-host");return e?.dataset.xplaneRunwaysVisible==="true"&&e.dataset.xplaneTaxiwaysVisible==="true";});
   await button("Close layers").click();await page.screenshot({path:dir+"/full-player-setup-xplane-map.png"});progress.xplaneMap.layerToggles=true;
  }else progress.xplaneMap={status:"unverified",reason:"Online provider unavailable; offline map is overview only"};
  progress.xplaneMap.sourceRequests=sourceRequests;save();
  await settings(true);
  assert.ok(requests.some(p=>p.endsWith(home.packageSha+".json")));
  assert.ok(requests.some(p=>p.endsWith(destination.packageSha+".json")));
  if(munich){
   const requestsBeforeReload=requests.length;
   await page.reload();
   // A founded airline opens the world map on startup. The transient
   // "Saved on this device" notice belongs to manual actions, not loadState.
   await page.locator(".full-map").waitFor({timeout:120000});
   await mapNav().waitFor({timeout:120000});
   await settings(true);
   await page.getByText("Storage & recovery",{exact:true}).click();
   await page.getByText("Save revision "+backup.state.revision+" · Local storage ready",{exact:true}).waitFor({timeout:120000});
   // The normal backup export reconstructs archived records as well as the
   // active checkpoint. Comparing the physical primary alone can omit history.
   const reopened=await downloadJSON(page,button("Download backup"));
   fs.writeFileSync(dir+"/full-player-setup-reloaded-backup.json",JSON.stringify(reopened));
   assert.equal(reopened.format,"flightops-save");
   assert.equal(reopened.state.revision,backup.state.revision);
   assert.equal(reopened.state.paused,true);
   assert.equal(reopened.state.anchorGame,END);
   assert.deepEqual(reopened.state.poeOperations,backup.state.poeOperations);
   assert.deepEqual(reopened.state.airlineProfile,backup.state.airlineProfile);
   assert.equal(await nativeCached(page,home),true);
   assert.equal(await nativeCached(page,destination),true);
   assert.equal(requests.length,requestsBeforeReload,"Reload unexpectedly fetched native packages again");
   progress.reloadVerified=true;
   save();
  }
  assert.deepEqual(errors,[]);
  fs.writeFileSync(dir+"/full-player-setup-backup.json",JSON.stringify(backup));
  fs.writeFileSync(dir+"/full-player-setup-recording.json",JSON.stringify(recording));
  stage("completed",{revision:backup.state.revision,completedFlights:rows.length,samples:recording.samples.length,cursor:runtime.lifecycle.cursor});
  progress.status="completed";progress.packageRequests=requests;save();
  return {allSetupThroughUI:true,actualAutomaticSync:true,completedFlights:rows.length,adaptive:progress.adaptive,source:runtime.scenario.nativeSourceMode,stages:stages.map(s=>s.name),revision:backup.state.revision};
 }catch(e){progress.status="failed";progress.error=String(e?.stack||e);progress.packageRequests=requests;progress.pageErrors=errors;save();await page.screenshot({path:dir+"/full-player-setup-failure.png",fullPage:true}).catch(()=>{});throw e;}
 finally{if(mapProfileTrace)await mapProfileTrace.stop("player-run-finished").catch(e=>console.warn("Map profile:",String(e)));await context.close();}
}

const browser=await chromium.launch({headless:true});
try{
 const evidence=await verifyFullPlayerSetup(browser,"http://127.0.0.1:4173/index.html","xp-activation-candidates");
 console.log("FULL PLAYER SETUP RESULT",JSON.stringify(evidence));
}finally{await browser.close();}
