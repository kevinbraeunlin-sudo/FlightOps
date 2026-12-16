import fs from "node:fs";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {previewXpAirport} from "../src/xplanePreview.js";
import {stageXpArrivalAccess} from "../src/xplanePoeArrival.js";
const [file,out]=process.argv.slice(2);
if(!file||!out)throw Error("Usage: node scripts/audit-mmmy-arrival.mjs <MMMY.json> <audit.json>");
const source=JSON.parse(fs.readFileSync(file,"utf8"));
// Airport catalogue reference for the isolated fixture; source coordinates
// and elevation are preserved. No production airport IDs are assigned.
const airport={id:43,icao:"MMMY",lat:25.778,lng:-100.107,type:"large_airport",elevationFt:source.elevationFt};
const pack=stageXpInfrastructure(source,airport,1),preview=previewXpAirport(source,airport.id,airport);
const before=JSON.stringify(pack),arrival=stageXpArrivalAccess(pack,source,preview);
if(JSON.stringify(pack)!==before||pack.eligibleForProduction!==false)throw Error("Staging mutated");
const report={icao:"MMMY",sourceSha256:source.sourceSha256,counts:preview.counts,sourceAudit:source.audit,elevationFt:source.elevationFt,runways:source.runways,arrival};
fs.writeFileSync(out,JSON.stringify(report,null,2));
console.log(JSON.stringify({icao:"MMMY",counts:preview.counts,runways:source.runways.map(r=>r.ends.map(e=>e.ident)),status:arrival.status,eligibleArrivalStands:arrival.candidates.length,excluded:arrival.excluded}));
