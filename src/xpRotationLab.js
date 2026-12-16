// Isolated in-game scenario using the same actual native POE authorities as
// the XA-TST integration test. Never changes the active airline or its save.
import {parseAirport,previewXpAirport,previewMMMX} from "./xplanePreview.js";
import {stageXpInfrastructure} from "./xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "./xplanePoeGround.js";
import {stageXpArrivalStands} from "./xplanePoeArrival.js";
import {initLiveProgressiveDayFromOccupancy,advanceLiveProgressiveDay} from "./progressiveLiveLab.js";
import {DAY_START,DAY_END} from "./airportLabScenario.js";
const modelId="777-300er";
function load(raw,airport){
 const lines=raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
 if(first<0||last<=first)throw Error("Incomplete X-Plane source "+airport.icao);
 const source=parseAirport(lines.slice(first,last),1200),a={...airport,ident:airport.icao,elevationFt:source.elevationFt,type:"large_airport",zone:"UTC"};
 const pack=stageXpInfrastructure(source,a,1),preview=a.icao==="MMMX"?previewMMMX(source,a.id):previewXpAirport(source,a.id,a);
 return {airport:a,source,pack,preview};
}
export function createXpRotationLab(mexRaw,mtyRaw,progress=()=>{}){
 progress("Checking Mexico City source and departure…");
 const mex=load(mexRaw,{id:42,icao:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072}),mty=load(mtyRaw,{id:43,icao:"MMMY",iata:"MTY",name:"Monterrey",lat:25.778,lng:-100.107});
 const out=stageXpPoeDeparture(mex.pack,mex.source,mex.preview,{modelId,runwayEnd:"05R",towerTrial:true});
 if(out.status!=="ready")throw Error("No verified MMMX departure: "+JSON.stringify(out.failures));
 progress("Checking exact Monterrey arrival and return access…");
 const arrival=stageXpArrivalStands(mty.pack,mty.source,mty.preview,modelId),stand=arrival.stands.find(s=>s.id==="xp-stand/69");
 if(!stand)throw Error("No verified gate 207-208 arrival");
 const attempts=["29","11"].map(runwayEnd=>stageXpPoeDeparture(mty.pack,mty.source,mty.preview,{modelId,standId:stand.id,runwayEnd,towerTrial:true}));
 const ready=attempts.find(s=>s.status==="ready");
 const mexArrival=ready?stageXpArrivalStands(mex.pack,mex.source,mex.preview,modelId):null;
 const returnReady=!!ready&&!!mexArrival?.stands.length;
 const home=mex.airport,destination=mty.airport,route={id:1,origin:home,destination,flightNumber:"101",departure:"05:00",days:[0],timeBasis:"utc",modelIds:[modelId],blockMinutes:95,enabled:true,motionMode:"performance",configuredAt:DAY_START-86400000};
 const back={...route,id:2,origin:destination,destination:home,flightNumber:"102",departure:"09:00"};
 const profile={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:DAY_START,registration:"XA-TST",options:{},maxTaxiSpeedKt:22,testFunded:true}],routes:returnReady?[route,back]:[route],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments:returnReady?{1:1,2:1}:{1:1},carriers:{1:"TST"},mappedAirports:[home,destination],density:1,runwayCondition:"Dry",dynamicActivation:false,xpRotation:true,returnReady,returnBlock:returnReady?null:"Exact gate departure or Mexico City arrival preflight unresolved",returnAttempts:attempts.map(s=>({runway:s.runwayEnd,status:s.status,failures:s.failures}))};
 const ground={42:mex.pack,43:mty.pack},runways={42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source)},stands={42:returnReady?mexArrival.stands:[out.stand],43:[stand]};
 const packages=Object.fromEntries([home,destination].map(a=>[a.id,{ground:ground[a.id],runways:runways[a.id],stands:stands[a.id]}]));
 const trial=(origin,dest)=>({originId:origin,destinationId:dest,destinationFetchedAt:ground[dest].fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false});
 const ctx={profile,data:mex.pack,groundByAirport:ground,mappedAirports:[home,destination],environmentAt:at=>({wall:at,runways,winds:{},stands,runwayConditions:{42:"Dry",43:"Dry"}}),towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingDepartures:{42:out,...(returnReady?{43:ready}:{})},xpStagingArrivals:{43:arrival,...(returnReady?{42:mexArrival}:{})},xpStagingAirTrials:{42:trial(42,43),...(returnReady?{43:trial(43,42)}:{})}};
 const lifecycle=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:42,stand:out.stand}],DAY_START,DAY_END);
 return {scenario,ground:mex.pack,packages,lifecycle,ctx};
}
export function advanceXpRotationLab(lab,state,target){
 return advanceLiveProgressiveDay(state,Math.min(DAY_END,target),lab.ctx);
}
export async function fetchXpRotationLab(baseURL,progress){
 const paths=["xplane-preview/MMMX.dat","xplane-preview/MMMY/MMMY.dat"];
 const texts=await Promise.all(paths.map(async path=>{const response=await fetch(new URL(path,baseURL));if(!response.ok)throw Error("Missing staged source: "+path);return response.text();}));
 return createXpRotationLab(...texts,progress);
}
