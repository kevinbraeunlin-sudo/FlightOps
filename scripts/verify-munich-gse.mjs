import {readFileSync,statSync} from "node:fs";
import {normalizeMunichGsePack,MUNICH_GSE_MAX} from "../src/munichGsePack.js";
import {gseCoverage} from "../src/gseInfrastructure.js";
const path=process.argv[2];if(statSync(path).size>MUNICH_GSE_MAX)throw Error("Oversized sidecar");
const raw=JSON.parse(readFileSync(path,"utf8")),pack=normalizeMunichGsePack(raw),coverage=gseCoverage(pack);
if(!coverage.roads)throw Error("No road candidates extracted; retain old sidecar");
console.log("Munich GSE candidate review:",JSON.stringify({...coverage,osmTimestamp:pack.osmTimestamp,approvedRoutes:0}));
