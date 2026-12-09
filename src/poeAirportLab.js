// POE test map owns one state and one clock. No dispatcher snapshot needed.
import {initialStandOccupancy} from "./gatePlanning.js";
import {initLiveProgressiveDayFromOccupancy,advanceLiveProgressiveDay} from "./progressiveLiveLab.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
import {DAY_START,DAY_END,MIN,labWind} from "./airportLabScenario.js";
export function initPoeAirportLab(scenario,environment){
 const occupied=initialStandOccupancy(scenario.profile,DAY_START,environment.stands);
 return initLiveProgressiveDayFromOccupancy(scenario,occupied,DAY_START,DAY_END);
}
export function poeLabTarget(cursor,requested){
 if(!Number.isFinite(requested)||requested<cursor)throw Error("Invalid airport lab checkpoint");
 return Math.floor(Math.min(requested,DAY_END,cursor+60*MIN)/LIVE_STEP_MS)*LIVE_STEP_MS;
}
export function advancePoeAirportLab(state,scenario,environment,requested,change=true){
 const target=poeLabTarget(state.cursor,requested);
 if(target<=state.cursor)return state;
 const home=scenario.profile.homebase,mapped=scenario.mappedAirports??[home];
 return advanceLiveProgressiveDay(state,target,{profile:scenario.profile,data:environment.ground[home.id],mappedAirports:mapped,groundByAirport:environment.ground,dynamicActivation:scenario.dynamicActivation===true,environmentAt:at=>({...environment,wall:at,winds:Object.fromEntries(mapped.map(a=>[a.id,labWind(at,change,a.icao)]))})});
}
