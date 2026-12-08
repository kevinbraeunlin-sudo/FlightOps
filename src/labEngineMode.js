// Explicit developer-lab execution policy. No production/save dependency.
import {MIN} from "./dispatchConstants.js";
export const LAB_MODES=Object.freeze({
 live:Object.freeze({legacy:false,lifecycle:"live",quantum:1000}),
 legacy:Object.freeze({legacy:true,lifecycle:null,quantum:MIN}),
 scripted:Object.freeze({legacy:false,lifecycle:"scripted",quantum:MIN}),
 compare:Object.freeze({legacy:true,lifecycle:"live",quantum:1000})
});
export function labMode(mode){
 if(!Object.hasOwn(LAB_MODES,mode))throw Error("Unknown airport lab mode");
 return LAB_MODES[mode];
}
export function labCursor(state){
 return labMode(state.mode).lifecycle?state.lifecycle.cursor:state.dispatch.cursor;
}
// Live uses the legacy stand allocator once, then discards its snapshot unless
// comparison was explicitly requested. Scripted mode needs no stand seed.
export function initLabEngines(mode,{initLegacy,initLive,initScripted}){
 const policy=labMode(mode),seed=policy.legacy||policy.lifecycle==="live"?initLegacy():null;
 const lifecycle=policy.lifecycle==="live"?initLive(seed):policy.lifecycle==="scripted"?initScripted():null;
 return {mode,dispatch:policy.legacy?seed:null,lifecycle};
}
// The primary engine owns the clock. Comparison has minute checkpoints for
// legacy and second checkpoints for live. Neither engine is a fallback.
export function stepLabEngines(state,requested,end,{advanceLegacy,advanceLive,advanceScripted}){
 const policy=labMode(state.mode),cursor=labCursor(state);
 if(!Number.isFinite(requested)||requested<cursor)throw Error("Invalid airport lab checkpoint");
 const target=Math.floor(Math.min(requested,end,cursor+60*MIN)/policy.quantum)*policy.quantum;
 if(target<=cursor)return state;
 const lifecycle=policy.lifecycle==="live"?advanceLive(state.lifecycle,target):policy.lifecycle==="scripted"?advanceScripted(state.lifecycle,target):null;
 const legacyTarget=Math.floor(target/MIN)*MIN;
 const dispatch=policy.legacy?(legacyTarget>state.dispatch.cursor?advanceLegacy(state.dispatch,legacyTarget):state.dispatch):null;
 return {...state,dispatch,lifecycle};
}
