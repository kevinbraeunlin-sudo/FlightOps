// The saved state selects exactly one live operations authority. A staged
// legacy checkpoint may supply parked aircraft for POE setup, never live sync.
// No new saved fields, fallback engine, or simulation state is introduced.
import {needsDispatchSync} from "./dispatcher.js";
import {replayPriority} from "./dispatchPresentation.js";

export function operationsAuthority(state){
 const profile=state?.airlineProfile??null;
 const legacyCheckpoint=profile?.dispatch??null;
 const poeSelected=!!state?.poeMode,poeRuntime=state?.poeOperations??null;
 const kind=!profile?"none":poeSelected?(poeRuntime?"poe":"poe-setup"):"legacy";
 const checkpoint=kind==="poe"?poeRuntime.lifecycle:kind==="legacy"?legacyCheckpoint:null;
 return {kind,profile,poeSelected,poeRuntime,legacyCheckpoint,checkpoint,cursor:checkpoint?.cursor??null,
  legacyForecast:kind==="legacy"&&!!legacyCheckpoint,canTow:kind==="poe"||kind==="legacy"&&!!legacyCheckpoint};
}

export function automaticSyncDue(authority,target,paused=false){
 const {kind,profile,checkpoint}=authority;
 if(kind==="poe")return target>=checkpoint.cursor&&target-checkpoint.cursor>=(paused?1000:5000);
 if(kind!=="legacy")return false;
 if(checkpoint&&target<checkpoint.cursor)return false;
 return needsDispatchSync(profile,target)||!!checkpoint&&Math.floor(target/60000)*60000>checkpoint.cursor;
}

export function legacyForecastEligible(authority,now){
 const d=authority.legacyCheckpoint;
 return authority.legacyForecast&&!Object.keys(d.groundTows??{}).length&&
  !!authority.profile.routes?.some(r=>r.enabled)&&now>=d.cursor&&d.cursor>=Math.floor(now/60000)*60000;
}

export function interruptForecastForSync(authority,target){
 return !!Object.keys(authority.checkpoint?.groundTows??{}).length||replayPriority(authority.cursor,target);
}
