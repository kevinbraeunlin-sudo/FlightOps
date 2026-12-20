// Pinned historical evidence; explicit release allowlist is separate.
import {boeingProfileReleased} from "./boeingRelease.js";
const recent=new Set(["737-max-7","737-300","737-500","737-900","737-600","737-200","737-700","737-max-9","737-800","737-400","777-300er","737-100","747-400"]);
const older=new Set(["747-200","757-200","777-200er","777-200lr","777f","787-10","747-100","787-8","787-9","747-300","757-300","767-200er","767-300er","767-200","767-300f","767-300","777-200","777-300","767-400er"]);
const cabin=new Set(["737-max-8","737-max-10","747sp"]);
export function boeingCandidateAcceptance(id){
 if(recent.has(id))return Object.freeze({status:"current-fixture-passed",runId:50518074752,revision:"c9268d5de523e7a7762cb38e4c5aadd217224698",productionActive:boeingProfileReleased(id)});
 if(older.has(id))return Object.freeze({status:"current-fixture-passed",runId:50559954342,revision:"1c0b0ff0c15bdb953244ed9e9a7c6158b1d99d6e",productionActive:boeingProfileReleased(id)});
 if(id==="747-8")return Object.freeze({status:"airport-preflight-blocked",runId:50559954342,revision:"1c0b0ff0c15bdb953244ed9e9a7c6158b1d99d6e",productionActive:false});
 if(cabin.has(id))return Object.freeze({status:"cabin-payload-conflict",runId:null,revision:null,productionActive:false});
 return null;
}
