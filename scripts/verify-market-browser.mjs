// Real browser regression for the published React application, not an engine mock.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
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
 await page.goto("http://127.0.0.1:4173/");
 await page.locator(".startup-screen").waitFor({state:"detached"});
 const nav=page.locator(".compact-nav"),fleet=nav.getByRole("button",{name:"Fleet",exact:true});
 await page.locator(".floating-dock").getByRole("button",{name:"Fleet",exact:true}).click();
 await page.getByRole("button",{name:"Aircraft market",exact:true}).click();
 const list=page.locator(".market-list-view"),detail=page.locator(".market-detail-view"),wizard=page.locator(".order-wizard");
 const noOrder=async()=>{await wizard.waitFor({state:"detached"});await detail.waitFor({state:"detached"});};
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
 await fleet.click();await page.getByRole("button",{name:"Aircraft market",exact:true}).click();await list.waitFor();await noOrder();
 // Confirm all abandoned orders left the isolated persisted fleet untouched.
 const saved=await page.evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.open("flightops-local",1);req.onsuccess=()=>{const db=req.result,r=db.transaction("saves").objectStore("saves").get("primary");r.onsuccess=()=>{db.close();resolve(r.result.state.airlineProfile);};r.onerror=()=>reject(r.error);};req.onerror=()=>reject(req.error);}));
 assert.deepEqual(saved.fleet.map(a=>[a.id,a.registration,a.modelId]),seed.airlineProfile.fleet.map(a=>[a.id,a.registration,a.modelId]));assert.equal(saved.balance,seed.airlineProfile.balance);
 console.log("MARKET BROWSER ACCEPTANCE: exclusive list/detail, same-tab reset, cabin and delivery cancel, cross-page exit, unchanged fleet and 747 variant order passed.");
}finally{await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve));}
