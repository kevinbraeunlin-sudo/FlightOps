// Test-only differential reference: exact pre-optimization runway limit.
import {livePose,liveShape,liveSweep} from "../../src/liveAircraftGround.js";
import {protectedFootprintSetsOverlap as hit} from "../../src/aircraftFootprints.js";
import {physicalRunway} from "../../src/runwayIdentity.js";
export function referenceRunwayLimit(path,barriers,origin,selected,from=0,towAttached=false){
 const shapes=barriers.map(b=>b.shape),own=physicalRunway(selected);
 if(!shapes.length)return {distance:0,kind:"unknown runway geometry"};
 if(!Number.isFinite(from)||from<0||from>path.length)return {distance:0,kind:"unknown runway geometry"};
 if(hit([liveShape(livePose(path,from),path.modelId,origin,towAttached)],shapes))return {distance:from,kind:"already inside runway protection"};
 for(let a=from;a<path.length-1e-6;a+=2){const b=Math.min(path.length,a+2),s=liveSweep(path,a,b,origin,false,towAttached);const touching=barriers.filter(r=>hit(s,[r.shape]));if(touching.length)return {distance:a,kind:!path.reverse&&own&&touching.every(r=>r.key===own)?"holding point":"runway crossing required"};}
 return {distance:path.length,kind:path.reverse?"pushback complete":"runway entry not verified"};
}
