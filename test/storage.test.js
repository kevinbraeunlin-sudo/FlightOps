import test from "node:test";
import assert from "node:assert/strict";
import {createState,transition,gameTime} from "../src/clock.js";
import {makeExport,readExport,validateState} from "../src/storage.js";
const t=Date.UTC(2026,10,30,16),hour=3600000;
test("full backup retains event log and paused clock",()=>{let s=transition(createState(t),{type:"developer"},t);s=transition(s,{type:"advance",minutes:60},t);const r=readExport(JSON.parse(JSON.stringify(makeExport(s,t))),t+hour,10);assert.equal(r.revision,11);assert.equal(r.logs.length,3);assert.equal(gameTime(r,t+2*hour),t+hour);});
test("running clock catches up after closing and reopening",()=>{let s=transition(createState(t),{type:"developer"},t);s=transition(s,{type:"resume"},t);const r=readExport(makeExport(s,t),t+11*hour,2);assert.equal(gameTime(r,t+11*hour),t+11*hour);});
test("invalid backups are rejected",()=>{assert.throws(()=>readExport({},t,0));assert.throws(()=>validateState({...createState(t),logs:[{}]}));assert.throws(()=>validateState({...createState(t),airportZone:"Invalid/Zone"}));});
