// Real browser regression for the published React application, not an engine mock.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {chromium} from "playwright";
import {preview} from "vite";
import {createState,transition} from "../src/clockCore.js";
import {validateState} from "../src/storage.js";
import {unpackAirport} from "../src/airportData.js";
const at=Date.UTC(2026,11,14,6),catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8"));
const homebase={...unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDM"))),zone:"Europe/Berlin"};
let seed=createState(at);
for(const a of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])seed=transition(seed,a,at);
seed=transition(seed,{type:"configureGame",settings:seed.airlineDraft.settings,reputation:seed.airlineDraft.reputation},at);
seed=transition(seed,{type:"selectDraftHomebase",homebase},at);
seed=transition(seed,{type:"foundAirline"},at);
seed=transition(seed,{type:"selectPoeEngine",enabled:true,confirmed:true},at);
seed=validateState(transition(seed,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-TEST",liveryId:null},at));
const destination={...unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDS"))),zone:"Europe/Berlin"};
seed=validateState(transition(seed,{type:"saveSchedule",route:{origin:homebase,destination,flightNumber:"9000",departure:"09:00",timeBasis:"utc",days:[0,1,2,3,4,5,6],modelIds:["a320neo"],blockMinutes:60,enabled:true}},at));
const server=await preview({preview:{host:"127.0.0.1",port:4173,strictPort:true}});
let browser;
try{
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:"block"});
 await context.addInitScript(()=>Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true}));
 const page=await context.newPage();page.setDefaultTimeout(45000);
 await page.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4173")?route.continue():route.abort());
 await page.route("**/__seed",route=>route.fulfill({contentType:"text/html",body:"<!doctype html><title>Seed local test save</title>"}));
 await page.goto("http://127.0.0.1:4173/__seed");
 await page.evaluate(state=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("flightops-local",1);
  req.onupgradeneeded=()=>req.result.createObjectStore("saves");
  req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction("saves","readwrite");tx.objectStore("saves").put({schema:1,state,history:[]},"primary");tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
 }),seed);
 // Actual compiled storage worker, isolated fixture and revision lease.
 const asset=readdirSync("dist/assets").find(n=>/^checkpointStorageWorker-.*\.js$/.test(n));assert.ok(asset);
 const next=validateState({...seed,revision:seed.revision+1});
 const committed=await page.evaluate(async({asset,state,revision})=>new Promise((resolve,reject)=>{
  const w=new Worker("/assets/"+asset,{type:"module"}),timer=setTimeout(()=>{w.terminate();reject(Error("Checkpoint worker test timeout"));},20000);let first;
  w.onerror=e=>{clearTimeout(timer);w.terminate();reject(Error(e.message));};
  w.onmessage=({data:m})=>{if(m.ready)w.postMessage({type:"commit",id:1,state,revision});else if(m.id===1){first=m;w.postMessage({type:"commit",id:2,state,revision});}else if(m.id===2){clearTimeout(timer);w.terminate();resolve({first,stale:m});}};
 }),{asset,state:next,revision:seed.revision});
 assert.equal(committed.first.ok,true,committed.first.error);assert.deepEqual(committed.first.state,next);assert.equal(committed.stale.ok,false);assert.match(committed.stale.error,/Save changed/);
 await page.evaluate(state=>new Promise((resolve,reject)=>{const r=indexedDB.open("flightops-local",1);r.onsuccess=()=>{const db=r.result,tx=db.transaction("saves","readwrite"),store=tx.objectStore("saves"),get=store.get("primary");get.onsuccess=()=>{if(get.result.state.revision!==state.revision+1){tx.abort();return;}store.put({schema:1,state,history:[]},"primary");};tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(Error("Worker commit not durable"));};};r.onerror=()=>reject(r.error);}),seed);
 console.log("CHECKPOINT STORAGE WORKER: durable commit, stale revision rejection");
 // Store identical real padded PNGs under CRJ900 and unchanged Airbus
 // keys. The application must crop only CRJ900, without rewriting storage.
 await page.evaluate(async()=>{
  const canvas=document.createElement("canvas");canvas.width=120;canvas.height=120;
  const ctx=canvas.getContext("2d");ctx.fillStyle="#ffd400";ctx.fillRect(30,10,60,100);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  await new Promise((resolve,reject)=>{const req=indexedDB.open("flightops-livery-images",1);
   req.onupgradeneeded=()=>req.result.createObjectStore("images");req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{const db=req.result,tx=db.transaction("images","readwrite");for(const icao of ["CRJ9","A20N"])tx.objectStore("images").put(blob,"aircraft-icons/"+icao+".png");tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  });
 });
 await page.goto("http://127.0.0.1:4173/");
 await page.locator(".startup-screen").waitFor({state:"detached"});
 const nav=page.locator(".compact-nav"),fleet=nav.getByRole("button",{name:"Fleet",exact:true});
 await page.locator(".floating-dock").getByRole("button",{name:"Fleet",exact:true}).click();
 await page.getByRole("button",{name:"Aircraft market",exact:true}).click();
 const list=page.locator(".market-list-view"),detail=page.locator(".market-detail-view"),wizard=page.locator(".order-wizard");
 const noOrder=async()=>{await wizard.waitFor({state:"detached"});await detail.waitFor({state:"detached"});};
 for(const [model,icao,w,h] of [["crj-900","CRJ9",60,100],["a320neo","A20N",120,120]]){
  await list.getByRole("searchbox",{name:"Search aircraft"}).fill(icao);
  await list.locator('[data-model-id="'+model+'"]').click();
  await detail.locator(".market-technical summary").click();
  const icon=detail.locator('img[alt="'+icao+' map symbol"]');
  await icon.waitFor();
  await page.waitForFunction(({icao,w,h})=>{const img=document.querySelector('.market-technical img[alt="'+icao+' map symbol"]');return img?.complete&&img.naturalWidth===w&&img.naturalHeight===h;},{icao,w,h});
  await detail.getByRole("button",{name:"← Aircraft market",exact:true}).click();
  await noOrder();await list.waitFor();
 }
 const originalSize=await page.evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.open("flightops-livery-images",1);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,r=db.transaction("images").objectStore("images").get("aircraft-icons/CRJ9.png");r.onerror=()=>reject(r.error);r.onsuccess=async()=>{try{const bytes=await r.result.arrayBuffer(),v=new DataView(bytes);resolve([v.getUint32(16),v.getUint32(20)]);}catch(e){reject(e);}finally{db.close();}};};}));
 assert.deepEqual(originalSize,[120,120]);
 console.log("CRJ900 BROWSER ACCEPTANCE: transparent padding removed only for CRJ9; original stored PNG and A320neo unchanged.");
 const selectJumbo=async()=>{
  await list.waitFor();await page.getByRole("button",{name:/^Boeing\s/}).click();
  const family=list.locator("details.aircraft-family").filter({has:page.getByText("747 Family",{exact:true})});
  if(!(await family.getAttribute("open")!==null))await family.locator("summary").click();
  assert.deepEqual(await family.locator("[data-model-id]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("data-model-id"))),["747-100","747-200","747sp","747-300","747-400","747-8"]);
  await family.locator('[data-model-id="747-100"]').click();await wizard.waitFor();await list.waitFor({state:"detached"});assert.equal(await wizard.count(),1);
 };
 await selectJumbo();await page.getByRole("button",{name:"Aircraft market",exact:true}).click();await noOrder();await list.waitFor();
 await selectJumbo();await wizard.getByRole("button",{name:"Configure cabin →",exact:true}).click();await wizard.getByRole("heading",{name:"Cabin configuration",exact:true}).first().waitFor();
 await wizard.getByRole("button",{name:"× Cancel order",exact:true}).click();await noOrder();await list.waitFor();
 await selectJumbo();await wizard.getByRole("button",{name:"Configure cabin →",exact:true}).click();await wizard.getByRole("button",{name:"Review order →",exact:true}).click();await wizard.getByRole("heading",{name:"Review & delivery",exact:true}).waitFor();await wizard.getByRole("button",{name:"Cancel order · back to market",exact:true}).click();await noOrder();
 await selectJumbo();await page.getByRole("button",{name:"My fleet",exact:true}).click();await noOrder();await page.locator(".fleet-overview").waitFor();
 await page.getByRole("button",{name:"Aircraft market",exact:true}).click();await selectJumbo();await nav.getByRole("button",{name:"More",exact:true}).click();await noOrder();await page.locator(".more-menu").waitFor();
 await page.getByRole("searchbox",{name:"Search management menu",exact:true}).fill("Finance");
 await page.locator(".more-menu").getByRole("button",{name:/^Finance/}).waitFor();
 assert.equal(await page.locator(".more-menu").getByRole("button",{name:/^Ground Movements/}).count(),0);
 await page.getByRole("button",{name:"Clear search",exact:true}).click();
 await fleet.click();await page.getByRole("button",{name:"Aircraft market",exact:true}).click();await list.waitFor();await noOrder();
 // Finance must render even before POE has started.
 await nav.getByRole("button",{name:"More",exact:true}).click();
 await page.locator(".more-menu").getByRole("button",{name:/^Ground Movements/}).click();
 await page.locator(".ground-movements-page").getByRole("heading",{name:"Ground Movements",exact:true}).waitFor();
 await page.getByText(seed.airlineProfile.dispatch?"Stand transfers are available on the normal map.":"Start airline operations first.",{exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Request ground tow",exact:true}).count(),0);
 const tugNames=["schopf_f59.png","tld_tpx_100_e.png","gs_td400.png","jbt_b1200.png"];
 // Asymmetric, landscape PNG: right-hand nose must end up at the top
 // after transparent-padding crop and a quarter turn, without resampling.
 const png=Buffer.from(await page.evaluate(()=>{
  const c=document.createElement("canvas");c.width=140;c.height=100;
  const x=c.getContext("2d");x.fillStyle="#ffd400";x.fillRect(20,30,100,40);
  x.fillStyle="#ff0000";x.fillRect(110,30,10,40);
  return c.toDataURL("image/png").split(",")[1];
 }),"base64");
 const locals=[],centrals=[];let offset=0;
 for(const filename of tugNames){
  const n=Buffer.from(filename),h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt32LE(png.length,18);h.writeUInt32LE(png.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(png.length,20);c.writeUInt32LE(png.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  locals.push(h,n,png);centrals.push(c,n);offset+=h.length+n.length+png.length;
 }
 const directory=Buffer.concat(centrals),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(tugNames.length,8);end.writeUInt16LE(tugNames.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 const assets=page.locator(".ground-vehicle-assets");
 await assets.getByText("Ground Vehicles · 0/4 local icons",{exact:true}).click();
 await assets.getByLabel("Import ground vehicle icons ZIP").setInputFiles({name:"tugs.zip",mimeType:"application/zip",buffer:Buffer.concat([...locals,directory,end])});
 await assets.getByText("4 ground vehicle icons imported for offline use.",{exact:true}).waitFor();
 await assets.getByText("Ground Vehicles · 4/4 local icons",{exact:true}).waitFor();
 await nav.getByRole("button",{name:"More",exact:true}).click();
 await page.locator(".more-menu").getByRole("button",{name:/^Ground Movements/}).click();
 await assets.getByText("Ground Vehicles · 4/4 local icons",{exact:true}).click();
 await assets.locator("img").nth(3).waitFor();
 await page.waitForFunction(()=>{const images=[...document.querySelectorAll(".ground-vehicle-assets img")];return images.length===4&&images.every(img=>img.complete&&img.naturalWidth>0);});
 assert.equal(await assets.locator("img").count(),4);
 const orientations=await assets.locator("img").evaluateAll(images=>images.map(img=>{
  const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;
  const x=c.getContext("2d");x.drawImage(img,0,0);
  return {w:c.width,h:c.height,nose:[...x.getImageData(20,4,1,1).data],rear:[...x.getImageData(20,95,1,1).data],fit:getComputedStyle(img).objectFit};
 }));
 for(const o of orientations)assert.deepEqual(o,{w:40,h:100,nose:[255,0,0,255],rear:[255,212,0,255],fit:"contain"});
 const storedTug=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("flightops-livery-images",1);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,r=db.transaction("images").objectStore("images").get("ground-vehicle-icons/tld_tpx_100_e.png");r.onerror=()=>reject(r.error);r.onsuccess=async()=>{try{const v=new DataView(await r.result.arrayBuffer());resolve([v.getUint32(16),v.getUint32(20)]);}catch(e){reject(e);}finally{db.close();}};};
 }));
 assert.deepEqual(storedTug,[140,100]);
 const layers=await page.evaluate(()=>{
 const a=document.createElement("div"),g=document.createElement("div"),oa=document.createElement("div"),og=document.createElement("div");
 a.className="maplibregl-marker dispatch-marker-inner";g.className="maplibregl-marker ground-vehicle-marker";oa.className="dispatch-map-pin";og.className="offline-ground-vehicle-marker";
 document.body.append(a,g,oa,og);
 const z=[a,g,oa,og].map(e=>Number(getComputedStyle(e).zIndex));for(const e of [a,g,oa,og])e.remove();return z;
 });
 assert.ok(layers[0]>layers[1]&&layers[2]>layers[3],"Aircraft must visually cover tug in vector and offline maps");
 console.log("GROUND VEHICLE BROWSER ACCEPTANCE: four landscape tug PNGs normalized to nose-up, proportions preserved, originals unchanged and retained after navigation; aircraft layer above tug.");
 await nav.getByRole("button",{name:"Map",exact:true}).click();
 await page.getByRole("button",{name:"New route",exact:true}).click();
 await page.getByRole("heading",{name:"Open route",exact:true}).waitFor();
 await nav.getByRole("button",{name:"Map",exact:true}).click();
 await page.getByRole("button",{name:"Layers",exact:true}).click();
 const groundLayer=page.getByRole("checkbox",{name:"Ground vehicles",exact:true});
 assert.equal(await groundLayer.isChecked(),true);
 await groundLayer.uncheck();assert.equal(await groundLayer.isChecked(),false);
 await groundLayer.check();assert.equal(await groundLayer.isChecked(),true);
 await page.getByRole("button",{name:"Close layers",exact:true}).click();
 await page.locator(".floating-dock").getByRole("button",{name:"More",exact:true}).click();
 await page.locator(".more-menu").getByRole("button",{name:/^Ground Movements/}).click();
 await nav.getByRole("button",{name:"More",exact:true}).click();
 await page.locator(".more-menu").getByRole("button",{name:/^Finance/}).click();
 await page.getByRole("heading",{name:"Financial overview"}).waitFor();
 await page.getByLabel("Operating ledger status",{exact:true}).waitFor();
 await page.getByText(/Legacy operations · no operating ledger|POE selected · operations not started/).waitFor();
 await page.getByText("No active POE operating ledger",{exact:false}).waitFor();
 await nav.getByRole("button",{name:"Flights",exact:true}).click();
 await page.getByRole("button",{name:"Network",exact:true}).click();
 const airportRow=page.locator(".network-airport-compact").first();await airportRow.waitFor();
 assert.equal(await airportRow.locator("details").getAttribute("open"),null);
 await airportRow.getByText("Ground & data",{exact:true}).click();
 await airportRow.getByRole("button",{name:"Taxi-out →",exact:true}).waitFor();
 await page.getByRole("button",{name:"Routes",exact:true}).click();
 await page.locator(".route-overview-card").first().click();
 assert.equal(await page.locator(".fare-sliders").count(),0);
 await page.getByRole("button",{name:"Demand & aircraft →",exact:true}).click();
 await page.locator(".route-planner").waitFor();
 assert.equal(await page.locator(".fare-sliders").count(),0);
 await page.getByRole("button",{name:"← Route",exact:true}).click();
 await page.getByRole("button",{name:"+ New flight",exact:true}).click();
 await page.getByRole("heading",{name:"Gate compatibility",exact:true}).waitFor();
 await page.getByRole("button",{name:"Continue to flight numbers →",exact:true}).click();
 await page.getByRole("button",{name:"Choose aircraft →",exact:true}).click();
 await page.locator(".flight-aircraft-card").first().waitFor();
 await page.locator(".flight-aircraft-card").first().getByRole("button",{name:/View .* aircraft & calendars/}).click();
 await page.locator(".flight-aircraft-tail").first().getByRole("button",{name:"Calendar →",exact:true}).click();
 await page.getByRole("heading",{name:"Aircraft week · UTC",exact:true}).waitFor();
 await page.getByRole("button",{name:"← Flight editor",exact:true}).click();
 await page.getByRole("button",{name:"Continue →",exact:true}).click();
 await page.getByText("Weekly schedule preview",{exact:true}).waitFor();
 await page.getByRole("button",{name:"← Back",exact:true}).click();
 await page.getByRole("button",{name:"← Back",exact:true}).click();
 await page.getByRole("button",{name:"← Back",exact:true}).click();
 await page.getByRole("button",{name:"← Back",exact:true}).click();
 await page.getByRole("button",{name:"← Flights",exact:true}).click();
 await page.locator(".rotation-management-card").first().getByRole("button",{name:"Ticket prices →",exact:true}).click();
 await page.getByText("Weekly price forecast",{exact:true}).waitFor();
 for(const k of ["economy","premium","business","first"])await page.getByRole("slider",{name:k+" ticket price",exact:true}).waitFor();
 assert.equal(await page.locator(".fare-unavailable").count(),3);
 await page.getByRole("spinbutton",{name:"business exact fare in USD",exact:true}).fill("333");
 await page.getByText("Unsaved changes · 1 cabin class(es)",{exact:true}).waitFor();
 await page.locator(".rotation-management-detail").getByRole("button",{name:"Flight plan",exact:true}).click();
 await page.getByRole("button",{name:"Manage / Prices",exact:true}).click();
 assert.equal(await page.getByRole("spinbutton",{name:"business exact fare in USD",exact:true}).inputValue(),"333");
 page.once("dialog",d=>d.accept());
 await page.getByRole("button",{name:"Save prices · LH9000",exact:true}).click();
 await page.getByText("Prices saved for future eligible flights.",{exact:true}).waitFor();
 // Confirm all abandoned orders left the isolated persisted fleet untouched.
 const saved=await page.evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.open("flightops-local",1);req.onsuccess=()=>{const db=req.result,r=db.transaction("saves").objectStore("saves").get("primary");r.onsuccess=()=>{db.close();resolve(r.result.state.airlineProfile);};r.onerror=()=>reject(r.error);};req.onerror=()=>reject(req.error);}));
 assert.deepEqual(saved.fleet.map(a=>[a.id,a.registration,a.modelId]),seed.airlineProfile.fleet.map(a=>[a.id,a.registration,a.modelId]));assert.equal(saved.balance,seed.airlineProfile.balance);assert.equal(saved.routes[0].fares.business,333);
 console.log("MARKET BROWSER ACCEPTANCE: exclusive list/detail, same-tab reset, cabin and delivery cancel, cross-page exit, unchanged fleet, 747 order, Finance, compact airports and single fare editor passed.");
}finally{await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve));}
