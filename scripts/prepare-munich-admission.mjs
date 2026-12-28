// External CI release candidate. No runtime switch, no remote mutation.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {AIRPORT_ADMISSION_REGISTRY as old} from "../src/airportAdmissionRegistry.js";
const pairs=(modelId,standId,dep,arr)=>[{modelId,standId,runwayEnd:dep,direction:"departure"},{modelId,standId,runwayEnd:arr,direction:"arrival"}];
const evidence="https://github.com/kevinbraeunlin-sudo/FlightOps/actions/runs/52387796160";
const home=old.airports.find(a=>a.icao==="MMMX"),mty=old.airports.find(a=>a.icao==="MMMY");
const expected={MMMX:"18eb4e10576dc06289fd9834fa83681f85f85b072093837f4454d233f3ffddc8",MMMY:"eca5a2b7fa2e1690db6ebae73863c336afcd9497d58a696bff32f45e339c28b3",EDDM:"87a5821c33b74b18e7451c4bce125c30b18f77ba35f537066ec843ada074ac5f"};
const check=(code,path)=>{const bytes=fs.readFileSync(path);assert.equal(createHash("sha256").update(bytes).digest("hex"),expected[code]);return JSON.parse(bytes);};
const m=check("MMMX","xp-activation-candidates/MMMX.json");check("MMMY","xp-activation-candidates/MMMY.json");
const d=check("EDDM","xp-munich-verification/EDDM.json");
const registry={schema:1,revision:"2026-12-28.munich-candidate",routePairs:["EDDM:MMMX","MMMX:MMMY"],airports:[{...home,combinations:[...pairs("777-300er","xp-stand/57","05R","23L"),...pairs("787-9","xp-stand/46","05R","23L")],evidence},mty,{status:"admitted",airportId:2218,icao:"EDDM",sourceSha:"51c2cf2e61bf02ece70d603e4f0cf3872a8ae984",packageSha:expected.EDDM,evidence,ownerAccepted:true,combinations:[...pairs("777-300er","xp-stand/102","08L","08L"),...pairs("787-9","xp-stand/115","08L","08L")]}]};
for(const [e,c] of [[registry.airports[0],m],[registry.airports[2],d]])for(const p of e.combinations)assert.ok(c.combinations.some(x=>JSON.stringify(x)===JSON.stringify(p)));
fs.copyFileSync("xp-munich-verification/EDDM.json","xp-activation-candidates/EDDM.json");
const output="// Candidate for external player acceptance only until explicitly merged.\nexport const AIRPORT_ADMISSION_REGISTRY=Object.freeze("+JSON.stringify(registry,null,2)+");\n";
fs.writeFileSync("xp-munich-verification/proposed-airportAdmissionRegistry.js",output);
if(process.argv.includes("--apply-local"))fs.writeFileSync("src/airportAdmissionRegistry.js",output);
console.log("MUNICH RELEASE CANDIDATE",JSON.stringify(registry));
