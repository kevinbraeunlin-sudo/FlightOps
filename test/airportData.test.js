import test from "node:test";
import assert from "node:assert/strict";
import {parseCSV,buildAirportData,makeAirportIndex,airportSearch,airportView} from "../src/airportData.js";
const header="id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,iso_country,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code,iso_region,keywords";
const csv=header+"\r\n"+[
 '1,EDDF,large_airport,"Frankfurt Airport",50.03,8.57,364,DE,Frankfurt,yes,EDDF,FRA,EDDF,,DE-HE,',
 '2,MMMX,large_airport,"Aeropuerto Internacional de la Ciudad de México",19.43,-99.07,7316,MX,"Ciudad de México",yes,MMMX,MEX,MMMX,,MX-CMX,',
 '3,DE-0001,small_airport,"Test, Field",48,9,,DE,Rosenfeld,no,,,,DE-0001,DE-BW,',
 '4,OLD,closed,Closed Airport,10,10,0,DE,Old,no,,,,,DE-BW,',
 '5,HELI,heliport,Heliport,10,10,0,DE,Old,no,,,,,DE-BW,',
 '6,OMDB,large_airport,Dubai International Airport,25.25,55.36,62,AE,Dubai,yes,OMDB,DXB,OMDB,,AE-DU,',
 '7,BAD,small_airport,Bad Coordinates,,9,0,DE,Bad,no,,,,,DE-BW,',
 '8,MED,medium_airport,Regional Airport,51,9,0,DE,Kassel,yes,,KSF,EDVK,,DE-HE,',
 '1,DUP,small_airport,Duplicate,51,9,0,DE,Other,no,,,,,DE-HE,'
].join("\r\n");
const data=buildAirportData(csv,"2026-12-01T00:00:00Z"),index=makeAirportIndex(data);
test("CSV handles BOM, escaped quote, comma and newline",()=>{const r=parseCSV('\uFEFFa,b\r\n"x, y","line 1\nline ""2"""');assert.equal(r.length,2);assert.equal(r[1][0],"x, y");assert.equal(r[1][1],'line 1\nline "2"');assert.throws(()=>parseCSV('"broken'));});
test("catalog keeps active land airports and rejects missing coordinates or duplicate IDs",()=>{assert.equal(index.entries.length,5);assert.equal(index.byId.get(3).elevationFt,null);assert.equal(index.byId.get(8).elevationFt,0);assert.equal(index.byId.get(8).icao,"");assert.equal(index.byId.get(8).gps,"EDVK");});
test("exact ICAO, IATA, GPS, local and ident rank first",()=>{for(const [q,id] of [["eddf",1],["DXB",6],["MEX",2],["EDVK",8],["DE-0001",3]])assert.equal(airportSearch(index,q).airports[0].id,id);});
test("name, city, country and accents are searchable",()=>{assert.equal(airportSearch(index,"ciudad de mexico").airports[0].id,2);assert.equal(airportSearch(index,"Frankfurt").airports[0].id,1);assert.equal(airportSearch(index,"Deutschland").total,3);});
test("filters and pagination preserve match count",()=>{assert.equal(airportSearch(index,"",{scheduled:true}).total,4);assert.equal(airportSearch(index,"",{type:"small_airport"}).total,1);assert.equal(airportSearch(index,"",{},2).airports.length,2);assert.equal(airportSearch(index,"",{},2).total,5);assert.equal(airportSearch(index,"no such airport").total,0);});
test("any airport can produce a map target",()=>{const v=airportView(index.byId.get(3));assert.equal(v.lat,48);assert.equal(v.lng,9);assert.equal(v.zoom,15);assert.equal(airportView(null),null);});
test("missing required CSV columns fail rather than publish corrupt data",()=>assert.throws(()=>buildAirportData("id,name\n1,foo","now")));

test("preordered index preserves priority and exact code ranking with capped results",()=>{const r=airportSearch(index,"",{},1);assert.equal(r.total,5);assert.equal(r.airports.length,1);assert.equal(airportSearch(index,"KSF").airports[0].id,8);assert.equal(airportSearch(index,"Deutschland",{},1).total,3);});
