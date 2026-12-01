import React,{useEffect,useRef} from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import "leaflet/dist/leaflet.css";
import {MAP_STYLES,RASTER_TILES,normalizeOSMView,DEFAULT_OSM_VIEW,airportPaint,applyAirportLayers,mapIsUsable} from "./osmMap.js";
export type OSMView={lng:number;lat:number;zoom:number};
export type MapPrefs={mode:"vector"|"raster"|"offline";style:"dark"|"light";runways:boolean;taxiways:boolean};
export type Controls={zoom:(n:number)=>void;reset:()=>void;jump?:(v:OSMView)=>void};
type Props={view:React.MutableRefObject<OSMView>;prefs:MapPrefs;controls:React.MutableRefObject<Controls|null>;onReady:()=>void;onFail:(reason:string)=>void;onWarning:(reason:string)=>void;onZoom:(zoom:number)=>void;onView?:(v:OSMView)=>void};
export default function OnlineMap(props:Props){
 const {view,prefs,controls}=props,host=useRef<HTMLDivElement>(null),latest=useRef(props),vector=useRef<any>(null);
 latest.current=props;
 useEffect(()=>{if(vector.current){try{applyAirportLayers(vector.current,prefs);}catch(e){console.warn("Airport layers",e);}}},[prefs.runways,prefs.taxiways]);
 useEffect(()=>{
  let disposed=false,ready=false,engine:any,ro:ResizeObserver|null=null,cleanup=()=>{},timer:ReturnType<typeof setTimeout>;
  const fail=(reason:string)=>{if(!disposed)latest.current.onFail(reason);};
  const markReady=()=>{if(disposed||ready)return;ready=true;clearTimeout(timer);latest.current.onReady();};
  const offline=()=>fail("No internet connection");
  const save=(lng:number,lat:number,zoom:number)=>{if(disposed)return;view.current=normalizeOSMView({lng,lat,zoom});latest.current.onZoom(zoom);latest.current.onView?.(view.current);};
  window.addEventListener("offline",offline);
  timer=setTimeout(()=>fail(prefs.mode==="vector"?"Vector map did not render":"Raster map did not load"),15000);
  (async()=>{try{
   if(prefs.mode==="vector"){
    const {default:ml}=await import("maplibre-gl");
    if(disposed||!host.current)return;
    const v=normalizeOSMView(view.current);
    const m=new ml.Map({container:host.current,style:MAP_STYLES[prefs.style],center:[v.lng,v.lat],zoom:v.zoom,minZoom:0,maxZoom:20,pitch:0,maxPitch:0,dragRotate:false,touchPitch:false,attributionControl:{compact:false},renderWorldCopies:true});
    engine=m;vector.current=m;m.touchZoomRotate.disableRotation();m.keyboard.disableRotation();
    const check=()=>{if(disposed||ready||!host.current||!m.isStyleLoaded())return;try{const box=host.current.getBoundingClientRect(),canvas=m.getCanvas();const features=m.queryRenderedFeatures().filter((f:any)=>f.source&&f.sourceLayer);if(mapIsUsable(box.width,box.height,canvas.width,canvas.height,features.length))markReady();}catch{}};
    m.on("load",()=>{if(disposed)return;try{airportPaint(m);applyAirportLayers(m,latest.current.prefs);}catch(e){console.warn("Airport styling",e);}m.resize();check();});
    m.on("render",check);m.on("idle",check);
    m.on("moveend",()=>{const c=m.getCenter();save(c.lng,c.lat,m.getZoom());});
    m.on("error",(e:any)=>{console.warn("Vector map error",e.error);if(ready)latest.current.onWarning("Some vector map details could not load.");});
    m.on("webglcontextlost",()=>fail("WebGL context lost"));
    controls.current={zoom:n=>n>0?m.zoomIn():m.zoomOut(),reset:()=>m.jumpTo({center:[DEFAULT_OSM_VIEW.lng,DEFAULT_OSM_VIEW.lat],zoom:DEFAULT_OSM_VIEW.zoom}),jump:v=>m.jumpTo({center:[v.lng,v.lat],zoom:v.zoom})};
    const resize=()=>{if(!disposed){m.resize();check();}};if(typeof ResizeObserver!=="undefined"){ro=new ResizeObserver(resize);ro.observe(host.current);}window.addEventListener("resize",resize);cleanup=()=>window.removeEventListener("resize",resize);requestAnimationFrame(resize);
   }else{
    const mod=await import("leaflet"),L=mod.default||mod;
    if(disposed||!host.current)return;
    const v=normalizeOSMView(view.current);
    const m=L.map(host.current,{zoomControl:false,attributionControl:true,worldCopyJump:true,minZoom:0,maxZoom:19,zoomSnap:1}).setView([v.lat,v.lng],Math.min(19,Math.round(v.zoom)));
    engine=m;m.attributionControl.setPrefix(false);
    let loadedTiles=0;
    const layer=L.tileLayer(RASTER_TILES,{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',referrerPolicy:"strict-origin-when-cross-origin",keepBuffer:0,updateWhenIdle:true});
    layer.on("tileload",(e:any)=>{if(e.tile?.naturalWidth>0)loadedTiles++;});layer.on("load",()=>{if(loadedTiles>0)markReady();});layer.on("tileerror",()=>{if(ready)latest.current.onWarning("Some raster tiles could not load.");});layer.addTo(m);
    m.on("moveend zoomend",()=>{const c=m.getCenter();save(c.lng,c.lat,m.getZoom());});
    controls.current={zoom:n=>m.setZoom(m.getZoom()+n),reset:()=>m.setView([DEFAULT_OSM_VIEW.lat,DEFAULT_OSM_VIEW.lng],0),jump:v=>m.setView([v.lat,v.lng],Math.min(19,Math.round(v.zoom)),{animate:false})};
    const resize=()=>{if(!disposed)m.invalidateSize({pan:false});};if(typeof ResizeObserver!=="undefined"){ro=new ResizeObserver(resize);ro.observe(host.current);}window.addEventListener("resize",resize);cleanup=()=>window.removeEventListener("resize",resize);requestAnimationFrame(resize);
   }
  }catch(e){console.warn("Map startup failed",e);fail(prefs.mode==="vector"?"Vector map / WebGL unavailable":"Raster map unavailable");}})();
  return()=>{disposed=true;clearTimeout(timer);window.removeEventListener("offline",offline);cleanup();ro?.disconnect();vector.current=null;controls.current=null;if(engine)try{engine.remove();}catch{}};
 },[view,controls,prefs.mode,prefs.style]);
 return <div ref={host} className="osm-canvas flightops-map-host" aria-label="Interactive OpenStreetMap"/>;
}
