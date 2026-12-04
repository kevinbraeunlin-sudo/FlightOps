import {AIRBUS_PROFILES} from "./airbusProfiles.js";
const types={BCS3:"a220-300",A318:"a318-100",A319:"a319-100",A320:"a320-200",A20N:"a320neo",A321:"a321-200",A21N:"a321neo",A332:"a330-200",A333:"a330-300",A338:"a330-800neo",A339:"a330-900neo",A359:"a350-900",A35K:"a350-1000",A388:"a380-800"};
export const AIRCRAFT_ICON_PATHS=new Set(Object.keys(types).map(icao=>"aircraft-icons/"+icao+".png"));
export function aircraftIconPath(icao){const p="aircraft-icons/"+icao+".png";return AIRCRAFT_ICON_PATHS.has(p)?p:null;}
// metersPerPixel is supplied by the active map at the aircraft location.
// At wide zoom, use a minimum readable length; at close zoom retain true dimensions.
export function aircraftIconSize(icao,metersPerPixel,heading=0,{minLengthPx=24,wingtip}={}){
 const a=AIRBUS_PROFILES[types[icao]];if(!a||!Number.isFinite(metersPerPixel)||metersPerPixel<=0)return null;
 const span=a.geometryNote&&wingtip==="sharklet"?35.8:a.wingspanM;
 const lengthPx=Math.max(minLengthPx,a.lengthM/metersPerPixel);
 return {widthPx:lengthPx*span/a.lengthM,heightPx:lengthPx,rotationDeg:Number.isFinite(heading)?((heading%360)+360)%360:0};
}
