// Explicit Node-only isolated candidate overlay. No production/browser import.
// A fresh child process receives exactly one reviewed overlay. Neither the
// checked-out source files nor saved player state are mutated.
import {registerHooks} from "node:module";
import assert from "node:assert/strict";
const {id,overlay}=JSON.parse(process.env.FLIGHTOPS_CANDIDATE_OVERLAY||"null")??{};
assert.ok(process.argv.includes("--boeing-candidate")&&id&&overlay?.boeingCandidateTrial===true,"Explicit candidate test process required");
assert.match(id,/^[a-z0-9-]+$/);
const replace=(s,a,b)=>{assert.ok(s.includes(a),"Candidate loader anchor changed");return s.replace(a,b);};
const profilesUrl=new URL("../src/boeingProfiles.js",import.meta.url).href;
const stagedUrl=new URL("../src/xpStagedAircraft.js",import.meta.url).href;
registerHooks({load(url,context,nextLoad){
 const result=nextLoad(url,context);
 if(url!==profilesUrl&&url!==stagedUrl)return result;
 let source=typeof result.source==="string"?result.source:Buffer.from(result.source).toString("utf8");
 if(url===profilesUrl){
  const anchor="export const BOEING_PROFILES=Object.freeze({...legacyProfiles,...BOEING_NEW_PROFILES});";
  source=replace(source,anchor,"export const BOEING_PROFILES=Object.freeze({...legacyProfiles,...BOEING_NEW_PROFILES,["+JSON.stringify(id)+"]:Object.freeze({...legacyProfiles["+JSON.stringify(id)+"],..."+JSON.stringify(overlay)+"})});");
 }else{
  const anchor='if(!NEW_NATIVE_IDS.includes(id)||m?.profileStatus!=="provisional-game-calibration"||!groundSpeedProfile(id))return false;';
  source=replace(source,anchor,'if((!NEW_NATIVE_IDS.includes(id)&&!(id==='+JSON.stringify(id)+'&&m?.boeingCandidateTrial===true))||m?.profileStatus!=="provisional-game-calibration"||!groundSpeedProfile(id))return false;');
 }
 return {...result,source};
}});
