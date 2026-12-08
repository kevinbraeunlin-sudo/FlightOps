import {runwayWidthExpression} from "./runwayMapGeometry.js";
export const OSM_STYLE="https://tiles.openfreemap.org/styles/dark";
export const DEFAULT_OSM_VIEW=Object.freeze({lng:0,lat:15,zoom:0});
export const TEST_AIRPORTS=Object.freeze([{icao:"EDDF",name:"Frankfurt",lng:8.5706,lat:50.0333},{icao:"EDDM",name:"Munich",lng:11.7861,lat:48.3538},{icao:"MMMX",name:"Mexico City",lng:-99.0721,lat:19.4363}].map(Object.freeze));
export function normalizeOSMView(v){const finite=(x,d)=>Number.isFinite(x)?x:d;return {lng:((finite(v?.lng,0)+180)%360+360)%360-180,lat:Math.min(85,Math.max(-85,finite(v?.lat,15))),zoom:Math.min(20,Math.max(0,finite(v?.zoom,0)))};}
export function airportTestView(icao){const a=TEST_AIRPORTS.find(x=>x.icao===icao);return a?normalizeOSMView({...a,zoom:15}):null;}
export function airportPaint(map){const applied=[];for(const [id,property,value] of [["aeroway-runway","line-color","#a0aebb"],["aeroway-runway-casing","line-color","#546473"],["aeroway-taxiway","line-color","#c1a56b"],["aeroway-area","fill-color","#53626d"]]){if(map.getLayer(id)){map.setPaintProperty(id,property,value);applied.push(id);}}return applied;}

export const DEFAULT_MAP_PREFS=Object.freeze({mode:"vector",style:"dark",runways:true,taxiways:true});
export const MAP_STYLES=Object.freeze({dark:OSM_STYLE,light:"https://tiles.openfreemap.org/styles/liberty"});
export const RASTER_TILES="https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export function fallbackMode(mode,connected){return !connected?"offline":mode==="vector"?"raster":"offline";}
export function mapIsUsable(width,height,canvasWidth,canvasHeight,featureCount){return width>1&&height>1&&canvasWidth>1&&canvasHeight>1&&featureCount>0;}
// Only FlightOps cached centerlines are displayed; the Taxiways switch controls that overlay.
export function applyAirportLayers(map,prefs){
 const changed=[];
 for(const layer of map.getStyle()?.layers||[]){
  const id=layer.id;if(!id.startsWith("aeroway"))continue;
  if(id.includes("taxiway")||id.includes("taxilane")){map.setLayoutProperty(id,"visibility","none");changed.push(id);}
  else if(id.includes("runway")){map.setLayoutProperty(id,"visibility",prefs.runways?"visible":"none");changed.push(id);}
 }
 return changed;
}

// Keep the active engine until a matching replacement has rendered.
export const mapKey=(mode,style)=>mode==="vector"?"vector:"+style:mode;
export const sameMap=(slot,mode,style)=>!!slot&&mapKey(slot.mode,slot.style)===mapKey(mode,style);
export function mapTransition(state,event){
 const {active,pending}=state;
 switch(event.type){
  case "request":{
   const slot=event.slot;
   if(slot.mode==="offline")return {active:null,pending:null};
   if(sameMap(active,slot.mode,slot.style))return pending?{active,pending:null}:state;
   if(sameMap(pending,slot.mode,slot.style))return state;
   return {active,pending:slot};
  }
  case "ready":return pending?.id===event.id?{active:pending,pending:null}:state;
  case "failed":
   if(pending?.id===event.id)return {active,pending:null};
   if(active?.id===event.id)return {active:null,pending};
   return state;
  default:return state;
 }
}

// Remove broad taxi pavement from the background only, preserving runway/apron polygons.
// Both OpenFreeMap styles use the aeroway source layer but different layer IDs.
export function simplifyAirportPavement(map){
 const changed=[];
 for(const layer of map.getStyle()?.layers||[]){
  if(layer.type!=="fill"||layer["source-layer"]!=="aeroway")continue;
  const noTaxi=["!",["match",["get","class"],["taxiway","taxilane"],true,false]];
  const original=layer.filter;
  map.setFilter(layer.id,original?["all",original,noTaxi]:noTaxi);
  changed.push(layer.id);
 }
 return changed;
}

// Draw downloaded airport centerlines without the broad taxi pavement polygons.
// Areas are never turned into routing lines; the dispatcher graph is untouched.
export function cachedTaxiwayGeoJSON(ground){
 const features=[];
 for(const [airportId,data] of Object.entries(ground||{}))for(const f of data?.features||[]){
  if(f.area||!["taxiway","taxilane"].includes(f.kind)||f.geometry?.length<2||!Array.isArray(f.geometry))continue;
  if(f.geometry.some(p=>!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180))continue;
  features.push({type:"Feature",properties:{airportId:Number(airportId),id:f.id},geometry:{type:"LineString",coordinates:f.geometry.map(p=>[p.lon,p.lat])}});
 }
 return {type:"FeatureCollection",features};
}
export function standMapLabel(s){
 const label=String(s?.label||"").trim();
 return label&&!/^(?:node|way)\/\d+$/.test(label)&&label!=="Unnumbered"?label:s?.occupied!=null||s?.reserved!=null?"?":null;
}

// Metric fallback for vector style runway lines; cached pavement polygons
// are rendered separately using catalogue widths.
export function metricAirportRunwayPaint(map,lat){
 const changed=[];
 for(const layer of map.getStyle()?.layers||[]){
  if(layer.type!=="line"||!layer.id.startsWith("aeroway")||!layer.id.includes("runway"))continue;
  map.setPaintProperty(layer.id,"line-width",runwayWidthExpression(lat,layer.id.includes("casing")?47:45));
  map.setLayoutProperty(layer.id,"line-cap","butt");
  changed.push(layer.id);
 }
 return changed;
}
