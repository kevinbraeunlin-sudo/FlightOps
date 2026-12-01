import React,{useEffect,useRef,useState} from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import {OSM_STYLE,DEFAULT_OSM_VIEW,normalizeOSMView,airportTestView,TEST_AIRPORTS,airportPaint} from "./osmMap.js";
export type OSMView={lng:number;lat:number;zoom:number};
export default function OnlineMap({view,onFallback}:{view:React.MutableRefObject<OSMView>;onFallback:(reason:string)=>void}){
 const host=useRef<HTMLDivElement>(null),mapRef=useRef<any>(null),fallback=useRef(onFallback),[ready,setReady]=useState(false),[warning,setWarning]=useState(""),[zoom,setZoom]=useState(view.current.zoom),[jump,setJump]=useState("");
 fallback.current=onFallback;
 useEffect(()=>{
  let disposed=false,loaded=false,map:any,ro:ResizeObserver|null=null;
  const fail=(reason:string)=>{if(!disposed)fallback.current(reason);};
  const offline=()=>fail("No internet connection");
  const save=()=>{if(map){const c=map.getCenter();view.current=normalizeOSMView({lng:c.lng,lat:c.lat,zoom:map.getZoom()});}};
  window.addEventListener("offline",offline);
  const timer=setTimeout(()=>{if(!loaded)fail("Online map could not load");},18000);
  (async()=>{try{
   const {default:ml}=await import("maplibre-gl");
   if(disposed||!host.current)return;
   const v=normalizeOSMView(view.current);
   map=new ml.Map({container:host.current,style:OSM_STYLE,center:[v.lng,v.lat],zoom:v.zoom,minZoom:0,maxZoom:20,pitch:0,maxPitch:0,dragRotate:false,touchPitch:false,attributionControl:{compact:false},renderWorldCopies:true});
   mapRef.current=map;map.touchZoomRotate.disableRotation();map.keyboard.disableRotation();
   map.on("load",()=>{if(disposed)return;loaded=true;clearTimeout(timer);try{airportPaint(map);}catch(e){console.warn("Airport styling unavailable",e);}setReady(true);setWarning("");});
   map.on("moveend",()=>{if(!disposed){save();setZoom(map.getZoom());}});
   map.on("error",(e:any)=>{if(disposed)return;console.warn("Map data error",e.error);if(loaded)setWarning("Some online map data could not load. Use offline map if needed.");});
   map.on("webglcontextlost",()=>fail("Graphics context unavailable"));
   if(typeof ResizeObserver!=="undefined"){ro=new ResizeObserver(()=>{if(!disposed)map.resize();});ro.observe(host.current);}
  }catch(e){console.warn("Online map unavailable",e);fail("Online map or WebGL unavailable");}})();
  return()=>{disposed=true;clearTimeout(timer);window.removeEventListener("offline",offline);ro?.disconnect();if(map){try{save();map.remove();}catch(e){console.warn("Map cleanup",e);}}mapRef.current=null;};
 },[view]);
 function reset(){const v=DEFAULT_OSM_VIEW;mapRef.current?.jumpTo({center:[v.lng,v.lat],zoom:v.zoom,bearing:0,pitch:0});setJump("");}
 function select(icao:string){setJump(icao);const v=airportTestView(icao);if(v)mapRef.current?.jumpTo({center:[v.lng,v.lat],zoom:v.zoom,bearing:0,pitch:0});}
 return <div className="osm-frame"><div ref={host} className="osm-canvas" aria-label="Interactive OpenStreetMap world map"/><div className="map-live"><span className="map-dot"/>{ready?"OSM · OPERATIONS MAP":"LOADING ONLINE MAP"}</div><div className="map-controls"><button aria-label="Zoom in" disabled={!ready||zoom>=20} onClick={()=>mapRef.current?.zoomIn()}>+</button><button aria-label="Zoom out" disabled={!ready||zoom<=0} onClick={()=>mapRef.current?.zoomOut()}>−</button><button aria-label="Reset world view" disabled={!ready} onClick={reset}>◎</button><small>z{zoom.toFixed(1)}</small></div>
 <div className="osm-tools"><select aria-label="Test airport" value={jump} disabled={!ready} onChange={e=>select(e.target.value)}><option value="">Test airport…</option>{TEST_AIRPORTS.map(a=><option key={a.icao} value={a.icao}>{a.icao} · {a.name}</option>)}</select><button onClick={()=>onFallback("Offline map selected")}>Offline map</button></div>{warning&&<div role="status" className="osm-warning">{warning}</div>}<div className="osm-legend"><span>0 Airborne · 0 Taxiing · 0 Parked</span><small>Runways: grey · Taxiways: gold (where mapped)</small></div></div>;
}
