import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {preview} from "vite";
import {createState} from "../src/clockCore.js";
const server=await preview({preview:{host:"127.0.0.1",port:4175,strictPort:true}});
const origin="http://127.0.0.1:4175";
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"allow",hasTouch:true});
   const page=await context.newPage();page.setDefaultTimeout(45000);
   // Independent reader first: must not create a save on a new browser.
   await page.goto(origin+"/repair.html");
   await page.getByText(/Kein bestehender Spielstand/).waitFor();
   assert.equal(await page.getByRole("button",{name:"Spielstand als JSON sichern"}).isEnabled(),false);
   const seed=createState(Date.now());
   await page.evaluate(state=>new Promise((resolve,reject)=>{const r=indexedDB.open("flightops-local",1);r.onupgradeneeded=()=>r.result.createObjectStore("saves");r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction("saves","readwrite");tx.objectStore("saves").put({schema:1,state,history:[]},"primary");tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};}),seed);
   await page.getByRole("button",{name:"Lokalen Spielstand erneut prüfen"}).click();
   await page.getByText(/Spielstand lesbar/).waitFor();
   assert.ok(await page.getByRole("button",{name:"Spielstand als JSON sichern"}).isEnabled());
   // Block the main application module. Its shell must remain usable.
   await page.route(/\/assets\/main-.*\.js(?:\?.*)?$/,r=>r.abort());
   await page.goto(origin+"/");
   await page.locator("#startup-status").filter({hasText:/Application module failed|Startup error|Startup failed/}).waitFor();
   await page.getByRole("link",{name:"Independent recovery"}).click();
   await page.getByText(/Spielstand lesbar/).waitFor();
   await page.unroute(/\/assets\/main-.*\.js(?:\?.*)?$/);
   await page.goto(origin+"/?recovery=1");
   await page.getByRole("heading",{name:"FlightOps recovery mode"}).waitFor();
   await page.getByText(/^Local save loaded: revision /).waitFor();
   console.log(engine.name()+" independent reader, module failure shell and normal bundle recovery passed");
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.httpServer.close(r));}
