import test from "node:test";
import assert from "node:assert/strict";
import {fallbackMode,mapIsUsable,applyAirportLayers,MAP_STYLES,DEFAULT_MAP_PREFS} from "../src/osmMap.js";
test("fallback proceeds vector to raster to offline, offline goes directly to offline",()=>{assert.equal(fallbackMode("vector",true),"raster");assert.equal(fallbackMode("raster",true),"offline");assert.equal(fallbackMode("vector",false),"offline");});
test("empty or zero-size canvas is never marked ready",()=>{assert.equal(mapIsUsable(0,400,0,800,20),false);assert.equal(mapIsUsable(400,0,800,0,20),false);assert.equal(mapIsUsable(400,600,800,1200,0),false);assert.equal(mapIsUsable(400,600,800,1200,20),true);});
test("provider taxiway outlines stay hidden with either taxiway preference in both vector styles",()=>{
 const ids=["aeroway-runway","aeroway-runway-casing","aeroway_runway","aeroway-taxiway","aeroway_taxiway","aeroway-taxilane","aeroway-area","aeroway_fill","road-primary","flightops-cached-taxiway","flightops-selected-taxi-preferred","flightops-selected-taxi-actual"];
 const calls=[];const m={getStyle:()=>({layers:ids.map(id=>({id}))}),setLayoutProperty:(...a)=>calls.push(a)};
 for(const taxiways of [true,false,true])for(const runways of [true,false]){
  calls.length=0;
  assert.equal(applyAirportLayers(m,{runways,taxiways}).length,6);
  assert.deepEqual(calls,ids.slice(0,6).map((id,i)=>[id,"visibility",i<3&&runways?"visible":"none"]));
 }
 assert.ok(MAP_STYLES.dark!==MAP_STYLES.light);assert.equal(DEFAULT_MAP_PREFS.mode,"vector");
});
