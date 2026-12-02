import test from "node:test";
import assert from "node:assert/strict";
import {ASSETS,prepareBranding} from "../scripts/branding.mjs";
const manifest={name:"Old",start_url:"./",scope:"./",icons:[]};
test("branding fallback is deployable without binary package",()=>{const r=prepareBranding(null,manifest);assert.equal(r.branded,false);const m=JSON.parse(r.files["manifest.webmanifest"]);assert.equal(m.scope,"../");assert.equal(m.icons[0].src,"../icon.svg");assert.ok(r.files["branding.css"].includes("../icon.svg"));});
test("incomplete or malformed package is rejected",()=>{assert.throws(()=>prepareBranding({schema:1,files:{}},manifest));assert.throws(()=>prepareBranding({schema:1,files:Object.fromEntries(ASSETS.map(n=>[n,"AAAA"]))},manifest));});
test("asset paths and PWA icon dimensions are fixed",()=>{assert.equal(ASSETS.length,6);assert.ok(ASSETS.includes("flightops-icon-180.png"));assert.ok(ASSETS.includes("flightops-icon-192.png"));assert.ok(ASSETS.includes("flightops-icon-512.png"));});
