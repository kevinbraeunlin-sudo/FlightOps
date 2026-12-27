import {admittedNativeDelivery} from "./nativePackageStore.js";
import {requestPoeGroundTow} from "./poeGroundTow.js";
import {preparePublishedFares,reconcileEconomy,applyEconomyProfile} from "./flightEconomy.js";
import {reconcilePassengerBookings} from "./passengerBookings.js";
import {attachPassengerDemand} from "./passengerDemand.js";
import {POE_LIVE_EDITS,updatePoeNetwork} from "./poeNetworkEdits.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
import {canSelectPoe,startPoeOperations,advancePoeOperations} from "./poeOperations.js";
import {operationsAuthority} from "./operationsAuthority.js";
import {startSavedAirlineTrial,advanceSavedAirlineTrial} from "./savedAirlineTrial.js";
import {parkDeliveredOrder} from "./deliveryParking.js";
import {requestLegacyGroundTow} from "./legacyGroundTow.js";
import {startDispatch,advanceDispatch,dispatchView,canStartDispatch} from "./dispatcher.js";
import {preset,configuration,getDifficulty} from "./gameConfig.js";
import {getAirline,validateDraft,validateProfile} from "./airlines.js";
import {changeTemplate} from "./aircraftOrder.js";
import {saveAirlineCabin} from "./airlineCabins.js";
import {purchaseAircraft,purchaseAircraftBatch,purchaseAircraftCart,changeAircraftLivery,changeAircraftCabin,changeAircraftTaxiSpeed} from "./fleet.js";
import {validateOperationsMode,setOperationsMode} from "./operations.js";
import {changeAirportPreference,migrateAirportLibrary,sharedAirportPreferences,attachSharedAirportPreferences,validateAirportPreferences,mergeAirportLibraries} from "./airportPreferences.js";
import {saveGroundProfile,validateOwnedSchedule} from "./groundTiming.js";
import {addTypeToRoutes} from "./bulkRouteTypes.js";
import {saveSchedule,removeSchedule} from "./schedule.js";
import {saveGuidedWeek,assertGuidedAssignments} from "./guidedRoutePlanning.js";
import {planProgressiveRotations} from "./progressiveRotation.js";
import {openRoutePair} from "./routeGroups.js";
import {setDirectionFares,applyPoeFareEdit} from "./routeFareEdits.js";
import {validateHomebase} from "./homebase.js";
import {validateZone} from "./timezone.js";
export const VERSION = "0.0.1";
export const MAX_LOG = 50;
export const validTime = n => Number.isSafeInteger(n) && n >= Date.UTC(2000,0,1) && n <= Date.UTC(2100,0,1);
export function createState(now) { return {version:VERSION, revision:0, mode:"real", paused:false, anchorGame:now, anchorReal:now, airportZone:"America/Mexico_City", airlineName:"My Airline", airlineDraft:null, airlineProfile:null, airportLibrary:[], logs:[]}; }
export const TIME_RATES=Object.freeze([1,2,5,10]);
export const validRate=r=>TIME_RATES.includes(r);
export function gameTime(s, now) { return s.mode==="real"?now:s.paused?s.anchorGame:s.anchorGame+Math.max(0,now-s.anchorReal)*(s.timeRate??1); }
export function transition(s, action, now, environment=null) {
  s=migrateAirportLibrary(s);
  let t=gameTime(s,now);
  const liveEdit=!!s.poeOperations&&POE_LIVE_EDITS.includes(action.type),towEdit=!!s.poeOperations&&action.type==="requestGroundTow";
  if(liveEdit||towEdit){
   if(t<s.poeOperations.lifecycle.cursor)throw Error("Return to the saved POE time before editing");
   const target=Math.floor(t/LIVE_STEP_MS)*LIVE_STEP_MS;
   if(target-s.poeOperations.lifecycle.cursor>60*60000)throw Error("POE is catching up. Try again after synchronization.");
   const runtime=advancePoeOperations(s.poeOperations,environment,target);
   const applied=applyEconomyProfile(s.airlineProfile,runtime);s={...s,airlineProfile:applied.profile,poeOperations:applied.runtime};t=runtime.lifecycle.cursor;
  }
  if(s.poeOperations&&!liveEdit&&!towEdit&&!["openRoute","syncDispatcher","settings","developer","pause","resume","advance","setTime","real","setTimeRate","newGame","changeAircraftTaxiSpeed","saveAirlineCabin"].includes(action.type))throw Error("POE is active: fleet, schedules and airport profiles are locked in this first release. Keep your backup; live network editing is not yet supported.");
  if(s.poeMode&&!s.poeOperations&&s.airlineProfile?.dispatch){if(!canSelectPoe(s.airlineProfile))throw Error("Cannot stage an already operating legacy airline");const d=s.airlineProfile.dispatch;s={...s,airlineProfile:{...s.airlineProfile,dispatch:{...d,cursor:Math.max(t,d.cursor)}}};}

  // Planning-only configuration edits use the last valid dispatch checkpoint.
  // They never run ground simulation or rewrite already assigned flights as a side effect of saving.
  const changes=["setDirectionFares","addTypeToRoutes","saveSchedule","saveGuidedWeek","removeSchedule","saveGroundProfile","purchaseAircraft","purchaseAircraftBatch","purchaseAircraftCart","changeAircraftCabin","changeAircraftLivery","setOperationsMode","setStandPolicy","toggleStandExclusion","togglePreferredStand","assignParkedStand","requestGroundTow","saveTaxiPreference","removeTaxiPreference","saveGateProfile","removeGateProfile","saveStandDeparture","setStandCode","saveAircraftGateRules"];
  if(!s.poeMode&&s.airlineProfile?.dispatch&&changes.includes(action.type)){
   const d=s.airlineProfile.dispatch;
   if(t<d.cursor)throw Error("Return to the dispatcher time or reset the dispatcher before editing operations.");
   const dispatch=advanceDispatch(s.airlineProfile,d,t,environment);
   if(dispatch.cursor<t)throw Error("Dispatcher is catching up. Try again after synchronization.");
   if(["changeAircraftCabin","changeAircraftLivery"].includes(action.type)&&dispatchView({...s.airlineProfile,dispatch},t).tails.some(x=>x.id===action.id&&x.status!=="Parked"))throw Error("Aircraft must be parked and available.");
   s={...s,airlineProfile:{...s.airlineProfile,dispatch}};
  }
  if(Object.keys(s.airlineProfile?.dispatch?.groundTows??{}).length&&["purchaseAircraft","purchaseAircraftBatch","purchaseAircraftCart","saveStandDeparture","setStandCode","saveAircraftGateRules","resetDispatcher"].includes(action.type))throw Error("Wait for the ground tow to finish before changing fleet or stand geometry.");
  let n={...s}, detail="";
  switch(action.type){
    case "selectPoeEngine": {if(action.enabled!==true&&action.enabled!==false||action.confirmed!==true||!canSelectPoe(s.airlineProfile)||s.poeTrial)throw Error("Choose POE before flight operations and discard any isolated trial first");if(action.enabled)n.poeMode=true;else delete n.poeMode;detail=action.enabled?"POE selected":"Legacy selected";break;}
    case "startPoeOperations": {if(!s.poeMode||s.poeOperations||s.poeTrial||action.confirmed!==true)throw Error("Select POE and confirm start first");n.poeOperations=startPoeOperations(s.airlineProfile,environment,t);const {dispatch,...profile}=s.airlineProfile;n.airlineProfile=profile;detail="POE authoritative";break;}
    case "startAirlineTrial": {if(s.poeMode)throw Error("Switch to legacy setup before starting an isolated trial");if(s.poeTrial)throw Error("Discard the existing trial first");if(action.confirmed!==true)throw Error("Confirm isolated trial");n.poeTrial=startSavedAirlineTrial(s.airlineProfile,environment,t);detail="Isolated airline trial";break;}
    case "syncAirlineTrial": {if(!s.poeTrial)throw Error("No saved airline trial");const target=t;if(target<s.poeTrial.lifecycle.cursor)throw Error("Game time precedes trial checkpoint");n.poeTrial=advanceSavedAirlineTrial(s.poeTrial,environment,target);break;}
    case "discardAirlineTrial": {if(action.confirmed!==true)throw Error("Confirm trial discard");delete n.poeTrial;detail="Isolated trial removed";break;}
    case "startDispatcher": {if(s.poeMode)throw Error("Use Start POE operations");if(!s.airlineProfile||s.airlineProfile.dispatch)throw Error("Dispatcher already started or no airline");n.airlineProfile=validateProfile({...s.airlineProfile,dispatch:startDispatch(s.airlineProfile,t)});break;}
    case "resetDispatcher": {if(s.poeMode)throw Error("POE does not support legacy reset");if(!s.airlineProfile?.dispatch||action.confirmed!==true)throw Error("Confirm dispatcher reset");const {dispatch,...profile}=s.airlineProfile;n.airlineProfile=validateProfile(canStartDispatch(profile)?{...profile,dispatch:startDispatch(profile,t)}:profile);break;}
    case "syncDispatcher": {const active=operationsAuthority(s);if(active.kind==="poe-setup")throw Error("Start POE operations first");if(active.kind==="poe"){n.poeOperations=advancePoeOperations(active.poeRuntime,environment,t);break;}const p=active.profile;if(!p||!active.legacyCheckpoint&&!canStartDispatch(p))throw Error("Acquire an aircraft first");n.airlineProfile=validateProfile({...p,dispatch:advanceDispatch(p,active.legacyCheckpoint||startDispatch(p,t),t,environment)});break;}
    case "setTimeRate": {if(!validRate(action.rate))throw Error("Invalid simulation speed");if(s.mode==="real"&&action.rate===1)break;const {timeRate,...old}=n;n={...old,mode:"developer",paused:s.mode==="developer"&&s.paused,anchorGame:t,anchorReal:now,...(action.rate===1?{}:{timeRate:action.rate})};detail=action.rate+"x";break;}
    case "developer": if(s.mode==="developer") throw Error("Already in developer mode"); n={...n,mode:"developer",paused:true,anchorGame:t,anchorReal:now}; break;
    case "real": {const {timeRate,...old}=n;n={...old,mode:"real",paused:false,anchorGame:now,anchorReal:now};break;}
    case "pause": case "resume": case "advance": case "setTime":
      if(s.mode!=="developer") throw Error("Developer mode required");
      n.anchorGame=t;n.anchorReal=now;
      if(action.type==="pause")n.paused=true;
      if(action.type==="resume")n.paused=false;
      if(action.type==="advance"){if(!Number.isSafeInteger(action.minutes)||Math.abs(action.minutes)>10080)throw Error("Invalid time step"); n.anchorGame+=action.minutes*60000; detail=String(action.minutes)+" min";}
      if(action.type==="setTime"){if(!validTime(action.time))throw Error("Invalid UTC date");n.anchorGame=action.time;detail=new Date(action.time).toISOString();}
      if(!validTime(n.anchorGame))throw Error("Time outside supported range");
      break;
    case "selectAirline": {if(s.airlineProfile)throw Error("Airline already founded");const airline=getAirline(action.airlineIcao);if(!airline)throw Error("Unknown airline");n.airlineDraft={airlineIcao:airline.icao,step:"difficulty",operationsMode:"hub"};detail=airline.icao;break;}
    case "clearAirline": if(s.airlineProfile)throw Error("Airline already founded");n.airlineDraft=null;break;
case "selectDifficulty": {if(s.airlineProfile||s.airlineDraft?.step!=="difficulty")throw Error("Select an airline first");const p=s.airlineDraft,c=p.difficulty===action.difficulty?configuration(p.difficulty,p.settings,p.reputation):preset(action.difficulty);n.airlineDraft=validateDraft({airlineIcao:p.airlineIcao,step:"settings",operationsMode:p.operationsMode,...c});detail=c.difficulty;break;}
case "configureGame": {if(s.airlineProfile||s.airlineDraft?.step!=="settings")throw Error("Select difficulty first");const c=configuration(s.airlineDraft.difficulty,action.settings,action.reputation);n.airlineDraft=validateDraft({...s.airlineDraft,...c,operationsMode:validateOperationsMode(action.operationsMode??s.airlineDraft.operationsMode,"hub"),step:"homebase"});break;}
case "selectDraftHomebase": {if(s.airlineProfile||s.airlineDraft?.step!=="homebase")throw Error("Choose game settings first");const homebase=validateHomebase(action.homebase);if(!homebase?.zone)throw Error("Choose an airport with a known time zone");n.airlineDraft=validateDraft({...s.airlineDraft,homebase,step:"review"});detail=homebase.ident;break;}
case "setupBack": {if(s.airlineProfile||!s.airlineDraft)throw Error("No setup in progress");const step=s.airlineDraft.step;n.airlineDraft=step==="difficulty"?null:validateDraft({...s.airlineDraft,step:step==="review"?"homebase":step==="homebase"?"settings":"difficulty"});break;}
case "newGame": {if(!s.airlineProfile||action.confirmed!==true)throw Error("Confirm new game first");detail="Previous airline: "+s.airlineProfile.airlineIcao;n.airlineProfile=null;n.airlineDraft=null;delete n.poeTrial;delete n.poeMode;delete n.poeOperations;n.airlineName="My Airline";break;}
case "foundPoeAirline":
case "foundAirline": {if(s.airlineProfile||s.airlineDraft?.step!=="review")throw Error("Complete airline setup first");const draft=validateDraft(s.airlineDraft);if(!draft.homebase?.zone)throw Error("Select your permanent homebase first");const d=getDifficulty(draft.difficulty),a=getAirline(draft.airlineIcao);n.airlineProfile=validateProfile({...draft,createdAt:t,startingCapital:d.capital,balance:d.capital,airportPreferences:s.airportLibrary});n.airportZone=draft.homebase.zone;n.airlineDraft=null;n.airlineName=a.name;if(action.type==="foundPoeAirline")n.poeMode=true;detail=a.icao+" / "+d.id;break;}
    case "setHomebase": {if(!s.airlineProfile)throw Error("Found an airline first");if(s.airlineProfile.homebase)throw Error("The founding homebase is permanent");const homebase=validateHomebase(action.homebase);if(!homebase?.zone)throw Error("Select an airport with a known time zone");n.airlineProfile=validateProfile({...s.airlineProfile,homebase});detail=homebase.ident;break;}
    case "setUnlimitedTestFunds": {if(!s.airlineProfile||typeof action.enabled!=="boolean")throw Error("Invalid test budget setting");n.airlineProfile=validateProfile({...s.airlineProfile,unlimitedTestFunds:action.enabled});detail=action.enabled?"Enabled":"Disabled";break;}
    case "purchaseAircraft": {if(!s.airlineProfile)throw Error("Found an airline first");const p=s.airlineProfile,order=purchaseAircraft(p,action,t);n.airlineProfile=validateProfile(admittedNativeDelivery(p,order,action,environment)??(!liveEdit&&action.deliveryStandIds!==undefined?parkDeliveredOrder(p,order,t,action.deliveryStandIds,environment?.stands?.[p.homebase.id]):order));const a=n.airlineProfile.fleet.at(-1);detail=a.registration+" / "+a.modelId+" / USD "+a.pricePaid;break;}
    case "purchaseAircraftCart": {if(!s.airlineProfile)throw Error("Found an airline first");const p=s.airlineProfile,order=purchaseAircraftCart(p,action,t);n.airlineProfile=validateProfile(admittedNativeDelivery(p,order,action,environment)??(!liveEdit?parkDeliveredOrder(p,order,t,action.deliveryStandIds,environment?.stands?.[p.homebase.id]):order));detail=action.orders.length+" configurations / "+action.deliveryStandIds.length+" aircraft";break;}
    case "purchaseAircraftBatch": {if(!s.airlineProfile)throw Error("Found an airline first");const p=s.airlineProfile,order=purchaseAircraftBatch(p,action,t);n.airlineProfile=validateProfile(admittedNativeDelivery(p,order,action,environment)??(!liveEdit&&action.deliveryStandIds!==undefined?parkDeliveredOrder(p,order,t,action.deliveryStandIds,environment?.stands?.[p.homebase.id]):order));detail=action.modelId+" / "+action.registrations.length+" aircraft";break;}
    case "saveAircraftTemplate": case "removeAircraftTemplate": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(changeTemplate(s.airlineProfile,action));detail=action.modelId;break;}
    case "saveAirlineCabin": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(saveAirlineCabin(s.airlineProfile,action));if(s.poeOperations){const runtime=s.poeOperations;n.poeOperations={...runtime,scenario:{...runtime.scenario,profile:{...runtime.scenario.profile,airlineCabins:n.airlineProfile.airlineCabins}}};}detail=action.modelId;break;}
    case "changeAircraftLivery": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(changeAircraftLivery(s.airlineProfile,action));detail=String(action.id);break;}
    case "changeAircraftTaxiSpeed": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(changeAircraftTaxiSpeed(s.airlineProfile,action));if(s.poeOperations){const runtime=s.poeOperations,profile=changeAircraftTaxiSpeed(runtime.scenario.profile,action);n.poeOperations={...runtime,scenario:{...runtime.scenario,profile}};}detail=String(action.id)+" / "+action.speedKt+" kt";break;}
     case "changeAircraftCabin": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(changeAircraftCabin(s.airlineProfile,action));detail=String(action.id);break;}
    case "setDirectionFares": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(setDirectionFares(s.airlineProfile,action));detail=action.originId+" → "+action.destinationId+" / "+action.routeIds.length+" schedules";break;}
    case "openRoute": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(openRoutePair(s.airlineProfile,action.origin,action.destination));detail="Opened route "+action.origin.ident+" / "+action.destination.ident;break;}
    case "saveGuidedWeek": {if(!s.airlineProfile)throw Error("Found an airline first");const p=s.airlineProfile; n.airlineProfile=validateProfile(saveGuidedWeek(p,action,s.revision,t));if(!liveEdit){const opts={strictHub:true,allowProjectedDelay:true};assertGuidedAssignments(p,n.airlineProfile,planProgressiveRotations(n.airlineProfile,null,t,t+7*86400000,opts).rows,planProgressiveRotations(p,null,t,t+7*86400000,opts).rows);}detail=action.rows.length+" weekly rotations";break;}
    case "saveSchedule": {if(!s.airlineProfile)throw Error("Found an airline first");const route=action.route,old=s.airlineProfile.routes?.find(r=>r.id===route?.id);if(!old||route.enabled!==false||JSON.stringify(old.modelIds)!==JSON.stringify(route.modelIds))validateOwnedSchedule(s.airlineProfile,route);if(action.returnRoute)validateOwnedSchedule(s.airlineProfile,action.returnRoute);n.airlineProfile=validateProfile(saveSchedule(s.airlineProfile,action,s.revision,t));detail="Flight "+action.route.flightNumber;break;}
    case "addTypeToRoutes": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(addTypeToRoutes(s.airlineProfile,action,t));detail=action.modelId+" · "+action.routeKeys.length+" routes";break;}
    case "removeSchedule": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(removeSchedule(s.airlineProfile,action));detail=String(action.id);break;}
    case "setOperationsMode": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(setOperationsMode(s.airlineProfile,action.operationsMode));detail=n.airlineProfile.operationsMode;break;}
    case "requestGroundTow": {if(s.poeOperations)n.poeOperations=requestPoeGroundTow(s.poeOperations,environment,action);else {const p=s.airlineProfile;if(!p?.dispatch||s.poeMode)throw Error("Start operations first");n.airlineProfile=validateProfile({...p,dispatch:requestLegacyGroundTow(p,p.dispatch,environment,action)});}detail=String(action.standId);break;}
    case "assignParkedStand": {const p=s.airlineProfile;if(!p?.dispatch)throw Error("No dispatcher");n.airlineProfile=validateProfile({...p,dispatch:requestLegacyGroundTow(p,p.dispatch,environment,{...action,confirmed:true})});detail=String(action.standId);break;}
    case "saveGroundProfile": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(saveGroundProfile(s.airlineProfile,action.profile));detail=action.profile.modelId;break;}
    case "saveAircraftGateRules": case "setStandCode": case "saveStandDeparture": case "setStandPolicy": case "toggleStandExclusion": case "togglePreferredStand": case "saveTaxiPreference": case "removeTaxiPreference": case "saveGateProfile": case "removeGateProfile": case "saveOperatingRule": case "removeOperatingRule": case "saveOperatingConfiguration": case "removeOperatingConfiguration": {if(!s.airlineProfile)throw Error("Found an airline first");n.airlineProfile=validateProfile(changeAirportPreference(s.airlineProfile,action));detail="Airport "+action.airportId;break;}
    case "importAirportLibrary": {
      if(action.backup?.format!=="flightops-airports"||action.backup.schema!==1)throw Error("Invalid airport library backup");
      const incoming=validateAirportPreferences(action.backup.airports);
      if(incoming.some(p=>p.taxiRoutes.some(t=>t.routeId!=null)))throw Error("Airport library cannot contain flight-specific routes");
      n.airportLibrary=validateAirportPreferences(mergeAirportLibraries(s.airportLibrary,incoming));n.airlineProfile=attachSharedAirportPreferences(s.airlineProfile,n.airportLibrary);detail="Shared airports imported";break;}
    case "settings":
      if(typeof action.airlineName!=="string"||!action.airlineName.trim()||action.airlineName.length>80)throw Error("Invalid airline name");
      if(typeof action.airportZone!=="string"||action.airportZone.length>80)throw Error("Invalid time zone");
      validateZone(action.airportZone);
      n.airlineName=s.airlineProfile?getAirline(s.airlineProfile.airlineIcao).name:action.airlineName.trim();n.airportZone=action.airportZone;break;
    case "restore":
      {const b=action.backup;if(!b||b.version!==VERSION||!validTime(b.gameTime)||!["real","developer"].includes(b.mode)||typeof b.paused!=="boolean"||b.timeRate!=null&&(!validRate(b.timeRate)||b.mode==="real"&&b.timeRate!==1))throw Error("Invalid backup");
      if(typeof b.airlineName!=="string"||!b.airlineName.trim()||b.airlineName.length>80||typeof b.airportZone!=="string"||b.airportZone.length>80)throw Error("Invalid backup settings");
      validateZone(b.airportZone);
      const {timeRate,...old}=n;n={...old,...(b.mode==="developer"&&b.timeRate>1?{timeRate:b.timeRate}:{}),mode:b.mode,paused:b.mode==="developer"&&b.paused,anchorGame:b.mode==="real"?now:b.gameTime,anchorReal:now,airlineName:b.airlineName.trim(),airportZone:b.airportZone};break;}
    default: throw Error("Unknown action");
  }
  n.airportLibrary=action.type==="importAirportLibrary"?n.airportLibrary:n.airlineProfile?sharedAirportPreferences(n.airlineProfile.airportPreferences):s.airportLibrary;
  n.airlineProfile=attachSharedAirportPreferences(n.airlineProfile,n.airportLibrary);
  if(liveEdit&&action.type==="setDirectionFares")n.poeOperations=applyPoeFareEdit(s.poeOperations,n.airlineProfile);
  else if(liveEdit)n.poeOperations=reconcileEconomy(reconcilePassengerBookings(preparePublishedFares(attachPassengerDemand(updatePoeNetwork(s.poeOperations,n.airlineProfile,environment,action),s.poeOperations),s.poeOperations),s.poeOperations,{edited:true}),s.poeOperations);
  if(liveEdit&&action.type==="saveGuidedWeek")assertGuidedAssignments(s.airlineProfile,n.airlineProfile,Object.values(n.poeOperations.lifecycle.records),Object.values(s.poeOperations.lifecycle.records));
  if(n.poeOperations?.economyVersion!=null){const applied=applyEconomyProfile(n.airlineProfile,n.poeOperations);n.airlineProfile=applied.profile;n.poeOperations=applied.runtime;}
  n.revision=s.revision+1;
  n.logs=["syncDispatcher","syncAirlineTrial"].includes(action.type)?s.logs:[{at:now,gameAt:gameTime(n,now),type:action.type,detail},...s.logs].slice(0,MAX_LOG);
  return n;
}
export function backup(s,now){return {version:VERSION,mode:s.mode,paused:s.paused,...(s.mode==="developer"&&s.timeRate>1?{timeRate:s.timeRate}:{}),gameTime:gameTime(s,now),airportZone:s.airportZone,airlineName:s.airlineName};}
