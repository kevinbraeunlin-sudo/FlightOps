// Browser adapter; the simulation worker imports the pure clock core instead.
import {flightEnvironment} from "./flightEnvironment.js";
import {transition as transitionCore} from "./clockCore.js";
export {VERSION,MAX_LOG,validTime,createState,TIME_RATES,validRate,gameTime,backup} from "./clockCore.js";
export function transition(s,action,now){return transitionCore(s,action,now,flightEnvironment(now,s.airlineProfile));}
