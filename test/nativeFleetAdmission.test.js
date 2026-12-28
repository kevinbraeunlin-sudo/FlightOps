import test from "node:test";
import assert from "node:assert/strict";
import {createAirportAdmission,airportAdmission} from "../src/airportAdmission.js";
import {nativeFleetStandAssignments} from "../src/nativeFleetAdmission.js";
import {AIRPORT_ADMISSION_REGISTRY} from "../src/airportAdmissionRegistry.js";
const home={id:4731,icao:"MMMX"},muc={id:2218,icao:"EDDM"},mty={id:4732,icao:"MMMY"};
const mk=(id,modelId)=>({id,modelId,location:home});
const b77=mk(1,"777-300er"),b78=mk(2,"787-9");
const e=AIRPORT_ADMISSION_REGISTRY.airports.find(a=>a.icao==="MMMX");
const pairs=(modelId,standId,dep,arr)=>[{modelId,standId,runwayEnd:dep,direction:"departure"},{modelId,standId,runwayEnd:arr,direction:"arrival"}];
const proposed=createAirportAdmission({...AIRPORT_ADMISSION_REGISTRY,routePairs:["EDDM:MMMX","MMMX:MMMY"],airports:[{...e,combinations:[...pairs("777-300er","xp-stand/57","05R","23L"),...pairs("787-9","xp-stand/46","05R","23L")]},AIRPORT_ADMISSION_REGISTRY.airports.find(a=>a.icao==="MMMY"),{...e,airportId:2218,icao:"EDDM",combinations:[...pairs("777-300er","xp-stand/102","08L","08L"),...pairs("787-9","xp-stand/115","08L","08L")]}]});
test("existing native registry still admits its sole B77W and exact stand",()=>{
 assert.deepEqual([...nativeFleetStandAssignments({homebase:home,fleet:[b77]})],[[1,"xp-stand/57"]]);
});
test("expanded registry supports exactly distinct compatible gates, not duplicate tails or unsupported models",()=>{
 const profile={homebase:home,fleet:[b77,b78]};
 assert.deepEqual([...nativeFleetStandAssignments(profile,proposed)],[[1,"xp-stand/57"],[2,"xp-stand/46"]]);
 assert.throws(()=>nativeFleetStandAssignments({...profile,fleet:[b77,mk(3,"777-300er")]},proposed),/distinct/);
 assert.throws(()=>nativeFleetStandAssignments({...profile,fleet:[b77,mk(3,"a380-800")]},proposed),/distinct/);
 assert.throws(()=>nativeFleetStandAssignments({...profile,homebase:mty},proposed),/distinct/);
 assert.equal(airportAdmission.supports(home,"a380-800","departure"),false);
});
test("specific tested route pairs do not imply permission for a third airport pair",()=>{
 proposed.requireRoute(home,muc,["777-300er","787-9"]);proposed.requireRoute(muc,home,["777-300er","787-9"]);
 proposed.requireRoute(home,mty,["777-300er"]);assert.throws(()=>proposed.requireRoute(home,mty,["787-9"]));
 assert.throws(()=>proposed.requireRoute(muc,mty,["777-300er"]),/route pair/);
});
