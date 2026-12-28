// Browser acceptance of the actual player entry, not the isolated harness.
// The caller has already created a genuine saved airline via admitted player
// actions and flown 48h using the published native packages.
import assert from "node:assert/strict";
import fs from "node:fs";
async function primary(page){
 return page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("flightops-local");
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction("saves","readonly"),get=tx.objectStore("saves").get("primary");
   tx.oncomplete=()=>{db.close();resolve(get.result?.state??null);};
   tx.onabort=()=>{db.close();reject(tx.error);};
  };
 }));
}
export async function verifyPlayerRecorder(page,url,backup,dir){
 const start=backup.state.poeOperations.lifecycle.cursor,mid=start+330*60000,target=start+8*60*60000;
 // Navigate the same browser origin and use its actual persisted airline.
 await page.goto(new URL("index.html",url).href);
 const map=page.locator(".full-map");
 await map.waitFor({state:"visible",timeout:120000});
 for(const name of ["Ghost traffic","Airport data test","X-Plane preview"])assert.equal(await map.getByRole("button",{name,exact:true}).count(),0,"Removed test control still on player map: "+name);
 async function settings(){
  await page.getByRole("navigation",{name:"Map navigation"}).getByRole("button",{name:"More",exact:true}).click({timeout:120000});
  await page.getByRole("button",{name:"Settings",exact:true}).click();
 }
 await settings();
 const recorder=page.getByRole("region",{name:"Gameplay recorder"});
 await recorder.getByLabel("Recording duration").selectOption("60");
 await recorder.getByRole("button",{name:"Start recording",exact:true}).click();
 await recorder.getByText("Recording locally",{exact:true}).waitFor();
 async function advanceThroughPlayerClock(t){
  await page.getByRole("button",{name:"Simulation & diagnostics →"}).click();
  assert.equal(await page.getByText("48h operational test",{exact:true}).count(),0);
  assert.equal(await page.getByText("Development budget",{exact:true}).count(),0);
  await page.getByLabel("Set UTC date and time").fill(new Date(t).toISOString().slice(0,16));
  await page.getByRole("button",{name:"Set UTC time",exact:true}).click();
  await page.getByText("Saved on this device",{exact:true}).waitFor();
  await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Map",exact:true}).click();
  await map.waitFor({state:"visible"});
  // Only normal automatic sync advances the game after the UI time edit.
  const until=Date.now()+240000;let saved=null;
  while(Date.now()<until){
   saved=await primary(page);
   if(saved?.poeOperations?.lifecycle?.cursor>=t)break;
   await page.waitForTimeout(1000);
  }
  assert.equal(saved?.poeOperations?.lifecycle?.cursor,t,"Player auto-sync failed to reach selected time");
  await page.waitForFunction(t=>{try{return JSON.parse(localStorage.getItem("flightops-test-recorder-v1")||"null")?.lastCursor>=t;}catch{return false;}},t,{timeout:65000});
  return saved;
 }
 const airborne=await advanceThroughPlayerClock(mid);
 const flight=Object.values(airborne.poeOperations.lifecycle.records).find(f=>f.actual?.OFF!=null&&f.actual?.ON==null);
 assert.ok(flight?.groundPreview?.pose?.airborne,"Expected actual airborne player aircraft at intermediate checkpoint");
 // Use the ordinary offline map mode to avoid a dependence on third-party
 // tile availability in CI. The flight and pose still use native POE.
 await map.getByRole("button",{name:"Layers",exact:true}).click();
 const layers=map.getByRole("region",{name:"Map layers"});
 await layers.getByLabel("Map style").selectOption("offline");
 await layers.getByLabel("Airports",{exact:true}).uncheck();
 await layers.getByRole("button",{name:"World view",exact:true}).click();
 const marker=map.getByRole("region",{name:"Offline world map"}).getByRole("button",{name:"XA-TST",exact:true});
 await marker.click({timeout:30000});
 const info=map.getByRole("region",{name:"Aircraft information"});
 await info.getByText("XA-TST · B77W",{exact:true}).waitFor();
 await info.getByRole("button",{name:"Stop following",exact:true}).click();
 await info.getByRole("button",{name:"Follow aircraft",exact:true}).click();
 await info.getByRole("button",{name:"Close aircraft",exact:true}).click();
 // A reload during an active session must retain the actual recording and
 // wall-clock deadline, not silently start a new one.
 const beforeReload=await page.evaluate(()=>JSON.parse(localStorage.getItem("flightops-test-recorder-v1")));
 await page.reload();await map.waitFor({state:"visible",timeout:120000});
 await settings();await recorder.getByText("Recording locally",{exact:true}).waitFor();
 const afterReload=await page.evaluate(()=>JSON.parse(localStorage.getItem("flightops-test-recorder-v1")));
 assert.equal(afterReload.startedWall,beforeReload.startedWall);assert.equal(afterReload.deadlineWall,beforeReload.deadlineWall);
 const saved=await advanceThroughPlayerClock(target);
 await settings();
 await recorder.getByRole("button",{name:"Stop recording",exact:true}).click();
 await recorder.getByText("Recording stopped",{exact:true}).waitFor();
 const pending=page.waitForEvent("download");
 await recorder.getByRole("button",{name:"Download recording (JSON)",exact:true}).click();
 const download=await pending,report=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
 assert.equal(report.format,"flightops-gameplay-report");assert.equal(report.active,false);assert.equal(report.engine,"POE");assert.equal(report.durationMinutes,60);
 assert.equal(report.startedGame,start);assert.equal(report.lastCursor,target);
 assert.ok(report.samples.some(s=>s.source==="admitted-native-v1"&&s.revision>=backup.state.revision&&s.positions.some(p=>p.registration==="XA-TST"&&p.modelId==="777-300er")));
 assert.ok(report.samples.some(s=>s.simulation?.mode==="worker"));
 assert.ok(report.samples.some(s=>s.cursor===mid&&s.positions.some(p=>p.registration==="XA-TST"&&p.airborne)),"Intermediate real aircraft missing from recording");
 const backupPending=page.waitForEvent("download");
 await page.getByRole("button",{name:"Download backup",exact:true}).click();
 const backupDownload=await backupPending,fullSave=JSON.parse(fs.readFileSync(await backupDownload.path(),"utf8"));
 assert.equal(fullSave.format,"flightops-save");assert.equal(fullSave.state.poeOperations.lifecycle.cursor,target);
 assert.ok(fullSave.state.revision>=saved.revision);
 for(const [key,row] of Object.entries(backup.state.poeOperations.lifecycle.records)){
  if(row.actual?.IN!=null)assert.deepEqual(fullSave.state.poeOperations.lifecycle.records[key].actual,row.actual,"Historical OOOI lost across actual player reload");
 }
 const rows=report.flights.filter(f=>f.actual?.IN!=null&&f.actual.OUT>=start&&f.actual.IN<=target);
 assert.ok(rows.length>0,"No actual player-completed flight observed");
 for(const f of rows){const row=fullSave.state.poeOperations.lifecycle.records[f.routeId+":"+f.scheduled];assert.ok(row);assert.deepEqual(f.actual,row.actual);assert.equal(f.arrivalRunway,row.groundPreview.landing.plan.ident);}
 assert.equal(report.events.at(-1).type,"recording-stopped");assert.equal(report.events.at(-1).reason,"user");
 fs.writeFileSync(dir+"/player-gameplay-recording.json",JSON.stringify(report,null,2));
 return {actualMap:true,actualAircraftSelection:true,activeRecorderReload:true,actualBackupDownload:true,actualPlayerClock:true,completedFlights:rows.length,samples:report.samples.length,events:report.events.length,revision:saved.revision,cursor:target,download:download.suggestedFilename()};
}
