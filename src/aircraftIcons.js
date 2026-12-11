import {AIRCRAFT_PROFILES} from "./aircraftProfiles.js";
import {BOEING_ICON_TYPES} from "./boeingProfiles.js";
const types={BCS3:"a220-300",A318:"a318-100",A319:"a319-100",A320:"a320-200",A20N:"a320neo",A321:"a321-200",A21N:"a321neo",A332:"a330-200",A333:"a330-300",A338:"a330-800neo",A339:"a330-900neo",A359:"a350-900",A35K:"a350-1000",A388:"a380-800",CRJ2:"crj-200",CRJ7:"crj-700",CRJ9:"crj-900",CRJX:"crj-1000",...BOEING_ICON_TYPES};
// Display-only reference dimensions: MHI CRJ family product page.
// https://www.mhi.com/business/products-services/aviation/aircraft-aftermarket-service/crj
// CRJ900 already has an operational profile; keep that same geometry.
// No operational profile is implied by these display dimensions.
const displayGeometry=Object.freeze({"crj-200":{lengthM:26.77,wingspanM:21.21},"crj-700":{lengthM:32.3,wingspanM:23.2},"crj-1000":{lengthM:39.1,wingspanM:26.2}});
export const AIRCRAFT_ICON_PATHS=new Set(Object.keys(types).map(icao=>"aircraft-icons/"+icao+".png"));
// Bundled assets are fallbacks; imported icons always take precedence.
export function bundledAircraftIcon(path){return path==="aircraft-icons/A388.png"?"aircraft-icons/A388-v2.svg":null;}
// Keep a single source-selection policy across online, offline and preview renderers.
export async function resolveAircraftIcon(path,readImage,baseUrl,createObjectURL=blob=>URL.createObjectURL(blob)){
 if(!path)return "";
 const blob=await Promise.resolve().then(()=>readImage(path)).catch(()=>null);
 return blob?createObjectURL(blob):baseUrl+(bundledAircraftIcon(path)||path);
}
export function aircraftIconPath(icao){const p="aircraft-icons/"+String(icao||"").toUpperCase()+".png";return AIRCRAFT_ICON_PATHS.has(p)?p:null;}
// metersPerPixel is supplied by the active map at the aircraft location.
// At wide zoom retain the readable minimum; optional airport detail magnification
// smoothly increases to 1.5x at 0.5 m/px, returning to true scale at 0.125 m/px.
// A common multiplier preserves the relative dimensions of aircraft types.
export function airportDetailMagnification(mpp){
 if(!Number.isFinite(mpp)||mpp<=0)return 1;
 return 1+0.5*Math.max(0,1-Math.abs(Math.log2(mpp/0.5))/2);
}
export function aircraftIconSize(icao,metersPerPixel,heading=0,{minLengthPx=24,wingtip,detailZoom=false,ground=false,aglFt}={}){
 const id=types[String(icao||"").toUpperCase()],a=AIRCRAFT_PROFILES[id]??displayGeometry[id];if(!a||!Number.isFinite(metersPerPixel)||metersPerPixel<=0)return null;
 const span=a.geometryNote&&wingtip==="sharklet"?35.8:a.wingspanM;
 // Ground symbols share a scale floor referenced to the A321, rather than a per-type length floor.
 // Ground aircraft must match airport geometry at detail zoom; magnification would create artificial wing overlaps.
 const groundLength=a.lengthM*Math.max(minLengthPx/AIRCRAFT_PROFILES["a321-200"].lengthM,1/metersPerPixel);
 const airLength=Math.max(minLengthPx,a.lengthM*(detailZoom?airportDetailMagnification(metersPerPixel):1)/metersPerPixel);
 // Blend to the ground scale during the last 1000 ft AGL, rather than snapping
 // at the airborne flag change. Never apply artificial magnification on the ground.
 const t=ground?0:Number.isFinite(aglFt)?Math.max(0,Math.min(1,aglFt/1000)):1;
 const blend=t*t*(3-2*t);
 const lengthPx=groundLength+(airLength-groundLength)*blend;
 return {widthPx:lengthPx*span/a.lengthM,heightPx:lengthPx,rotationDeg:Number.isFinite(heading)?((heading%360)+360)%360:0};
}
