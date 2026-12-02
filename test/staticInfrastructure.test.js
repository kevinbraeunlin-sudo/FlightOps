import test from "node:test";
import assert from "node:assert/strict";
import {staticAirportCode,normalizeStaticPack,normalizePackIndex,packAvailability} from "../src/staticInfrastructure.js";
const a={id:123,icao:"EDDM",ident:"EDDM",lat:48.3538,lng:11.7861,type:"large_airport"};
const p=(lat,lon)=>({lat,lon});
const raw={schema:1,code:"EDDM",license:"ODbL-1.0",bounds:[48.29,11.68,48.42,11.90],elements:[{type:"way",id:1,tags:{aeroway:"runway"},nodes:[1,2],geometry:[p(48.35,11.75),p(48.35,11.80)]},{type:"way",id:2,tags:{aeroway:"taxiway"},nodes:[2,3],geometry:[p(48.35,11.80),p(48.36,11.80)]}]};
test("ICAO lookup does not imply publication",()=>{assert.equal(staticAirportCode(a),"EDDM");assert.equal(staticAirportCode({...a,icao:"EDDF",ident:"EDDF"}),"EDDF");assert.equal(packAvailability({...a,icao:"EDDF"},new Set()),"pending");assert.equal(packAvailability({...a,icao:"EDDF"},new Set(["EDDF"])),"available");assert.equal(packAvailability({...a,icao:"ZZZZ"},new Set()),"unavailable");assert.equal(packAvailability({...a,icao:"EDDF"},null),"unknown");});
test("static pack retains OSM node topology and canonical airport ID",()=>{const d=normalizeStaticPack(raw,a,123);assert.equal(d.airportId,123);assert.equal(d.graph.edges.length,2);assert.equal(d.graph.components,1);assert.equal(d.provider,"Geofabrik / FlightOps data pack");});
test("reject wrong airport, inadequate bounds and missing taxiway data",()=>{assert.throws(()=>normalizeStaticPack({...raw,code:"EDDF"},a,123));assert.throws(()=>normalizeStaticPack({...raw,bounds:[48.35,11.78,48.36,11.79]},a,123));assert.throws(()=>normalizeStaticPack({...raw,elements:[]},a,123));});

test("index only accepts safe published package codes and bounded sizes",()=>{const codes=normalizePackIndex({schema:1,airports:[{code:"KJFK",bytes:1000},{code:"MMMX",bytes:2000}]});assert.equal(codes.has("KJFK"),true);assert.equal(codes.has("EDDF"),false);assert.throws(()=>normalizePackIndex({schema:1,airports:[{code:"../x",bytes:10}]}));assert.throws(()=>normalizePackIndex({schema:1,airports:[{code:"EDDF",bytes:99999999}]}));});
