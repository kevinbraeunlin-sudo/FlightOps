import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const logo=readFileSync("public/flightops-logo-v2.webp");
test("official logo is the verified transparent WebP asset",()=>{assert.equal(logo.toString("ascii",0,4),"RIFF");assert.equal(logo.toString("ascii",8,12),"WEBP");assert.equal(logo.toString("ascii",12,16),"VP8X");assert.ok(logo[20]&0x10);assert.equal(createHash("sha1").update("blob "+logo.length+"\0").update(logo).digest("hex"),"5ee90427fe30ea93a90cbf95ff140395d963f749");});
test("HTML splash, React splash, shared header and map use the same image",()=>{const html=readFileSync("index.html","utf8"),app=readFileSync("src/main.tsx","utf8"),map=readFileSync("src/WorldMap.tsx","utf8");assert.ok(html.includes('class="startup-logo" src="./flightops-logo-v2.webp"'));assert.ok(app.includes('className="startup-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"}'));assert.ok(app.includes('className="brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"}'));assert.ok(map.includes('className="map-brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"}'));assert.ok(!app.includes("<strong>FLIGHTOPS</strong>"));assert.ok(!html.includes("branding/branding.css"));});
