import test from "node:test";
import assert from "node:assert/strict";
import {arrivalWindow,arrivalBoundaryDistance} from "../src/progressiveArrivalWindow.js";
import {offset} from "../src/runwayPlanning.js";
import {liveShape} from "../src/liveAircraftGround.js";
const airport={id:1,lat:48.35,lng:11.78},threshold=airport;
const south=offset(airport,180,1.3);
const northRunway={ident:"08L",threshold,heading:80},southRunway={ident:"08R",threshold:south,heading:80};
const point=(p,h,n)=>offset(p,h,n);
test("approach entry and outbound downwind do not use direct radial final time",()=>{
 const start=point(threshold,170,5),base=point(start,260,15),intercept=point(threshold,260,13);
 const pose={...point(start,80,2),heading:260,groundSpeedKt:220,altitudeFt:6000};
 const a={stage:"Downwind",runway:northRunway,points:{start,base,intercept}};
 assert.ok(arrivalBoundaryDistance(a,pose)>10);
 const r={destinationId:1,groundPreview:{pose,approach:a}},s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:r}};
 // The modeled early-turn path leaves enough time for a 120s departure
 // plus the 30s buffer, but not for an arbitrarily long 180s clearance.
 assert.ok(arrivalWindow(s,airport,{key:"08L/26R"},1,0,120000).allowed);
 assert.equal(arrivalWindow(s,airport,{key:"08L/26R"},1,0,180000).allowed,false);
});
test("fresh Center assignment on independent parallel runway does not block departure",()=>{
 const pose={...point(south,260,15),heading:80,groundSpeedKt:270,altitudeFt:6000};
 const s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:{pose,center:{stage:"Descent"},arrivalIntent:{checkedAt:0,runway:southRunway}}}}};
 const n=liveShape({...threshold,heading:80},"a320neo",airport),q=liveShape({...south,heading:80},"a320neo",airport);
 const plan={key:"08L/26R",shapes:[n]},barriers=[{key:"08R/26L",shape:q}];
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,barriers).allowed,true);
 s.records.a.groundPreview.arrivalIntent.runway=northRunway;
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,barriers).allowed,false);
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,barriers).arrivalRunway,"08L");
});
