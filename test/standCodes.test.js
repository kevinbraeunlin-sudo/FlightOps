import test from "node:test";import assert from "node:assert/strict";
import {aircraftCode,standCapacity,normalizeStandRef,normalizePackStandCapacities,applyStandCodeOverrides,standCapacityCoverage} from "../src/standCodes.js";
import {suitable,standCatalog,validateStand} from "../src/gatePlanning.js";
import {changeAirportPreference} from "../src/airportPreferences.js";
const a321={wingspanM:35.8,icao:"A21N"},a350={wingspanM:64.75,icao:"A359"},a380={wingspanM:79.75,icao:"A388"};
const s=(airport,ref,span=null,entry=null)=>({id:"way/1",label:ref,remote:false,...standCapacity(airport,ref,span,entry)});
test("global strict code limits, unknown capacity only provisional for test widebodies",()=>{assert.equal(aircraftCode(36),"D");assert.equal(aircraftCode(65),"F");assert.equal(aircraftCode(80),null);assert.equal(suitable(s("LFPG","10",null,{code:"C"}),a321),true);assert.equal(suitable(s("LFPG","10",null,{code:"C"}),a350,true),false);assert.equal(suitable(s("EDDS","09A"),a350),true);assert.equal(suitable(s("EDDS","9A"),a380,true),false);assert.equal(suitable(s("EDDF","UNKNOWN"),a380),false);assert.equal(suitable(s("EDDF","UNKNOWN"),a380,true),true);assert.equal(suitable(s("EDDS","9A",40),a350),false);});
test("references remain airport scoped and snapshots validate",()=>{assert.equal(normalizeStandRef("G 02"),"G2");assert.equal(normalizeStandRef("G15 G16A"),null);assert.equal(s("OTHER","9A").standCode,undefined);assert.deepEqual(validateStand(s("EDDS","09A")),s("EDDS","09A"));});
test("package metadata and manual override work for any airport with exact feature id",()=>{const features=[{id:"node/1",kind:"parking_position",ref:"G1",geometry:[{lat:48,lon:9}]}],entry={featureId:"node/1",code:"E",maxWingspanM:65,source:"Test source",license:"Test license"},caps=normalizePackStandCapacities([entry],features);assert.throws(()=>normalizePackStandCapacities([{...entry,featureId:"node/2"}],features));const data={airportId:5,features,standCapacities:caps},base=standCatalog(data,"ZZZZ");assert.equal(base[0].standCode,"E");assert.equal(standCapacityCoverage(base).known,1);const p=changeAirportPreference({fleet:[]},{type:"setStandCode",airportId:5,featureId:"node/1",code:"C"});const manual=standCatalog(data,"ZZZZ",p)[0];assert.equal(manual.standCode,"C");assert.equal(manual.maxWingspanM,65);assert.equal(manual.capacitySource,"manual");assert.equal(applyStandCodeOverrides(base,p,6)[0].standCode,"E");assert.equal(standCatalog(data,"ZZZZ",changeAirportPreference(p,{type:"setStandCode",airportId:5,featureId:"node/1",code:null}))[0].standCode,"E");assert.equal(suitable(manual,a350,true),false);});

test("owner-reported Frankfurt A62 and A69 accept Code E, not F; no alias inference",()=>{const a330={wingspanM:60.3,icao:"A333"};for(const ref of ["A62","A69"]){assert.equal(s("EDDF",ref).capacitySource,"owner-reported");assert.equal(suitable(s("EDDF",ref),a330),true);assert.equal(suitable(s("EDDF",ref),a380,true),false);assert.equal(suitable(s("EDDF",ref,40),a330,true),false);assert.equal(suitable(s("EDDF",ref,null,{code:"C"}),a330,true),false);}for(const ref of ["A62A","A69B","A66"])assert.equal(s("EDDF",ref).standCode,undefined);assert.equal(s("OTHER","A62").standCode,undefined);});

test("independent scenery reference uses exact EDDF feature ID, ref and location; package and numeric limits win",()=>{const a={lat:50.0463832,lon:8.5619476},b={lat:50.0473295,lon:8.5614002},c={lat:50.0463832,lon:8.5625};const f={id:"way/968749784",kind:"parking_position",ref:"A62",nodeIds:[1,3],geometry:[a,b]};const d={features:[f],airportId:1,graph:{nodes:{1:a,2:c},edges:[{from:1,to:2,kind:"taxiway"}],positions:[{featureId:f.id,connectedNodeIds:[1]}]}};const a330={wingspanM:60.3,icao:"A333"};const found=standCatalog(d,"EDDF")[0];assert.equal(found.standCode,"F");assert.equal(found.capacitySource,"scenery-reference");assert.equal(suitable(found,a330),true);assert.equal(suitable(found,a380),true);assert.equal(suitable(standCatalog({...d,graph:undefined},"EDDF")[0],a330),false);assert.equal(standCatalog({...d,features:[{...f,ref:"A62A"}]},"EDDF")[0].standCode,undefined);assert.equal(standCatalog({...d,features:[{...f,geometry:[{lat:49,lon:8}]}]},"EDDF")[0].capacitySource,"owner-reported");assert.equal(standCatalog(d,"OTHER")[0].standCode,undefined);assert.equal(suitable(standCatalog({...d,features:[{...f,maxWingspanM:40}]},"EDDF")[0],a330),false);assert.equal(standCatalog({...d,standCapacities:[{featureId:f.id,code:"C",source:"fixture"}]},"EDDF")[0].standCode,"C");});

test("class bulk editor matches wingspan classes and preserves mixed individual rules until explicit choice",async()=>{
 const {aircraftCodeMembers,commonGateSelection}=await import("../src/standCodes.js");
 const models=[{id:"c",wingspanM:35.8},{id:"e1",wingspanM:60},{id:"e2",wingspanM:64.9},{id:"f",wingspanM:65},{id:"unknown",wingspanM:null}];
 const e=aircraftCodeMembers(models,"E");
 assert.deepEqual(e.map(m=>m.id),["e1","e2"]);
 assert.deepEqual(aircraftCodeMembers(models,"F").map(m=>m.id),["f"]);
 assert.deepEqual(commonGateSelection(e,[]),{mixed:false,ids:null});
 assert.deepEqual(commonGateSelection(e,[{modelId:"e1",standIds:["way/1"]}]),{mixed:true,ids:null});
 assert.deepEqual(commonGateSelection(e,[{modelId:"e1",standIds:["way/1","way/2"]},{modelId:"e2",standIds:["way/2","way/1"]}]),{mixed:false,ids:["way/1","way/2"]});
 assert.deepEqual(commonGateSelection(e,[{modelId:"e1",standIds:[]},{modelId:"e2",standIds:[]}]),{mixed:false,ids:[]});
});

test("manual size correction updates route eligibility and reset restores original source",async()=>{
 const {gateFilterModels,gateFilterRows}=await import("../src/gatePickerFilters.js");
 const stand={id:"way/1",label:"26",standCode:"C",capacitySource:"published-pack",maxWingspanM:null,parkingVersion:2,position:{lat:1,lng:1},accessPath:[1,2]};
 const p={fleet:[]},airportId=5,models=gateFilterModels(["a350-900"]);
 const edited=changeAirportPreference(p,{type:"setStandCode",airportId,featureId:stand.id,code:"E"});
 const [corrected]=applyStandCodeOverrides([stand],edited,airportId);
 assert.equal(gateFilterRows([stand],p,airportId,models)[0].eligible,false);
 assert.equal(gateFilterRows([corrected],edited,airportId,models)[0].eligible,true);
 assert.equal(corrected.capacitySource,"manual");
 const reset=changeAirportPreference(edited,{type:"setStandCode",airportId,featureId:stand.id,code:null});
 assert.deepEqual(applyStandCodeOverrides([stand],reset,airportId),[stand]);
 assert.equal(gateFilterRows([{...corrected,maxWingspanM:40}],edited,airportId,models)[0].eligible,false);
 assert.equal(gateFilterRows([{...corrected,accessPath:[]}],edited,airportId,models)[0].eligible,false);
 assert.equal(stand.standCode,"C");
});
