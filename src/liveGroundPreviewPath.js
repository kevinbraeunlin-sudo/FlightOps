// Reconstruct exactly the authoritative live taxi path at a checkpoint.
// Shared by Ground movement and developer ghost stand admission.
import {liveGroundPath} from "./liveAircraftGround.js";
import {exitGroundPath} from "./progressiveRunwayExit.js";
export function liveGroundPreviewPath(t,g){
 if(g.motion?.kind==="exit ground")return exitGroundPath(g.landing.exit);
 if(g.taxiIn)return liveGroundPath(g.taxiIn.points,t.modelId,g.taxiIn.speedKt,false,false,g.taxiIn.maxTaxiSpeedKt??null);
 const reverse=g.stage==="Pushback";
 return liveGroundPath(reverse?g.reverse:g.taxi.points,t.modelId,reverse?g.speedKt:g.taxi.speedKt,reverse,false,g.taxi?.maxTaxiSpeedKt??null);
}
