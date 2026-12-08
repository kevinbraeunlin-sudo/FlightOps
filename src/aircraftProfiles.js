// Shared catalogue profile lookup. Aircraft data is separate from movement policy.
import {AIRBUS_PROFILES} from "./airbusProfiles.js";
import {BOEING_PROFILES} from "./boeingProfiles.js";
export const AIRCRAFT_PROFILES=Object.freeze({...AIRBUS_PROFILES,...BOEING_PROFILES});
