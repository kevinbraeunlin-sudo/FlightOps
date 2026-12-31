import {taxiOverlay} from "./groundTraffic.js";
import {createFollowInteraction} from "./aircraftFollowCamera.js";
import React,{useEffect,useRef} from "react";
import {aircraftIconPath,aircraftIconSize,resolveAircraftIcon} from "./aircraftIcons.js";
import {readLiveryImage} from "./liveryImages.js";
import {groundVehicleMarkers,groundVehicleIconSize,resolveGroundVehicleIcon,groundVehicleReachM,markerIntersectsViewport} from "./groundVehicleMap.js";
import {getGroundVehicle} from "./groundVehicles.js";
import {animatedAircraftAt,createMotionSampler,aircraftVisibleAtZoom,hasAnimatedMotion} from "./aircraftMotion.js";
import {recordPerformance} from "./performanceDiagnostics.js";
import {aircraftLabel} from "./flightTelemetry.js";
import {metersPerPixel} from "./runwayMapGeometry.js";
import {visibleAirportsAsync} from "./airportClient.js";
import type {Airport} from "./AirportSearch";
import "maplibre-gl/dist/maplibre-gl.css";
import "leaflet/dist/leaflet.css";
import {MAP_STYLES,RASTER_TILES,normalizeOSMView,DEFAULT_OSM_VIEW,applyAirportLayers,mapIsUsable,standMapLabel} from "./osmMap.js";
export type OSMView={lng:number;lat:number;zoom:number};
export type MapPrefs={mode:"vector"|"raster"|"offline";style:"dark"|"light";runways:boolean;taxiways:boolean};
export type Controls={followRevision?:()=>number;zoom:(n:number)=>void;reset:()=>void;jump?:(v:OSMView)=>void;center?:(p:{lat:number;lng:number},offsetY?:number)=>boolean};
type Props={onManualMove?:()=>void;followId?:number|null;flightPath?:any;onAircraft?:(id:number)=>void;taxiRoute?:any;cachedTaxiways?:any;cachedRunways?:any;cachedPavement?:any;stands?:any[];onStand?:(s:any)=>void;aircraft?:any[];groundAircraft?:any[];motionClock?:any;animate?:boolean;routeData:any;view:React.MutableRefObject<OSMView>;prefs:MapPrefs;controls:React.MutableRefObject<Controls|null>;onReady:()=>void;onFail:(reason:string)=>void;onWarning:(reason:string)=>void;onZoom:(zoom:number)=>void;onView?:(v:OSMView)=>void;airportsVisible:boolean;selectedId:number|null;homebaseId:number|null;networkIds:number[];onAirport:(a:Airport)=>void;onMarkerError:(message:string)=>void};
export default function OnlineMap(props:Props){
 const {view,prefs,controls}=props,host=useRef<HTMLDivElement>(null),latest=useRef(props),vector=useRef<any>(null);
 latest.current=props;
 const refreshRoutes=useRef<()=>void>(()=>{});
 useEffect(()=>{refreshRoutes.current();},[props.routeData,props.flightPath]);
 const refreshCachedTaxi=useRef<()=>void>(()=>{});
 useEffect(()=>{refreshCachedTaxi.current();},[props.cachedTaxiways,props.cachedRunways,props.cachedPavement,prefs.taxiways,prefs.runways]);
 const refreshTaxi=useRef<()=>void>(()=>{});
 useEffect(()=>{refreshTaxi.current();},[props.taxiRoute]);
 const refreshStands=useRef<()=>void>(()=>{});
 useEffect(()=>{refreshStands.current();},[props.stands]);
 const refreshAircraft=useRef<()=>void>(()=>{});
 useEffect(()=>{refreshAircraft.current();},[props.aircraft,props.groundAircraft,props.motionClock?.at,props.motionClock?.running,props.motionClock?.airRunning,props.motionClock?.epoch]);
 const refreshMarkers=useRef<()=>void>(()=>{});
 useEffect(()=>{refreshMarkers.current();},[props.airportsVisible,props.selectedId,props.homebaseId,props.networkIds]);
 useEffect(()=>{if(vector.current){try{applyAirportLayers(vector.current,prefs);}catch(e){console.warn("Airport layers",e);}}},[prefs.runways,prefs.taxiways]);
 useEffect(()=>{
  let markerGeneration=0,markerTimer:ReturnType<typeof setTimeout>|undefined,markerCleanup=()=>{};
  let disposed=false,ready=false,engine:any,ro:ResizeObserver|null=null,cleanup=()=>{},timer:ReturnType<typeof setTimeout>;
  const fail=(reason:string)=>{if(!disposed)latest.current.onFail(reason);};
  const markReady=()=>{if(disposed||ready)return;ready=true;clearTimeout(timer);latest.current.onReady();};
  const offline=()=>fail("No internet connection");
  const interaction=createFollowInteraction(),element=host.current!;
  const touch=(e:TouchEvent)=>interaction.touch(e.touches.length),wheel=()=>interaction.manualZoom(300);
  element.addEventListener("touchstart",touch,{capture:true,passive:true});element.addEventListener("touchend",touch,{capture:true,passive:true});element.addEventListener("touchcancel",touch,{capture:true,passive:true});element.addEventListener("wheel",wheel,{capture:true,passive:true});
  const clearInteraction=()=>interaction.reset();window.addEventListener("blur",clearInteraction);
  const manualPan=()=>{if(interaction.canPan())latest.current.onManualMove?.();};
  const save=(lng:number,lat:number,zoom:number)=>{if(disposed)return;view.current=normalizeOSMView({lng,lat,zoom});latest.current.onZoom(zoom);latest.current.onView?.(view.current);};
  function installMarkers(m:any,lib:any,kind:"vector"|"raster"){
   const markers=new Map<number,{marker:any;el:HTMLButtonElement;airport:Airport}>();
   let previousZoom:number|undefined;
   const clear=()=>{previousZoom=undefined;for(const entry of markers.values())entry.marker.remove();markers.clear();};
   const update=()=>{clearTimeout(markerTimer);const generation=++markerGeneration;if(disposed)return;if(!latest.current.airportsVisible){clear();return;}
    markerTimer=setTimeout(async()=>{try{const b=m.getBounds(),z=m.getZoom();const result:Airport[]=await visibleAirportsAsync({west:b.getWest(),east:b.getEast(),south:b.getSouth(),north:b.getNorth(),zoom:z,worldPixels:(kind==="vector"?512:256)*Math.pow(2,z),selectedId:latest.current.selectedId,homebaseId:latest.current.homebaseId,networkIds:latest.current.networkIds,previousIds:[...markers.keys()],previousZoom});
     if(disposed||generation!==markerGeneration)return;
     previousZoom=z;
     const keep=new Set(result.map(a=>a.id));for(const [id,entry] of markers)if(!keep.has(id)){entry.marker.remove();markers.delete(id);}
     for(const a of result){let entry=markers.get(a.id);if(!entry){const el=document.createElement("button");el.type="button";el.className="airport-map-pin";el.setAttribute("aria-label",a.name+" "+(a.icao||a.ident));el.title=a.name;el.addEventListener("pointerdown",e=>e.stopPropagation());el.addEventListener("dblclick",e=>e.stopPropagation());el.addEventListener("click",e=>{e.stopPropagation();latest.current.onAirport(a);});const dot=document.createElement("span");dot.className="airport-pin-dot";const label=document.createElement("span");label.className="airport-pin-label";label.textContent=a.iata||a.icao||a.ident;el.append(dot,label);
       const marker=kind==="vector"?new lib.Marker({element:el,anchor:"center"}).setLngLat([a.lng,a.lat]).addTo(m):lib.marker([a.lat,a.lng],{icon:lib.divIcon({className:"airport-leaflet-pin",html:el,iconSize:[24,24],iconAnchor:[12,12]}),keyboard:false,bubblingMouseEvents:false}).addTo(m);entry={marker,el,airport:a};markers.set(a.id,entry);}
      entry.el.classList.toggle("selected",latest.current.selectedId===a.id);entry.el.classList.add("with-label");entry.el.classList.toggle("homebase",latest.current.homebaseId===a.id);entry.el.classList.toggle("major",a.type==="large_airport");
     }latest.current.onMarkerError("");
    }catch(e){if(!disposed&&generation===markerGeneration)latest.current.onMarkerError("Airport markers unavailable. Try toggling the airport layer.");}},90);
   };
   refreshMarkers.current=update;m.on("moveend",update);m.on("resize",update);update();
   markerCleanup=()=>{++markerGeneration;clearTimeout(markerTimer);m.off("moveend",update);m.off("resize",update);clear();refreshMarkers.current=()=>{};};
  }
  let standCleanup=()=>{};
  function installStands(m:any,lib:any,kind:"vector"|"raster"){
   const entries=new Map<string,any>();
   const update=()=>{if(disposed)return;const z=m.getZoom(),bounds=m.getBounds(),list=z>=(kind==="vector"?14:15)?(latest.current.stands||[]).filter(s=>{const p=s.position||s.mapPosition;return standMapLabel(s)!=null&&p&&bounds.contains(kind==="vector"?[p.lng,p.lat]:[p.lat,p.lng]);}).slice(0,650):[];
    const key=(s:any)=>s.airportId+":"+s.id,keep=new Set(list.map(key));
    for(const [id,e] of entries)if(!keep.has(id)){e.marker.remove();entries.delete(id);}
    for(const s of list){const id=key(s),p=s.position||s.mapPosition;let e=entries.get(id);
     if(!e){const el=document.createElement("button");el.type="button";el.className="stand-map-pin";el.addEventListener("pointerdown",ev=>ev.stopPropagation());el.addEventListener("click",ev=>{ev.stopPropagation();const current=(latest.current.stands||[]).find(x=>key(x)===id);if(current)latest.current.onStand?.(current);});
      const marker=kind==="vector"?new lib.Marker({element:el,anchor:"center"}).setLngLat([p.lng,p.lat]).addTo(m):lib.marker([p.lat,p.lng],{icon:lib.divIcon({className:"stand-leaflet-pin",html:el,iconSize:[24,18],iconAnchor:[12,9]}),keyboard:false,zIndexOffset:80}).addTo(m);e={el,marker};entries.set(id,e);}
     if(e.lat!==p.lat||e.lng!==p.lng){if(kind==="vector")e.marker.setLngLat([p.lng,p.lat]);else e.marker.setLatLng([p.lat,p.lng]);e.lat=p.lat;e.lng=p.lng;}
     const label=s.previewOnly&&z<16?"•":(s.legacyClaim?"Legacy ":"")+(standMapLabel(s)||""),state=!s.position?"unknown":s.occupied!=null?"occupied":s.reserved!=null?"reserved":s.adjacentConflict?"reserved":"free";if(e.el.textContent!==label){e.el.textContent=label;e.el.title=s.fullLabel||"Stand "+(label==="?"?"Unnumbered":label);}if(e.el.dataset.state!==state)e.el.dataset.state=state;e.el.dataset.source=s.previewOnly?"xplane-source":s.legacyClaim?"legacy":"operational";if(s.previewOnly){e.el.style.fontSize=z<16?"10px":"11px";e.el.style.padding=z<16?"0 3px":"1px 3px";e.el.setAttribute("aria-label",s.fullLabel||s.label);}
    }
   };
   refreshStands.current=update;m.on("moveend",update);m.on("zoom",update);update();
   standCleanup=()=>{m.off("moveend",update);m.off("zoom",update);for(const e of entries.values())e.marker.remove();refreshStands.current=()=>{};};
  }
  let aircraftCleanup=()=>{};
  function installAircraft(m:any,lib:any,kind:"vector"|"raster"){
   // Separate Leaflet pane avoids latitude-dependent z-index inversions.
   if(kind==="raster"){const pane=m.getPane("groundVehicles")||m.createPane("groundVehicles");pane.style.zIndex="590";pane.style.pointerEvents="none";}
   const entries=new Map<number,any>(),tugEntries=new Map<string,any>(),urls=new Map<string,string>(),loading=new Set<string>();let iconGeneration=0,frame=0,lastFrame=-Infinity;const sampleMotion=createMotionSampler();
   function update(){
    if(disposed)return;const started=performance.now();
    const z=m.getZoom(),wall=Date.now(),detail=kind==="vector"?Math.max(12,m.getLayer("aeroway-taxiway")?.minzoom??12):13,at=sampleMotion(latest.current.motionClock,wall),bounds=m.getBounds();
    const inView=(a:any)=>bounds.contains(kind==="vector"?[a.lng,a.lat]:[a.lat,a.lng]);
    // At airport detail the physical symbol can span most of the viewport.
    // Keep it while any part of its rotated image may still be visible,
    // even when its centre has crossed a map edge during a pinch zoom.
    const inAircraftView=(a:any)=>{
     if(inView(a))return true;
     if(z<14||!Number.isFinite(a.lat)||!Number.isFinite(a.lng))return false;
     const mpp=metersPerPixel(a.lat,z,kind==="vector"?512:256);
     const size=aircraftIconSize(a.icao,mpp,a.heading,{modelId:a.modelId,wingtip:a.wingtip,detailZoom:true,ground:a.parked||a.airborne===false,aglFt:a.aglFt});
     const radius=size?Math.hypot(size.widthPx,size.heightPx)/2+2:24;
     // Cheap latitude rejection before a map projection for offscreen aircraft.
     const pad=(radius+2)*mpp/111195;
     if(a.lat<bounds.getSouth()-pad||a.lat>bounds.getNorth()+pad)return false;
     const p=kind==="vector"?m.project([a.lng,a.lat]):m.latLngToContainerPoint([a.lat,a.lng]);
     const container=m.getContainer();
     return p.x>=-radius&&p.x<=container.clientWidth+radius&&p.y>=-radius&&p.y<=container.clientHeight+radius;
    };
    const inPaddedView=(a:any,radiusM:number)=>{
     if(inView(a))return true;
     if(!Number.isFinite(a.lat)||!Number.isFinite(a.lng)||!Number.isFinite(radiusM)||radiusM<=0)return false;
     const mpp=metersPerPixel(a.lat,z,kind==="vector"?512:256),radius=radiusM/mpp+2;
     const pad=(radius+2)*mpp/111195;
     if(a.lat<bounds.getSouth()-pad||a.lat>bounds.getNorth()+pad)return false;
     const p=kind==="vector"?m.project([a.lng,a.lat]):m.latLngToContainerPoint([a.lat,a.lng]),container=m.getContainer();
     return markerIntersectsViewport(p.x,p.y,container.clientWidth,container.clientHeight,radius);
    };
    const sampled=new Map<number,any>();
    const sample=(a:any)=>{if(!sampled.has(a.id))sampled.set(a.id,animatedAircraftAt(a,at,latest.current.motionClock,wall));return sampled.get(a.id);};
    const list=(latest.current.aircraft||[]).filter(a=>a.id===latest.current.followId||a.motionFlight||a.towMotion||latest.current.motionClock?.airRunning&&a.airMotion||inAircraftView(a)).map(sample).filter(a=>a.id===latest.current.followId||aircraftVisibleAtZoom(a,z,detail)&&inAircraftView(a)),keep=new Set(list.map(a=>a.id));
    for(const [id,e] of entries)if(!keep.has(id)){e.marker.remove();entries.delete(id);}
    // Separate marker collection, same sampled clock and existing authoritative aircraft poses.
    const tugs=z>=(kind==="vector"?15:16)?groundVehicleMarkers((latest.current.groundAircraft||[]).filter(a=>a.motionFlight||a.towMotion||inPaddedView(a,groundVehicleReachM(a))).map(a=>({...sample(a),tugStandPreview:a.tugStandPreview}))).filter(t=>{const v=getGroundVehicle(t.vehicleId);return !!v&&inPaddedView(t,Math.hypot(v.lengthM,v.widthM)/2);}):[];
    const tugKeep=new Set(tugs.map(t=>t.id));
    for(const [id,e] of tugEntries)if(!tugKeep.has(id)){e.marker.remove();tugEntries.delete(id);}
    for(const t of tugs){
     const size=groundVehicleIconSize(t.vehicleId,metersPerPixel(t.lat,z,kind==="vector"?512:256),t.heading),vehicle=getGroundVehicle(t.vehicleId);if(!size||!vehicle)continue;
     let e=tugEntries.get(t.id);
     if(!e){const el=document.createElement("div"),img=document.createElement("img"),fallback=document.createElement("span");
      el.className="ground-vehicle-marker";el.dataset.vehicleId=t.vehicleId;img.className="ground-vehicle-symbol";img.alt="";img.style.display="none";fallback.className="ground-vehicle-fallback";el.append(img,fallback);
      img.onload=()=>{img.style.display="block";fallback.style.display="none";};img.onerror=()=>{img.style.display="none";fallback.style.display="block";};
      const marker=kind==="vector"?new lib.Marker({element:el,anchor:"center"}).setLngLat([t.lng,t.lat]).addTo(m):lib.marker([t.lat,t.lng],{icon:lib.divIcon({className:"ground-vehicle-leaflet-pin",html:el,iconSize:[0,0],iconAnchor:[0,0]}),pane:"groundVehicles",interactive:false,keyboard:false,zIndexOffset:0}).addTo(m);
      e={el,img,fallback,marker};tugEntries.set(t.id,e);
     }
     if(e.lat!==t.lat||e.lng!==t.lng){if(kind==="vector")e.marker.setLngLat([t.lng,t.lat]);else e.marker.setLatLng([t.lat,t.lng]);e.lat=t.lat;e.lng=t.lng;}
     const visualKey=[t.vehicleId,t.aircraftId,t.phase,t.couplingProgress,t.registration,t.assigned,size.widthPx,size.heightPx,size.rotationDeg].join("|");
     if(e.visualKey!==visualKey){e.visualKey=visualKey;e.el.dataset.vehicleId=t.vehicleId;e.el.dataset.aircraftId=String(t.aircraftId);e.el.dataset.phase=t.phase;e.el.dataset.couplingProgress=String(t.couplingProgress);e.el.title=vehicle.name+" · "+t.registration+" · "+(t.assigned?t.id+" · ":"")+t.phase;
     for(const el of [e.img,e.fallback]){el.style.width=size.widthPx+"px";el.style.height=size.heightPx+"px";el.style.transform="rotate("+size.rotationDeg+"deg)";}}
     const key=vehicle.iconPath;
     if(!urls.has(key)&&!loading.has(key)){loading.add(key);const generation=iconGeneration;resolveGroundVehicleIcon(t.vehicleId,readLiveryImage).then(url=>{if(disposed||generation!==iconGeneration){if(url)URL.revokeObjectURL(url);return;}loading.delete(key);urls.set(key,url);update();}).catch(()=>{if(!disposed&&generation===iconGeneration){loading.delete(key);urls.set(key,"");}});}
     const url=urls.get(key);if(url&&e.img.getAttribute("src")!==url)e.img.src=url;else if(!url&&e.img.hasAttribute("src")){e.img.removeAttribute("src");e.img.style.display="none";e.fallback.style.display="block";}
    }
    for(const a of list){
     let e=entries.get(a.id);
     if(!e){const el=document.createElement("div"),img=document.createElement("img"),fallback=document.createElement("b"),label=document.createElement("span");el.className="dispatch-marker-inner aircraft-selectable";el.tabIndex=0;el.setAttribute("role","button");el.setAttribute("aria-label",a.registration);el.addEventListener("pointerdown",ev=>ev.stopPropagation());el.addEventListener("click",ev=>{ev.stopPropagation();latest.current.onAircraft?.(a.id);});el.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();ev.stopPropagation();latest.current.onAircraft?.(a.id);}});img.alt="";img.style.display="none";fallback.textContent="✈";fallback.className="dispatch-fallback";el.append(img,fallback,label);img.onerror=()=>{img.style.display="none";fallback.style.display="block";};img.onload=()=>{img.style.display="block";fallback.style.display="none";};
      const marker=kind==="vector"?new lib.Marker({element:el,anchor:"center"}).setLngLat([a.lng,a.lat]).addTo(m):lib.marker([a.lat,a.lng],{icon:lib.divIcon({className:"dispatch-leaflet-pin",html:el,iconSize:[0,0],iconAnchor:[0,0]}),interactive:true,bubblingMouseEvents:false,zIndexOffset:200}).addTo(m);
      e={el,img,label,fallback,marker};entries.set(a.id,e);
     }
     if(e.lat!==a.lat||e.lng!==a.lng){if(kind==="vector")e.marker.setLngLat([a.lng,a.lat]);else e.marker.setLatLng([a.lat,a.lng]);e.lat=a.lat;e.lng=a.lng;}
     const ground=a.parked||a.airborne===false,path=aircraftIconPath(a.icao,a.modelId),size=aircraftIconSize(a.icao,metersPerPixel(a.lat,z,kind==="vector"?512:256),a.heading,{modelId:a.modelId,wingtip:a.wingtip,detailZoom:true,ground,aglFt:a.aglFt});
     const label=aircraftLabel(a,z),visualKey=[label,a.registration,a.number,a.heading,ground,size?.widthPx,size?.heightPx,size?.rotationDeg].join("|");if(e.visualKey!==visualKey){e.visualKey=visualKey;if(e.label.textContent!==label)e.label.textContent=label;e.el.title=a.registration+" · "+a.number;e.fallback.style.transform="rotate("+(a.heading-90)+"deg)";e.fallback.style.fontSize=ground&&size?size.heightPx+"px":"";
     if(size){e.img.style.width=size.widthPx+"px";e.img.style.height=size.heightPx+"px";e.img.style.transform="rotate("+size.rotationDeg+"deg)";}}
     if(path&&!urls.has(path)&&!loading.has(path)){loading.add(path);const generation=iconGeneration;resolveAircraftIcon(path,readLiveryImage,import.meta.env.BASE_URL).then(url=>{if(disposed||generation!==iconGeneration){if(url.startsWith("blob:"))URL.revokeObjectURL(url);return;}loading.delete(path);urls.set(path,url);update();});}
     if(path&&urls.has(path)&&e.img.getAttribute("src")!==urls.get(path))e.img.src=urls.get(path)!;
    }
    if(latest.current.animate)recordPerformance("map-update",performance.now()-started);
   }
   function reload(){iconGeneration++;for(const url of urls.values())if(url.startsWith("blob:"))URL.revokeObjectURL(url);urls.clear();loading.clear();update();}
   refreshAircraft.current=update;m.on("zoom",update);m.on("moveend",update);window.addEventListener("flightops-liveries",reload);update();
   const animate=(t:number)=>{if(disposed)return;if(latest.current.animate&&(latest.current.motionClock?.running||latest.current.motionClock?.towRunning||latest.current.motionClock?.airRunning)&&(hasAnimatedMotion(latest.current.aircraft,latest.current.motionClock)||hasAnimatedMotion(latest.current.groundAircraft,latest.current.motionClock))&&t-lastFrame>=30){lastFrame=t;update();}frame=requestAnimationFrame(animate);};frame=requestAnimationFrame(animate);
   aircraftCleanup=()=>{cancelAnimationFrame(frame);m.off("zoom",update);m.off("moveend",update);window.removeEventListener("flightops-liveries",reload);for(const e of entries.values())e.marker.remove();for(const e of tugEntries.values())e.marker.remove();for(const url of urls.values())if(url.startsWith("blob:"))URL.revokeObjectURL(url);refreshAircraft.current=()=>{};};
  }
  function installCachedTaxi(m:any,lib:any,kind:"vector"|"raster"){
   const empty={type:"FeatureCollection",features:[]};
   const layers=[
    {id:"flightops-xplane-pavement",key:"cachedPavement",toggle:"taxiways",type:"fill",paint:{"fill-color":"#596b72","fill-opacity":1},style:()=>({fillColor:"#596b72",fillOpacity:1,stroke:false})},
    {id:"flightops-cached-runway",key:"cachedRunways",toggle:"runways",type:"fill",paint:{"fill-color":"#a0aebb","fill-opacity":1},style:()=>({fillColor:"#a0aebb",fillOpacity:1,stroke:false})},
    {id:"flightops-cached-taxiway",key:"cachedTaxiways",toggle:"taxiways",type:"line",paint:{"line-color":["case",["==",["get","kind"],"marking"],"#6fe0b0","#e6b34f"],"line-width":["interpolate",["linear"],["zoom"],12,.8,15,2,18,3],"line-opacity":.98},style:(f:any)=>({color:f.properties.kind==="marking"?"#6fe0b0":"#e6b34f",weight:f.properties.kind==="marking"?1:2,opacity:.98})}
   ] as const;
   const data=(l:any)=>(latest.current as any)[l.key]??empty,enabled=(l:any)=>(latest.current.prefs as any)[l.toggle];
   const previous=new Map<string,any>(),raster=new Map<string,any>();
   refreshCachedTaxi.current=()=>{try{
    for(const l of layers){const features=data(l);if(kind==="vector"){
     if(!m.getSource(l.id)){m.addSource(l.id,{type:"geojson",data:features});m.addLayer({id:l.id,type:l.type,source:l.id,minzoom:12,paint:l.paint,...(l.type==="line"?{layout:{"line-cap":"round","line-join":"round"}}:{})});}
     else if(previous.get(l.id)!==features)m.getSource(l.id).setData(features);
     m.setLayoutProperty(l.id,"visibility",enabled(l)?"visible":"none");
    }else{
     let layer=raster.get(l.id);if(!layer){const pane=m.getPane(l.id)||m.createPane(l.id);pane.style.zIndex=String(350+layers.indexOf(l));pane.style.pointerEvents="none";layer=lib.geoJSON(empty,{interactive:false,style:l.style,pane:l.id});raster.set(l.id,layer);}
     if(previous.get(l.id)!==features){layer.clearLayers();layer.addData(features);}
     const show=enabled(l)&&m.getZoom()>=12;if(show&&!m.hasLayer(layer))layer.addTo(m);else if(!show&&m.hasLayer(layer))m.removeLayer(layer);
    }previous.set(l.id,features);}
    if(host.current){host.current.dataset.xplaneRunways=String(data(layers[1]).features.length);host.current.dataset.xplaneTaxiways=String(data(layers[2]).features.length);host.current.dataset.xplanePavement=String(data(layers[0]).features.length);host.current.dataset.xplaneRunwaysVisible=String(kind==="vector"?m.getLayoutProperty(layers[1].id,"visibility")==="visible":m.hasLayer(raster.get(layers[1].id)));host.current.dataset.xplaneTaxiwaysVisible=String(kind==="vector"?m.getLayoutProperty(layers[2].id,"visibility")==="visible":m.hasLayer(raster.get(layers[2].id)));}
   }catch(e){console.warn("X-Plane ground layers",e);}};
   if(kind==="raster")m.on("zoomend",()=>refreshCachedTaxi.current());
   refreshCachedTaxi.current();
  }
  function installTaxi(m:any,lib:any,kind:"vector"|"raster"){
   if(kind==="vector"){
    const id="flightops-selected-taxi";
    refreshTaxi.current=()=>{try{const data=taxiOverlay(latest.current.taxiRoute);if(m.getSource(id))m.getSource(id).setData(data);else{
     m.addSource(id,{type:"geojson",data});m.addLayer({id:id+"-preferred",type:"line",source:id,filter:["==",["get","kind"],"preferred"],paint:{"line-color":"#ffad38","line-width":8,"line-opacity":.9}});
     m.addLayer({id:id+"-actual",type:"line",source:id,filter:["==",["get","kind"],"actual"],paint:{"line-color":"#38c8ff","line-width":4,"line-opacity":1}});
    }}catch(e){console.warn("Taxi overlay",e);}};
   }else{
    const layer=lib.geoJSON(taxiOverlay(null),{interactive:false,style:(f:any)=>f.properties.kind==="preferred"?{color:"#ffad38",weight:8,opacity:.9}:{color:"#38c8ff",weight:4,opacity:1}}).addTo(m);
    refreshTaxi.current=()=>{layer.clearLayers();layer.addData(taxiOverlay(latest.current.taxiRoute));};
   }refreshTaxi.current();
  }
  function installRoutes(m:any,lib:any,kind:"vector"|"raster"){
   if(kind==="vector"){
    const id="flightops-network",flightId="flightops-selected-flight";
    const update=()=>{try{const data=latest.current.routeData;if(m.getSource(id))m.getSource(id).setData(data);else{m.addSource(id,{type:"geojson",data});m.addLayer({id,type:"line",source:id,paint:{"line-color":"#2fae88","line-width":2.5,"line-opacity":0.9}});}const flight=latest.current.flightPath??{type:"FeatureCollection",features:[]};if(m.getSource(flightId))m.getSource(flightId).setData(flight);else{m.addSource(flightId,{type:"geojson",data:flight});m.addLayer({id:flightId,type:"line",source:flightId,layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":["get","color"],"line-width":3,"line-opacity":.95}});}}catch(e){console.warn("Route overlay",e);}};
    refreshRoutes.current=update;update();
   }else{
    const layer=lib.geoJSON(latest.current.routeData,{interactive:false,style:{color:"#2fae88",weight:2.5,opacity:.9}}).addTo(m);
    const flight=lib.geoJSON(latest.current.flightPath??{type:"FeatureCollection",features:[]},{interactive:false,style:(f:any)=>({color:f.properties.color,weight:3,opacity:.95,dashArray:f.properties.estimated?"6 4":undefined})}).addTo(m);
    refreshRoutes.current=()=>{layer.clearLayers();layer.addData(latest.current.routeData);flight.clearLayers();flight.addData(latest.current.flightPath??{type:"FeatureCollection",features:[]});};
   }
  }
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
    m.on("load",()=>{if(disposed)return;try{applyAirportLayers(m,latest.current.prefs);}catch(e){console.warn("Airport styling",e);}m.resize();check();installCachedTaxi(m,ml,"vector");installRoutes(m,ml,"vector");installTaxi(m,ml,"vector");installMarkers(m,ml,"vector");installStands(m,ml,"vector");installAircraft(m,ml,"vector");});
    m.on("render",check);m.on("idle",check);m.on("dragstart",manualPan);m.on("zoomstart",()=>interaction.zoomStart());m.on("zoomend",()=>interaction.zoomEnd());
    m.on("moveend",()=>{const c=m.getCenter();save(c.lng,c.lat,m.getZoom());});
    m.on("error",(e:any)=>{console.warn("Vector map error",e.error);if(ready)latest.current.onWarning("Some vector map details could not load.");});
    m.on("webglcontextlost",()=>fail("WebGL context lost"));
    controls.current={followRevision:interaction.revision,zoom:n=>{interaction.manualZoom();n>0?m.zoomIn():m.zoomOut();},reset:()=>m.jumpTo({center:[DEFAULT_OSM_VIEW.lng,DEFAULT_OSM_VIEW.lat],zoom:DEFAULT_OSM_VIEW.zoom}),jump:v=>m.jumpTo({center:[v.lng,v.lat],zoom:v.zoom}),center:(p,offsetY=0)=>{if(!interaction.canCenter()||m.isZooming())return false;const q=m.project([p.lng,p.lat]);m.setCenter(m.unproject([q.x,q.y+offsetY]));return true;}};
    const resize=()=>{if(!disposed){m.resize();check();}};if(typeof ResizeObserver!=="undefined"){ro=new ResizeObserver(resize);ro.observe(host.current);}window.addEventListener("resize",resize);cleanup=()=>window.removeEventListener("resize",resize);requestAnimationFrame(resize);
   }else{
    const mod=await import("leaflet"),L=mod.default||mod;
    if(disposed||!host.current)return;
    const v=normalizeOSMView(view.current);
    const m=L.map(host.current,{zoomControl:false,attributionControl:true,worldCopyJump:true,minZoom:0,maxZoom:19,zoomSnap:1}).setView([v.lat,v.lng],Math.min(19,Math.round(v.zoom)));
    engine=m;m.attributionControl.setPrefix(false);
    let loadedTiles=0;
    const layer=L.tileLayer(RASTER_TILES,{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',referrerPolicy:"strict-origin-when-cross-origin",keepBuffer:0,updateWhenIdle:true});
    layer.on("tileload",(e:any)=>{if(e.tile?.naturalWidth>0)loadedTiles++;});layer.on("load",()=>{if(loadedTiles>0)markReady();});layer.on("tileerror",()=>{if(ready)latest.current.onWarning("Some raster tiles could not load.");});layer.addTo(m);installCachedTaxi(m,L,"raster");installRoutes(m,L,"raster");installTaxi(m,L,"raster");installMarkers(m,L,"raster");installStands(m,L,"raster");installAircraft(m,L,"raster");
    m.on("dragstart",manualPan);m.on("zoomstart",()=>interaction.zoomStart());m.on("zoomend",()=>interaction.zoomEnd());m.on("moveend zoomend",()=>{const c=m.getCenter();save(c.lng,c.lat,m.getZoom());});
    controls.current={followRevision:interaction.revision,zoom:n=>{interaction.manualZoom();m.setZoom(m.getZoom()+n);},reset:()=>m.setView([DEFAULT_OSM_VIEW.lat,DEFAULT_OSM_VIEW.lng],0),jump:v=>m.setView([v.lat,v.lng],Math.min(19,Math.round(v.zoom)),{animate:false}),center:(p,offsetY=0)=>{if(!interaction.canCenter())return false;const q=m.latLngToContainerPoint([p.lat,p.lng]);m.panTo(m.containerPointToLatLng([q.x,q.y+offsetY]),{animate:false});return true;}};
    const resize=()=>{if(!disposed)m.invalidateSize({pan:false});};if(typeof ResizeObserver!=="undefined"){ro=new ResizeObserver(resize);ro.observe(host.current);}window.addEventListener("resize",resize);cleanup=()=>window.removeEventListener("resize",resize);requestAnimationFrame(resize);
   }
  }catch(e){console.warn("Map startup failed",e);fail(prefs.mode==="vector"?"Vector map / WebGL unavailable":"Raster map unavailable");}})();
  return()=>{disposed=true;clearTimeout(timer);window.removeEventListener("offline",offline);window.removeEventListener("blur",clearInteraction);element.removeEventListener("touchstart",touch,true);element.removeEventListener("touchend",touch,true);element.removeEventListener("touchcancel",touch,true);element.removeEventListener("wheel",wheel,true);cleanup();markerCleanup();standCleanup();aircraftCleanup();refreshRoutes.current=()=>{};refreshCachedTaxi.current=()=>{};ro?.disconnect();vector.current=null;controls.current=null;if(engine)try{engine.remove();}catch{}};
 },[view,controls,prefs.mode,prefs.style]);
 return <div ref={host} className="osm-canvas flightops-map-host" aria-label="Interactive OpenStreetMap"/>;
}
