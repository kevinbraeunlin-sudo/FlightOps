import test from "node:test";
import assert from "node:assert/strict";
import {createAirportCatalogService} from "../src/airportCatalogService.js";
import {createAirportAdmission,assertAirportPlayerAction} from "../src/airportAdmission.js";
import {searchKey} from "../src/airportClient.js";
const fixture={schema:1,generatedAt:"2026-12-21",airports:[
 [1,"MMMX","MMMX","MEX","","","Mexico City","","MX","large_airport",19.436,-99.072,7316,1,"",""],
 [2,"MMMY","MMMY","MTY","","","Monterrey","","MX","large_airport",25.778,-100.107,1280,1,"",""],
 [3,"MMTO","MMTO","TLC","","","Toluca","","MX","medium_airport",19.337,-99.566,8466,1,"",""],
 [4,"MXZZ","MXZZ","","","","Small fixture","","MX","small_airport",19.45,-99.1,7000,0,"",""],
 [5,"EDDM","EDDM","MUC","","","Munich","","DE","large_airport",48.353,11.786,1487,1,"",""],
 [6,"LFPG","LFPG","CDG","","","Paris","","FR","large_airport",49.009,2.548,392,1,"",""]
]};
const empty=createAirportAdmission({schema:1,revision:"empty",airports:[]});
const view={west:-110,east:-90,south:10,north:30,worldPixels:16384,zoom:5};
const ids=rows=>rows.map(x=>x.id);
test("actual catalogue worker service returns world markers even when operational registry is empty",()=>{
 const handle=createAirportCatalogService(fixture,{count:0},empty);
 const init=handle({type:"init"});assert.equal(init.count,6);assert.equal(init.admittedCount,0);assert.equal(init.initial.total,0);assert.equal(init.browseInitial.total,6);
 for(const projection of ["mercator","linear"]){
  const world=handle({type:"markers",view:{west:-180,east:180,south:-85,north:85,zoom:2,worldPixels:2048,projection}});
  assert.ok(world.length>0);assert.ok(world.every(a=>a.type==="large_airport"&&a.scheduled));
  assert.ok(world.some(a=>a.id===5||a.id===6));
  const large=handle({type:"markers",view:{...view,projection}});assert.deepEqual(ids(large),[1,2]);
  const regional=handle({type:"markers",view:{...view,projection,zoom:8,worldPixels:131072,previousIds:ids(large),previousZoom:5}});
  assert.deepEqual(ids(regional),[1,2,3]);
  const local=handle({type:"markers",view:{...view,projection,zoom:12,worldPixels:2097152,previousIds:ids(regional),previousZoom:8}});
  assert.deepEqual(ids(local),[1,2,3,4]);
  const out=handle({type:"markers",view:{...view,projection,previousIds:ids(local),previousZoom:12}});
  assert.deepEqual(ids(out),[1,2]);
  const forced=handle({type:"markers",view:{...view,projection,networkIds:[4]}});
  assert.ok(ids(forced).includes(4));
 }
 assert.equal(handle({type:"search",query:"MEX",filters:{browse:true}}).airports[0].id,1);
 assert.equal(handle({type:"search",query:"MEX",filters:{}}).total,0);
 assert.equal(handle({type:"search",query:"MEX",filters:{diagnostic:true}}).airports[0].id,1);
 assert.throws(()=>assertAirportPlayerAction({},{type:"openRoute",origin:{id:1,icao:"MMMX"},destination:{id:2,icao:"MMMY"}},empty),/admission pending/);
 assert.notEqual(searchKey("MEX",{browse:true}),searchKey("MEX",{}));
 assert.notEqual(searchKey("MEX",{browse:true}),searchKey("MEX",{diagnostic:true}));
});
