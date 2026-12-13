// Normal startup regression, no recovery route or deliberate broken module.
// Exercise a retained legacy airline save and a clean start in separate contexts.
import assert from "node:assert/strict";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {chromium,webkit} from "playwright";
import {preview} from "vite";
import {createState,transition} from "../src/clockCore.js";
import {validateState} from "../src/storage.js";
import {unpackAirport} from "../src/airportData.js";
import {startDispatch,advanceDispatch} from "../src/dispatcher.js";
const at=Date.UTC(2026,11,7),catalog=JSON.parse(readFileSync("src/generated/airports.json","utf8"));
const airport=code=>({...unpackAirport(catalog.airports.find(r=>[r[1],r[2],r[4]].includes(code))),zone:"Europe/Berlin"});
const homebase=airport("EDDM"),destination=airport("EDDS");
let seed=createState(at);
for(const a of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])seed=transition(seed,a,at);
seed=transition(seed,{type:"configureGame",settings:seed.airlineDraft.settings,reputation:seed.airlineDraft.reputation},at);
seed=transition(seed,{type:"selectDraftHomebase",homebase},at);
seed=transition(seed,{type:"foundAirline"},at);
seed=transition(seed,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-TEST",liveryId:null},at);
const route=(origin,destination,flightNumber,departure)=>({origin,destination,flightNumber,departure,timeBasis:"utc",days:[0,1,2,3,4,5,6],modelIds:["a320neo"],blockMinutes:90,enabled:true});
seed=transition(seed,{type:"saveSchedule",route:route(homebase,destination,"9100","01:10"),returnRoute:route(destination,homebase,"9101","05:10")},at);
const profile=seed.airlineProfile,cursor=at+7*3600000;
const dispatch=advanceDispatch(profile,profile.dispatch??startDispatch(profile,at),cursor,{persistAssignments:true});
seed=validateState({...seed,mode:"developer",paused:true,anchorGame:cursor,anchorReal:Date.now(),airlineProfile:{...profile,dispatch}});
const server=await preview({preview:{host:"127.0.0.1",port:4175,strictPort:true}}),origin="http://127.0.0.1:4175";
mkdirSync("startup-results",{recursive:true});
let failures=0;
try{
 for(const engine of process.argv.includes("--chromium")?[chromium]:[chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   for(const existing of [false,true]){
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:"block"});
    const page=await context.newPage(),name=engine.name()+"-"+(existing?"existing-legacy":"clean");
    const report={version:JSON.parse(readFileSync("package.json","utf8")).version,name,errors:[],console:[],failed:[],passed:false};
    page.on("pageerror",e=>report.errors.push(String(e)));
    page.on("console",m=>{if(["error","warning"].includes(m.type()))report.console.push(m.text().slice(0,2000));});
    page.on("requestfailed",r=>report.failed.push({url:r.url(),error:r.failure()?.errorText}));
    try{
     await context.addInitScript(()=>Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true}));
     await page.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
     if(existing){
      await page.route("**/__seed",r=>r.fulfill({contentType:"text/html",body:"<!doctype html><title>Seed</title>"}));
      await page.goto(origin+"/__seed");
      await page.evaluate(state=>new Promise((resolve,reject)=>{const r=indexedDB.open("flightops-local",1);r.onupgradeneeded=()=>r.result.createObjectStore("saves");r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction("saves","readwrite");tx.objectStore("saves").put({schema:1,state,history:[]},"primary");tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};}),seed);
     }
     await page.goto(origin+"/",{waitUntil:"domcontentloaded",timeout:30000});
     if(existing)await page.locator(".floating-dock").getByRole("button",{name:"Fleet",exact:true}).waitFor({timeout:45000});
     else await page.locator(".compact-header").waitFor({timeout:45000});
     await page.locator(".startup-screen").waitFor({state:"detached",timeout:45000});
     assert.equal(report.errors.length,0,report.errors.join("\n"));
     if(existing){
      await page.locator(".floating-dock").getByRole("button",{name:"Fleet",exact:true}).click();
      await page.locator(".fleet-overview").waitFor({timeout:45000});
      const saved=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open("flightops-local",1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,q=db.transaction("saves").objectStore("saves").get("primary");q.onsuccess=()=>{db.close();resolve(q.result.state.airlineProfile.fleet.map(a=>[a.id,a.registration,a.modelId]));};q.onerror=()=>reject(q.error);};}));
      assert.deepEqual(saved,seed.airlineProfile.fleet.map(a=>[a.id,a.registration,a.modelId]));
     }
     report.passed=true;
    }catch(e){failures++;report.failure=String(e);try{report.body=(await page.locator("body").innerText({timeout:3000})).slice(0,4000);await page.screenshot({path:"startup-results/"+name+".png",timeout:5000});}catch{}}
    finally{writeFileSync("startup-results/"+name+".json",JSON.stringify(report,null,2));console.log(JSON.stringify(report));await context.close();}
   }
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.httpServer.close(r));}
if(failures)process.exitCode=1;
