export const OSM_STYLE="https://tiles.openfreemap.org/styles/dark";
export const DEFAULT_OSM_VIEW=Object.freeze({lng:0,lat:15,zoom:0});
export const TEST_AIRPORTS=Object.freeze([{icao:"EDDF",name:"Frankfurt",lng:8.5706,lat:50.0333},{icao:"EDDM",name:"Munich",lng:11.7861,lat:48.3538},{icao:"MMMX",name:"Mexico City",lng:-99.0721,lat:19.4363}].map(Object.freeze));
export function normalizeOSMView(v){const finite=(x,d)=>Number.isFinite(x)?x:d;return {lng:((finite(v?.lng,0)+180)%360+360)%360-180,lat:Math.min(85,Math.max(-85,finite(v?.lat,15))),zoom:Math.min(20,Math.max(0,finite(v?.zoom,0)))};}
export function airportTestView(icao){const a=TEST_AIRPORTS.find(x=>x.icao===icao);return a?normalizeOSMView({...a,zoom:15}):null;}
export function airportPaint(map){const applied=[];for(const [id,property,value] of [["aeroway-runway","line-color","#a0aebb"],["aeroway-runway-casing","line-color","#546473"],["aeroway-taxiway","line-color","#c1a56b"],["aeroway-area","fill-color","#53626d"]]){if(map.getLayer(id)){map.setPaintProperty(id,property,value);applied.push(id);}}return applied;}
