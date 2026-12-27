import fs from "node:fs";
import {createHash} from "node:crypto";
import {AIRPORT_ADMISSION_REGISTRY} from "../src/airportAdmissionRegistry.js";
const dir="public/xplane-preview/activation";fs.mkdirSync(dir,{recursive:true});
for(const e of AIRPORT_ADMISSION_REGISTRY.airports){const path="xp-activation-candidates/"+e.icao+".json";if(!fs.existsSync(path)){console.warn("Native package absent: "+e.icao);continue;}const bytes=fs.readFileSync(path),sha=createHash("sha256").update(bytes).digest("hex");if(sha!==e.packageSha){console.warn("Native package changed; not published: "+e.icao);continue;}fs.writeFileSync(dir+"/"+sha+".json",bytes);console.log("Published admitted native package",e.icao,sha);}
