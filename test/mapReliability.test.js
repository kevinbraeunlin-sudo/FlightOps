import test from "node:test";
import assert from "node:assert/strict";
import {fallbackMode,mapIsUsable,applyAirportLayers,MAP_STYLES,DEFAULT_MAP_PREFS} from "../src/osmMap.js";
test("fallback proceeds vector to raster to offline, offline goes directly to offline",()=>{assert.equal(fallbackMode("vector",true),"raster");assert.equal(fallbackMode("raster",true),"offline");assert.equal(fallbackMode("vector",false),"offline");});
test("empty or zero-size canvas is never marked ready",()=>{assert.equal(mapIsUsable(0,400,0,800,20),false);assert.equal(mapIsUsable(400,0,800,0,20),false);assert.equal(mapIsUsable(400,600,800,1200,0),false);assert.equal(mapIsUsable(400,600,800,1200,20),true);});
test("airport toggles only affect matching aeroway layers",()=>{const calls=[];const m={getStyle:()=>({layers:[{id:"aeroway-runway"},{id:"aeroway-taxiway"},{id:"road-primary"}]}),setLayoutProperty:(...a)=>calls.push(a)};assert.equal(applyAirportLayers(m,{runways:false,taxiways:true}).length,2);assert.equal(calls[0][2],"none");assert.equal(calls[1][2],"visible");assert.ok(MAP_STYLES.dark!==MAP_STYLES.light);assert.equal(DEFAULT_MAP_PREFS.mode,"vector");});
