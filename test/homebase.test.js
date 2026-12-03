import test from "node:test";
import assert from "node:assert/strict";
import {buildAirportDetails,detailsFor} from "../src/airportDetails.js";
import {validateHomebase,homebaseSnapshot} from "../src/homebase.js";
import {createState,transition} from "../src/clock.js";
import {validateState,makeExport,readExport} from "../src/storage.js";
import {formatZone,zoneOffset} from "../src/timezone.js";
const a={id:1,ident:"EDDF",icao:"EDDF",iata:"FRA",name:"Frankfurt Airport",lat:50,lng:8};
const data={airports:[[1,"EDDF","","","","","","","","",50,8],[2,"SMALL","","","","","","","","",1,2]]};
const csv="id,airport_ref,length_ft,width_ft,surface,lighted,closed,le_ident,he_ident,le_heading_degT,he_heading_degT\n10,1,4000,150,ASP,1,0,07,25,70,250\n11,1,,0,GRS,0,1,18,36,,360\n12,99,5000,100,ASP,1,0,01,19,10,190";
test("runway records join by airport ID and preserve missing dimensions and closed status",()=>{const d=buildAirportDetails(data,csv,(lat)=>lat===50?["Europe/Berlin"]:[]);assert.equal(d.count,2);assert.equal(d.runways[1][1].lengthFt,null);assert.equal(d.runways[1][1].widthFt,null);assert.equal(d.runways[1][1].closed,true);assert.equal(d.runways[1][0].leHeading,70);assert.equal(d.zones[1],"Europe/Berlin");assert.equal(d.zones[2],null);assert.equal(d.unknown,1);assert.equal(detailsFor({byId:new Map([[1,a]])},d,1).runways.length,2);assert.equal(detailsFor({byId:new Map()},d,1),null);});
test("invalid and ambiguous time zones are not guessed",()=>{const d=buildAirportDetails(data,csv,lat=>lat===50?["Europe/Berlin","Europe/Paris"]:["Invalid/Zone"]);assert.equal(d.unknown,2);});
test("homebase snapshot retains canonical ID and validates coordinates",()=>{assert.equal(homebaseSnapshot(a,"Europe/Berlin").id,1);assert.throws(()=>validateHomebase({...a,lat:99}));assert.throws(()=>validateHomebase({...a,zone:"Invalid/Zone"}));assert.equal(validateHomebase(null),null);});
test("homebase local simulation clock respects DST",()=>{assert.equal(zoneOffset(Date.UTC(2026,0,1),"Europe/Berlin"),"UTC+01:00");assert.equal(zoneOffset(Date.UTC(2026,6,1),"Europe/Berlin"),"UTC+02:00");});
const t=Date.UTC(2026,0,1);
function founded(){let s=createState(t);for(const action of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"normal"}])s=transition(s,action,t);s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},t);assert.throws(()=>transition(s,{type:"foundAirline"},t));s=transition(s,{type:"selectDraftHomebase",homebase:homebaseSnapshot(a,"Europe/Berlin")},t);return transition(s,{type:"foundAirline"},t);}
test("old profiles gain empty homebase; base persists in backups and resets with new game",()=>{let s=founded();assert.equal(s.airlineProfile.homebase.id,1);assert.throws(()=>transition(s,{type:"setHomebase",homebase:{...homebaseSnapshot(a,"Europe/Berlin"),id:2}},t),/permanent/);delete s.airlineProfile.homebase;assert.equal(validateState(s).airlineProfile.homebase,null);s=transition(s,{type:"setHomebase",homebase:homebaseSnapshot(a,"Europe/Berlin")},t);assert.equal(s.airlineProfile.homebase.id,1);assert.equal(readExport(makeExport(s,t),t,99).airlineProfile.homebase.id,1);assert.equal(transition(s,{type:"newGame",confirmed:true},t).airlineProfile,null);assert.throws(()=>transition(createState(t),{type:"setHomebase",homebase:homebaseSnapshot(a,"Europe/Berlin")},t));});
