import test from "node:test";import assert from "node:assert/strict";
import {createAirportDay,labWind,DAY_START,MIN} from "../src/munichDayLab.js";
import {departuresBetween} from "../src/dispatcher.js";
const home={id:2222,ident:"EDDS",icao:"EDDS",iata:"STR",name:"Stuttgart",lat:48.69,lng:9.22},rw=[{le:"07",he:"25",closed:false}];
test("Stuttgart baseline and stress preserve compatible complete rotations and exact single runway flows",()=>{
 const a=createAirportDay(home,rw,1),b=createAirportDay(home,rw,3);
 assert.deepEqual(b,createAirportDay(home,rw,3));assert.equal(a.profile.fleet.length,12);assert.equal(a.profile.routes.length,36);assert.equal(b.profile.fleet.length,36);assert.equal(b.profile.routes.length,108);
 assert.deepEqual(b.profile.fleet.slice(0,12),a.profile.fleet);assert.deepEqual(b.profile.routes.slice(0,36),a.profile.routes);
 assert.equal(b.profile.homebase.icao,"EDDS");assert.equal(b.profile.homebase.iata,"STR");
 assert.deepEqual(b.profile.airportPreferences[0].operatingConfigurations.map(c=>[c.flow,c.runways.filter(r=>r.departure&&r.arrival).map(r=>r.end)]),[["07",["07"]],["25",["25"]]]);
 assert.equal(departuresBetween(b.profile.routes,DAY_START-1,DAY_START+86400000-1).length,108);
 for(const tail of b.profile.fleet){const legs=b.profile.routes.filter(r=>b.assignments[r.id]===tail.id);assert.ok(legs.length);assert.equal(legs[0].origin.id,tail.location.id);assert.ok(legs.every(r=>r.modelIds[0]===tail.modelId&&(r.origin.id===home.id||r.destination.id===home.id)));for(let i=1;i<legs.length;i++)assert.equal(legs[i-1].destination.id,legs[i].origin.id);}
 assert.ok(b.profile.fleet.every(t=>!/^a3[358]/.test(t.modelId)));
 assert.throws(()=>createAirportDay(home,[{le:"08L",he:"26R"}],1),/catalogue incomplete/);
});
test("Stuttgart wind changes separately from Munich",()=>{assert.equal(labWind(DAY_START,true,"EDDS").direction,70);assert.equal(labWind(DAY_START+780*MIN,true,"EDDS").direction,250);assert.equal(labWind(DAY_START+800*MIN,false,"EDDS").direction,70);assert.equal(labWind(DAY_START,true,"EDDM").direction,80);});
