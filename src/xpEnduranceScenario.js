import {parseAirport,previewXpAirport,previewMMMX} from "./xplanePreview.js";
import {stageXpInfrastructure} from "./xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways,xpStagingRouteSupported} from "./xplanePoeGround.js";
import {stageXpArrivalStands} from "./xplanePoeArrival.js";
import {xpBaselineDepartureTrials} from "./xplaneBaselineMovement.js";
import {distance} from "./runwayPlanning.js";
import {initLiveProgressiveDayFromOccupancy} from "./progressiveLiveLab.js";
import {getAircraft} from "./aircraft.js";
import {surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
import {xpStagedAircraftSupported} from "./xpStagedAircraft.js";
import {liveShape,liveShapesConflict} from "./liveAircraftGround.js";
const MIN=60000,DAY=1440*MIN,start=Date.UTC(2026,11,7),end=start+2*DAY;
function load(raw,airport){
 const lines=raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s)),format=Number(lines.find(s=>/^(1130|1200)\s/.test(s))?.trim().split(/\s+/)[0]);
 if(!(first>=0&&last>first&&[1130,1200].includes(format)))throw Error("Invalid source "+airport.icao);
 const source=parseAirport(lines.slice(first,last),format),a={...airport,ident:airport.icao,elevationFt:source.elevationFt,type:"large_airport",zone:"UTC"};
 const pack=stageXpInfrastructure(source,a,1),preview=a.icao==="MMMX"?previewMMMX(source,a.id):previewXpAirport(source,a.id,a);

 return {airport:a,source,pack,preview};
}
function pair(x,preferred,runwayEnds,modelId,rank=0,exactStandId=null,occupied=[]){
 if(!Number.isSafeInteger(rank)||rank<0||rank>8||exactStandId!==null&&rank!==0)throw Error("Invalid stand selection");
 if(exactStandId!==null&&!/^xp-stand\/\d+$/.test(exactStandId))throw Error("Invalid exact stand ID");
 const arrivals=stageXpArrivalStands(x.pack,x.source,x.preview,modelId),trials=xpBaselineDepartureTrials(x.pack,x.source,x.preview,modelId),candidates=arrivals.stands.filter(s=>exactStandId===null||s.id===exactStandId).sort((a,b)=>Number(preferred(b))-Number(preferred(a))||a.id.localeCompare(b.id));
 const attempts=[],accepted=[];
 for(const stand of candidates){
  if(!trials.some(t=>t.standId===stand.id))continue;
  if(occupied.some(o=>o.stand.id===stand.id||liveShapesConflict(
   [liveShape({...stand.position,heading:stand.heading},modelId,x.airport)],
   [liveShape({...o.stand.position,heading:o.stand.heading},o.modelId,x.airport)])))continue;
  for(const runwayEnd of runwayEnds){
   const dep=stageXpPoeDeparture(x.pack,x.source,x.preview,{modelId,standId:stand.id,runwayEnd,towerTrial:true,departureTrials:trials});
   attempts.push({standId:stand.id,label:stand.label,runwayEnd,status:dep.status,reason:dep.failures?.[0]?.reason,failures:dep.failures??[]});
   if(dep.status==="ready"&&distance(dep.stand.position,stand.position)*1852<=.1&&Math.abs((dep.stand.heading-stand.heading+540)%360-180)<=5){
    accepted.push({id:stand.id,label:stand.label,runwayEnd});
    if(accepted.length===rank+1)return {dep,arrival:{...arrivals,stands:[stand]},stand,attempts,accepted,rank};
    break; // rank counts distinct stands, not runway ends
   }
  }
 }
 const err=Error("No bidirectional staged stand for "+x.airport.icao+" · "+modelId);err.preflight={icao:x.airport.icao,modelId,requestedStandRank:rank,requestedStandId:exactStandId,accepted,arrivalExcluded:arrivals.excluded,arrivalCandidates:arrivals.stands.map(s=>({id:s.id,label:s.label})),departureCandidates:trials.map(t=>t.standId),attempts};throw err;
}

// These are isolated fixtures, not canonical production airport IDs.
const DESTINATIONS={
 MMMY:{airport:{id:43,icao:"MMMY",iata:"MTY",name:"Monterrey",lat:25.778,lng:-100.107},runways:["11","29"],preferred:s=>s.id==="xp-stand/69"},
 EDDM:{airport:{id:43,icao:"EDDM",iata:"MUC",name:"Munich",lat:48.3538,lng:11.7861},runways:["08L","26R","08R","26L"],preferred:()=>false}
};
export function xpEnduranceLegPlan(destinationCode="MMMY"){
 if(!Object.hasOwn(DESTINATIONS,destinationCode))throw Error("Unsupported isolated endurance destination");
 return destinationCode==="MMMY"?["05:00","09:00","13:00","17:00"].map((departure,i)=>({departure,days:[0,1],reverse:i%2===1,blockMinutes:95})):
 [{departure:"05:00",days:[0],reverse:false,blockMinutes:840},{departure:"05:00",days:[1],reverse:true,blockMinutes:840}];
}
export function createXpEnduranceScenario(mexRaw,destRaw,{modelId="777-300er",purchase=null,homeStandRank=0,destStandRank=0,homeStandId=null,destinationCode="MMMY",catalogueAirports=null,alternateBlockMinutes=null}={}){
 if(!xpStagedAircraftSupported(modelId))throw Error("Unsupported isolated endurance model");
 if(modelId!=="777-300er"&&!purchase)throw Error("New model endurance requires isolated purchase fixture");
 const alternate=alternateBlockMinutes!==null,target=DESTINATIONS[destinationCode];
 const legPlan=alternate?xpEnduranceLegPlan().map((l,i)=>({...l,...(alternateBlockMinutes>120?{departure:["03:00","08:00","13:00","18:00"][i]}:{}),blockMinutes:alternateBlockMinutes})):xpEnduranceLegPlan(destinationCode);
 if(alternate&&(!catalogueAirports||!Number.isSafeInteger(alternateBlockMinutes)||alternateBlockMinutes<30||alternateBlockMinutes>180||!xpStagingRouteSupported(catalogueAirports.home?.icao,catalogueAirports.destination?.icao,true)))throw Error("Invalid alternate diagnostic scope");
 // Full-catalogue runs supply the actual airport records used by the game.
 if(catalogueAirports&&(!Number.isSafeInteger(catalogueAirports.home?.id)||!Number.isSafeInteger(catalogueAirports.destination?.id)||catalogueAirports.home.id===catalogueAirports.destination.id||(!alternate&&catalogueAirports.home.icao!=="MMMX")||catalogueAirports.destination.icao!==destinationCode))throw Error("Invalid canonical airport pair");
 if(alternate){
  const nm=distance(catalogueAirports.home,catalogueAirports.destination),range=getAircraft(modelId)?.rangeNm;
  if(!Number.isFinite(nm)||nm<=0||!Number.isFinite(range)||nm>range)throw Error("Alternate diagnostic route outside model range");
 }
 const mex=load(mexRaw,catalogueAirports?.home??{id:42,icao:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072}),mty=load(destRaw,catalogueAirports?.destination??target.airport);
 if(!alternate&&homeStandId==="xp-stand/57"&&mex.source.stands[57]?.name!=="T2 Gate 67")throw Error("Exact Gate 67 source identity changed");
 if(!alternate&&homeStandId==="xp-stand/25"&&mex.source.stands[25]?.name!=="T1 Gate 26")throw Error("Exact Gate 26 source identity changed");
 const allowedEnds=x=>xpDepartureRunways(x.source).flatMap(r=>[r.le,r.he]).filter(e=>surfaceRunwayAllowed(x.airport,e,modelId));
 const a=pair(mex,alternate?()=>false:s=>/57A/i.test(s.label),alternate?allowedEnds(mex):["05R","23L","05L","23R"].slice(0,homeStandId===null?2:4),modelId,homeStandRank,homeStandId),b=pair(mty,alternate?()=>false:target.preferred,alternate?allowedEnds(mty):target.runways,modelId,destStandRank);
 const preflight=[{icao:mex.airport.icao,stand:a.stand.label,standId:a.stand.id,departureRunway:a.dep.runwayEnd,standRank:a.rank,accepted:a.accepted,attempts:a.attempts},{icao:destinationCode,stand:b.stand.label,standId:b.stand.id,departureRunway:b.dep.runwayEnd,standRank:b.rank,accepted:b.accepted,attempts:b.attempts}];
 const home=mex.airport,dest=mty.airport,ground={[home.id]:mex.pack,[dest.id]:mty.pack},runways={[home.id]:xpDepartureRunways(mex.source),[dest.id]:xpDepartureRunways(mty.source)},stands={[home.id]:[a.stand],[dest.id]:[b.stand]};
 const routes=legPlan.map(({departure,days,reverse,blockMinutes},i)=>({id:i+1,origin:reverse?dest:home,destination:reverse?home:dest,flightNumber:String(101+i),departure,days,timeBasis:"utc",modelIds:[modelId],blockMinutes,enabled:true,motionMode:"performance",configuredAt:start-DAY}));
 const base={airlineIcao:"TST",homebase:home,fleet:[{id:1,modelId,location:home,acquiredAt:start,registration:"XA-TST",options:{},maxTaxiSpeedKt:22,testFunded:true}],routes,airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const profile=purchase?purchase(base,a.dep.stand,a.stand):base;
 const scenario={profile,assignments:Object.fromEntries(routes.map(r=>[r.id,1])),carriers:{1:"TST"},mappedAirports:[home,dest]};
 const trial=(origin,destination)=>({originId:origin,destinationId:destination,destinationFetchedAt:ground[destination].fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false});
 const ctx={profile,data:mex.pack,groundByAirport:ground,mappedAirports:[home,dest],environmentAt:at=>({wall:at,runways,winds:{},stands,runwayConditions:{[home.id]:"Dry",[dest.id]:"Dry"}}),towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingDepartures:{[home.id]:a.dep,[dest.id]:b.dep},xpStagingArrivals:{[home.id]:a.arrival,[dest.id]:b.arrival},xpStagingAirTrials:{[home.id]:trial(home.id,dest.id),[dest.id]:trial(dest.id,home.id)}};

 const initial=initLiveProgressiveDayFromOccupancy(scenario,[{aircraftId:1,airportId:home.id,stand:a.dep.stand}],start,end);
 return {start,end,scenario,ctx,initial,preflight,homeStandId:a.stand.id,destStandId:b.stand.id,expectedLegs:legPlan.reduce((n,r)=>n+r.days.length,0)};
}

// Diagnostic-only shared POE state. Start with two released widebody models;
// the production dispatcher, airport admission registry and player saves are
// not changed. The fixture fixes duties to make regressions reproducible.
export const TEN_TAIL_MODELS=Object.freeze(["777-300er","787-9","a320-200","787-8","a350-900ulr","a319neo","a321lr","737-900er","e170","e195-e2"]);
export function xpSevenDayLegPlan(long){
 return long?[{departure:"06:00",days:[0,2,4],reverse:false,blockMinutes:840},{departure:"06:00",days:[1,3,5],reverse:true,blockMinutes:840}]:xpEnduranceLegPlan().map(l=>({...l,days:[0,1,2,3,4,5,6]}));
}
export function createXpMixedEnduranceScenario(mexRaw,destRaw,{modelIds=["777-300er","787-9"] ,additionalDestStands=0,munichRaw=null,a320HomeStandId=null,conditionalTransfer=false,sevenDay=false,runwayConflict=null}={}){
 if(runwayConflict!==null&&(!["final","gate"].includes(runwayConflict)||JSON.stringify(modelIds)!==JSON.stringify(["777-300er","787-9"])||munichRaw!==null||additionalDestStands!==0||conditionalTransfer||sevenDay||a320HomeStandId!==null))throw Error("Exact two-tail Monterrey runway conflict fixture required");
 if(sevenDay&&(JSON.stringify(modelIds)!==JSON.stringify(TEN_TAIL_MODELS)||munichRaw===null||conditionalTransfer||a320HomeStandId!==null))throw Error("Seven-day fixture requires the exact ten-model shared native scope");
 if(conditionalTransfer&&(JSON.stringify(modelIds)!==JSON.stringify(["777-300er","787-9"])||munichRaw!==null||additionalDestStands!==0||a320HomeStandId!==null))throw Error("Conditional transfer requires the original exact two-tail native fixture");
 if(a320HomeStandId!==null&&(!["xp-stand/10","xp-stand/11","xp-stand/12","xp-stand/13"].includes(a320HomeStandId)||!modelIds.includes("a320-200")))throw Error("Unsupported exact A320 gate diagnostic");
 if(!Number.isSafeInteger(additionalDestStands)||additionalDestStands<0||additionalDestStands>3)throw Error("Invalid alternative stand count");
 if(!Array.isArray(modelIds)||modelIds.length<2||modelIds.length>(sevenDay?10:munichRaw?5:3)||new Set(modelIds).size!==modelIds.length||!modelIds.every(xpStagedAircraftSupported))throw Error("Distinct supported native models required");
 const target=DESTINATIONS.MMMY,mex=load(mexRaw,{id:42,icao:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072}),mty=load(destRaw,target.airport);
 const extended=munichRaw!==null;
 if(extended&&modelIds.length!==(sevenDay?10:5))throw Error("Three-airport fixture requires five distinct native models");
 const muc=extended?load(munichRaw,{...DESTINATIONS.EDDM.airport,id:44}):null;
 const finish=sevenDay?start+7*DAY:extended?start+3*DAY:end;
 const home=mex.airport,ground={42:mex.pack,43:mty.pack,...(muc?{44:muc.pack}:{})},runways={42:xpDepartureRunways(mex.source),43:xpDepartureRunways(mty.source),...(muc?{44:xpDepartureRunways(muc.source)}:{})};
 const homePairs=[],mtyPairs=[],mucPairs=[],fleet=[],routes=[],assignments={},carriers={},cases=[],occupied=[],preflight=[];
 if(mex.source.stands[57]?.name!=="T2 Gate 67")throw Error("Exact Gate 67 source identity changed");
 let expectedLegs=0;
 for(const [i,modelId] of modelIds.entries()){
  const long=extended&&(i===3||i===4),station=long?muc:mty,dest=station.airport,destPairs=long?mucPairs:mtyPairs,stationTarget=long?DESTINATIONS.EDDM:target;
  const legPlan=runwayConflict?xpEnduranceLegPlan().slice(0,2).map((l,j)=>({...l,days:[0],departure:i===1&&j===0?(runwayConflict==="final"?"07:55":"07:47"):i===1&&j===1?"12:00":l.departure})):sevenDay?xpSevenDayLegPlan(long):conditionalTransfer?xpEnduranceLegPlan().slice(0,i===0?3:2).map((l,j)=>({...l,days:[0],departure:i===1&&j===1?"12:10":l.departure})):long?[{departure:"06:00",days:[0],reverse:false,blockMinutes:840},{departure:"06:00",days:[1],reverse:true,blockMinutes:840}]:xpEnduranceLegPlan().map(l=>({...l,days:extended?[0,1,2]:l.days}));
  expectedLegs+=legPlan.reduce((n,r)=>n+r.days.length,0);
  const id=i+1;
  const exact=i===0?"xp-stand/57":modelId==="a320-200"?a320HomeStandId:null;
  if(modelId==="a320-200"&&exact&&mex.source.stands[Number(exact.split("/")[1])]?.name!=="T1 Gate "+exact.split("/")[1])throw Error("Exact T1 gate source identity changed");
  const a=pair(mex,s=>/57A/i.test(s.label),["05R","23L","05L","23R"],modelId,0,exact,homePairs);
  const b=pair(station,stationTarget.preferred,stationTarget.runways,modelId,0,null,destPairs);
  homePairs.push({modelId,stand:a.stand});destPairs.push({modelId,stand:b.stand});
  // Keep the original primary (including the F03 regression). Additional
  // options must each pass the exact same independent arrival/departure
  // geometry and avoid the other staged parked envelopes.
  const extras=[];
  if(!long&&modelId==="787-9")for(let j=0;j<additionalDestStands;j++){
   try{
    const p=pair(mty,target.preferred,target.runways,modelId,0,null,destPairs);
    extras.push(p);destPairs.push({modelId,stand:p.stand});
    preflight.push({modelId,icao:mty.airport.icao,stand:p.stand.label,standId:p.stand.id,runwayEnd:p.dep.runwayEnd,alternative:true,attempts:p.attempts});
   }catch(e){if(!e.preflight)throw e;preflight.push({modelId,icao:mty.airport.icao,alternative:true,unavailable:true,reason:e.message});break;}
  }
  for(const [x,p] of [[mex,a],[station,b]])preflight.push({modelId,icao:x.airport.icao,stand:p.stand.label,standId:p.stand.id,runwayEnd:p.dep.runwayEnd,attempts:p.attempts});
  fleet.push({id,modelId,location:home,acquiredAt:start,registration:["XA-TST","XA-TSB","XA-TSC","XA-TSD","XA-TSE","XA-TSF","XA-TSG","XA-TSH","XA-TSI","XA-TSJ"][i],options:{},maxTaxiSpeedKt:22,testFunded:true});
  carriers[id]="TST";occupied.push({aircraftId:id,airportId:42,stand:a.dep.stand});
  const trial=(origin,destination)=>({originId:origin,destinationId:destination,destinationFetchedAt:ground[destination].fetchedAt,modelId,landingAndExit:true,arrivalTaxi:true,operational:false,productionReady:false});
  const arrivalPool={...b.arrival,stands:[b.stand,...extras.map(p=>p.stand)]};
  // In this isolated handover scenario the B789 returns to the B77W\x27s
  // exact Gate67 after the B77W\x27s third scheduled departure. Independently
  // stage that model/stand; do not assume interchangeability or alter parking.
  const transfer=conditionalTransfer&&i===1?pair(mex,()=>false,["05R","23L","05L","23R"],modelId,0,"xp-stand/57"):null;
  if(transfer)preflight.push({modelId,icao:home.icao,stand:transfer.stand.label,standId:transfer.stand.id,runwayEnd:transfer.dep.runwayEnd,conditionalTransfer:true,attempts:transfer.attempts});
  cases.push({departure:a.dep,arrival:arrivalPool,air:trial(42,dest.id)},{departure:b.dep,arrival:transfer?.arrival??a.arrival,air:trial(dest.id,42)});
  for(const p of extras)cases.push({departure:p.dep,arrival:a.arrival,air:trial(dest.id,42),arrivalScope:false});
  for(const [j,l] of legPlan.entries()){
   const routeId=routes.length+1,[h,m]=l.departure.split(":").map(Number),minute=h*60+m+i*5;
   const departure=String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
   routes.push({id:routeId,origin:l.reverse?dest:home,destination:l.reverse?home:dest,flightNumber:String(101+i*10+j),departure,days:l.days,timeBasis:"utc",modelIds:[modelId],blockMinutes:l.blockMinutes,enabled:true,motionMode:"performance",configuredAt:start-DAY});
   assignments[routeId]=id;
  }
 }
 const stands={42:homePairs.map(p=>p.stand),43:mtyPairs.map(p=>p.stand),...(muc?{44:mucPairs.map(p=>p.stand)}:{})};
 const mappedAirports=[home,mty.airport,...(muc?[muc.airport]:[])];
 const profile={airlineIcao:"TST",homebase:home,fleet,routes,airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true};
 const scenario={profile,assignments,carriers,mappedAirports};
 const ctx={profile,data:mex.pack,groundByAirport:ground,mappedAirports,environmentAt:at=>({wall:at,runways,winds:{},stands,runwayConditions:{42:"Dry",43:"Dry",...(muc?{44:"Dry"}:{})}}),towerEnabled:true,departureEnabled:true,centerEnabled:true,approachEnabled:true,landingEnabled:true,runwayExitEnabled:true,taxiInEnabled:true,earlyStandEnabled:true,xpStagingCases:cases,xpRecoverySources:{42:mex,43:mty,...(muc?{44:muc}:{})}};
 const initial=initLiveProgressiveDayFromOccupancy(scenario,occupied,start,finish);
 return {start,end:finish,scenario,ctx,initial,preflight,expectedLegs};
}
