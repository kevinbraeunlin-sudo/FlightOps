// Verify a generated or deployed package using the actual client normalizer.
import {readFileSync,statSync} from "node:fs";
import {unpackAirport,buildAirportData} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {MAX_RESPONSE} from "../src/airportInfrastructure.js";
const code=process.argv[2]||"EDDM",path=process.argv[3]||"dist/infrastructure/"+code+".json";
const csvPath=process.argv[4];
const catalog=csvPath?buildAirportData(readFileSync(csvPath,"utf8"),new Date().toISOString()):JSON.parse(readFileSync("src/generated/airports.json","utf8"));
const row=catalog.airports.find(r=>[r[1],r[2],r[4]].includes(code));
if(!row)throw Error(code+" missing from catalog");
if(csvPath&&row[13]!==1)throw Error(code+" is not a scheduled-service airport");
if(statSync(path).size>MAX_RESPONSE)throw Error(code+" pack too large");
const raw=JSON.parse(readFileSync(path,"utf8")),d=normalizeStaticPack(raw,unpackAirport(row),Date.now());
if(d.counts.runway<2||d.counts.taxiway<10||d.counts.gate+d.counts.parking_position<10)throw Error(code+" pack incomplete");
console.log("Verified "+code+":",statSync(path).size,"bytes,",d.features.length,"objects,",d.graph.edges.length,"edges,",JSON.stringify(d.counts));
