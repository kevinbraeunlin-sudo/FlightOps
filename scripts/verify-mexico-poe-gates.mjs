// Manual diagnostic, not part of the deployment or automated test gates.
// node scripts/verify-mexico-poe-gates.mjs path/to/MMMX.json [modelId] [runwayEnd]
import {readFileSync} from "node:fs";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {repairStandConnections} from "../src/standConnectionRepairs.js";
import {standCatalog} from "../src/gatePlanning.js";
import {previewAirportTaxi} from "../src/airportReview.js";
const cat=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(cat.airports.find(r=>[r[1],r[2],r[4]].includes("MMMX")));
const at=Date.UTC(2026,11,15),modelId=process.argv[3]||"a321neo",runwayEnd=process.argv[4]||"05L";
const data=repairStandConnections(normalizeStaticPack(JSON.parse(readFileSync(process.argv[2],"utf8")),home,at),"MMMX");
const stands=standCatalog(data,"MMMX").filter(s=>!/^node\/|^way\//.test(s.label));
const profile={homebase:home,airportPreferences:[{airportId:home.id,stands:[],taxiRoutes:[],aircraftGateRules:[{modelId,standIds:stands.map(s=>s.id)}]}],routes:[],fleet:[]};
const rows=[];
for(const stand of stands){let row={id:stand.id,label:stand.label,code:stand.standCode??null,located:!!stand.position};
 try{const p=previewAirportTaxi({profile,airport:home,stand,modelId,direction:"departure",flow:"",runwayEnd,routeId:null,runways:details.runways[home.id],at},data);row={...row,ok:true,distanceM:Math.round(p.distanceM)};}
 catch(e){row={...row,ok:false,reason:e instanceof Error?e.message:String(e)};}
 rows.push(row);console.log(JSON.stringify(row));
}
console.log(JSON.stringify({modelId,runwayEnd,total:rows.length,passed:rows.filter(r=>r.ok).length,failed:rows.filter(r=>!r.ok).map(r=>({label:r.label,reason:r.reason}))}));
