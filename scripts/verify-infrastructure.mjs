// Verify the deployed file using the exact same normalization as the phone.
import {readFileSync,statSync} from "node:fs";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {MAX_RESPONSE} from "../src/airportInfrastructure.js";
const path="dist/infrastructure/EDDM.json";
const catalog=JSON.parse(readFileSync("src/generated/airports.json","utf8"));
const row=catalog.airports.find(r=>[r[1],r[2],r[4]].includes("EDDM"));
if(!row)throw Error("EDDM missing from deployed catalog");
if(statSync(path).size>MAX_RESPONSE)throw Error("EDDM pack too large");
const raw=JSON.parse(readFileSync(path,"utf8"));
const d=normalizeStaticPack(raw,unpackAirport(row),Date.now());
if(d.counts.runway<2||d.counts.taxiway<10||d.counts.gate+d.counts.parking_position<10)throw Error("EDDM pack incomplete");
console.log("Verified deployed EDDM pack:",statSync(path).size,"bytes,",d.features.length,"objects,",d.graph.edges.length,"edges,",JSON.stringify(d.counts));
