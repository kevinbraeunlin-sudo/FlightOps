import test from "node:test";
import assert from "node:assert/strict";
import {normalizeOSMView,DEFAULT_OSM_VIEW,airportTestView,airportPaint,TEST_AIRPORTS,OSM_STYLE} from "../src/osmMap.js";
test("online view normalization wraps longitude and bounds latitude and zoom",()=>{assert.equal(normalizeOSMView({lng:181,lat:90,zoom:30}).lng,-179);assert.equal(normalizeOSMView({lng:181,lat:90,zoom:30}).lat,85);assert.equal(normalizeOSMView({lng:181,lat:90,zoom:30}).zoom,20);assert.equal(normalizeOSMView({zoom:-1}).zoom,0);assert.equal(normalizeOSMView({lng:NaN}).lng,DEFAULT_OSM_VIEW.lng);});
test("test airport views are valid and detailed",()=>{assert.equal(TEST_AIRPORTS.length,3);for(const a of TEST_AIRPORTS){const v=airportTestView(a.icao);assert.ok(v.zoom>=15);assert.ok(Math.abs(v.lng-a.lng)<0.000001);}assert.equal(airportTestView("UNKNOWN"),null);});
test("airport colors only modify existing style layers",()=>{const calls=[];const applied=airportPaint({getLayer:id=>id==="aeroway-runway"||id==="aeroway-taxiway",setPaintProperty:(...args)=>calls.push(args)});assert.equal(applied.length,2);assert.equal(calls[0][1],"line-color");assert.equal(calls[1][2],"#c1a56b");assert.equal(airportPaint({getLayer:()=>false}).length,0);assert.ok(OSM_STYLE.startsWith("https://tiles.openfreemap.org/"));});

import {cachedTaxiwayGeoJSON,standMapLabel} from "../src/osmMap.js";
test("cached taxi centerlines exclude pavement areas, runways and invalid coordinates",()=>{
 const geometry=[{lat:52,lon:13},{lat:52.1,lon:13.1}],f={id:"way/1",kind:"taxiway",geometry};
 const g=cachedTaxiwayGeoJSON({301881:{features:[f,{...f,id:"way/2",kind:"taxilane"},{...f,area:true},{...f,kind:"runway"},{...f,geometry:[geometry[0],{lat:NaN,lon:13}]}]}});
 assert.equal(g.features.length,2);assert.deepEqual(g.features[0].geometry.coordinates,[[13,52],[13.1,52.1]]);
 assert.equal(g.features[0].properties.airportId,301881);
 assert.deepEqual(cachedTaxiwayGeoJSON(null).features,[]);
});
test("unnamed map stands do not clutter the map but occupied/reserved unnamed positions stay visible",()=>{
 assert.equal(standMapLabel({label:"way/1100859948"}),null);
 assert.equal(standMapLabel({label:"node/11388652591",reserved:1}),"?");
 assert.equal(standMapLabel({label:"01A"}),"01A");
});
