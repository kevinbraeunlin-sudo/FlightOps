import test from "node:test";
import assert from "node:assert/strict";
import {prepareAirportForRoute} from "../src/routeAirportPreflight.js";
const a={id:4710,icao:"MMGL",elevationFt:5016};
function fixture(initial=null,available=true){
 let data=initial,downloads=0,checks=0;
 const deps={hydrate:async()=>{},ground:()=>data,runways:()=>[{closed:false}],download:async()=>{downloads++;if(!available)throw Error("No published package");data={airportId:a.id};},inspect:(airport,ground)=>{checks++;assert.equal(ground.airportId,airport.id);return ["verified"];},onProgress:()=>{}};
 return {deps,count:()=>({downloads,checks})};
}
test("a new route loads an existing published airport pack before fleet configuration",async()=>{const f=fixture();assert.deepEqual(await prepareAirportForRoute(a,f.deps),["verified"]);assert.deepEqual(f.count(),{downloads:1,checks:1});});
test("cached data is reused; missing or invalid data cannot pass",async()=>{const f=fixture({airportId:a.id});await prepareAirportForRoute(a,f.deps);assert.deepEqual(f.count(),{downloads:0,checks:1});const g=fixture(null,false);await assert.rejects(prepareAirportForRoute(a,g.deps),/MMGL: No published package/);assert.equal(g.count().checks,0);await assert.rejects(prepareAirportForRoute({...a,elevationFt:null},f.deps),/MMGL: Airport elevation/);});

test("local-only production schedule preflight never starts an airport download",async()=>{const f=fixture();await assert.rejects(prepareAirportForRoute(a,{...f.deps,allowDownload:false}),/Open the route first/);assert.deepEqual(f.count(),{downloads:0,checks:0});const cached=fixture({airportId:a.id});assert.deepEqual(await prepareAirportForRoute(a,{...cached.deps,allowDownload:false}),["verified"]);assert.deepEqual(cached.count(),{downloads:0,checks:1});});
