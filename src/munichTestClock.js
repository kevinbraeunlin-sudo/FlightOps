// Independent developer test clock. Elapsed wall time survives browser timer
// throttling; physics never advances by skipping uncomputed intervals.
import {DAY_START,DAY_END} from "./airportLabScenario.js";
export const MUNICH_TEST_RATES=[1,5,10,30,60,120];
const clamp=x=>Math.max(DAY_START,Math.min(DAY_END,x));
export function createMunichTestClock(wall,rate=10,target=DAY_START,running=true){
 if(!MUNICH_TEST_RATES.includes(rate)||!Number.isFinite(wall)||!Number.isFinite(target))throw Error("Invalid test clock");
 return {anchorWall:wall,anchorTarget:clamp(target),rate,running};
}
export function munichTestTarget(clock,wall){
 return clamp(clock.anchorTarget+(clock.running?Math.max(0,wall-clock.anchorWall)*clock.rate:0));
}
export function setMunichTestClock(clock,wall,{rate=clock.rate,running=clock.running,delta=0}={}){
 return createMunichTestClock(wall,rate,munichTestTarget(clock,wall)+delta,running);
}
export function readMunichTestRecipe(raw,owner){
 try{const x=JSON.parse(raw);if(x?.version!==1||x.owner!==owner||!Number.isInteger(x.count)||x.count<1||x.count>100||typeof x.clock?.running!=="boolean")return null;
 const clock=createMunichTestClock(x.clock.anchorWall,x.clock.rate,x.clock.anchorTarget,x.clock.running);return {count:x.count,clock};
 }catch{return null;}
}