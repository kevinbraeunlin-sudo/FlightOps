import React,{useEffect,useRef,useState,memo} from "react";
import {geoEquirectangular,geoPath,geoGraticule10} from "d3-geo";
import {feature} from "topojson-client";
import atlas from "world-atlas/countries-110m.json";
import {DEFAULT_CAMERA,WORLD_W,WORLD_H,viewport,normalizeCamera,panCamera,zoomCamera,gesture,MAX_ZOOM,MIN_ZOOM} from "./mapCamera.js";
import {currency} from "./gameConfig.js";
import {formatZone} from "./timezone.js";
import OnlineMap,{type OSMView} from "./OnlineMap";
import type {Profile} from "./AirlineSetup";
export type Camera={x:number;y:number;zoom:number};
const projection=geoEquirectangular().scale(WORLD_W/(2*Math.PI)).translate([WORLD_W/2,WORLD_H/2]).precision(.3);
const path=geoPath(projection);
const countries=feature(atlas,atlas.objects.countries).features.map((f:any,i:number)=>({id:String(f.id??i)+"-"+i,d:path(f)||""}));
const graticule=path(geoGraticule10())||"";
const Geography=memo(function Geography(){return <><rect width={WORLD_W} height={WORLD_H} className="map-ocean"/><path d={graticule} className="map-grid"/>{countries.map(c=><path key={c.id} d={c.d} className="map-country"/>)}</>;});
export default function WorldMap({camera,setCamera,onlineView,profile,name,now,paused}:{onlineView:React.MutableRefObject<OSMView>;camera:Camera;setCamera:React.Dispatch<React.SetStateAction<Camera>>;profile:Profile;name:string;now:number;paused:boolean}){
 const [online,setOnline]=useState(()=>navigator.onLine!==false),[fallbackReason,setFallbackReason]=useState(navigator.onLine===false?"No internet connection":"");
 const showFallback=(reason:string)=>{setFallbackReason(reason);setOnline(false);};
 const host=useRef<HTMLDivElement>(null),pointers=useRef(new Map<number,{x:number;y:number}>()),[size,setSize]=useState({w:1000,h:500});
 useEffect(()=>{const el=host.current;if(!el)return;const measure=()=>{const r=el.getBoundingClientRect();if(r.width&&r.height)setSize({w:r.width,h:r.height});};measure();const ro=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;ro?.observe(el);window.addEventListener("resize",measure);return()=>{ro?.disconnect();window.removeEventListener("resize",measure);};},[online]);
 const {w,h}=size,c=normalizeCamera(camera,w,h),v=viewport(c,w,h);
 const point=(e:React.PointerEvent|WheelEvent)=>{const r=host.current!.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 function down(e:React.PointerEvent){if(e.pointerType==="mouse"&&e.button!==0)return;if(pointers.current.size>=2)return;try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}pointers.current.set(e.pointerId,point(e));}
 function move(e:React.PointerEvent){if(!pointers.current.has(e.pointerId))return;const before=gesture([...pointers.current.values()])!;pointers.current.set(e.pointerId,point(e));const after=gesture([...pointers.current.values()])!;setCamera(old=>{const base=normalizeCamera(old,w,h);return before.distance&&after.distance?zoomCamera(base,base.zoom*after.distance/before.distance,before,after,w,h):panCamera(base,after.x-before.x,after.y-before.y,w,h);});}
 function end(e:React.PointerEvent){pointers.current.delete(e.pointerId);}
 function zoom(factor:number){setCamera(old=>{const base=normalizeCamera(old,w,h),mid={x:w/2,y:h/2};return zoomCamera(base,base.zoom*factor,mid,mid,w,h);});}
 useEffect(()=>{const el=host.current;if(!el)return;const onWheel=(e:WheelEvent)=>{e.preventDefault();const p=point(e),factor=Math.exp(-e.deltaY*(e.deltaMode===1?0.035:0.002));setCamera(old=>{const base=normalizeCamera(old,w,h);return zoomCamera(base,base.zoom*factor,p,p,w,h);});};el.addEventListener("wheel",onWheel,{passive:false});return()=>el.removeEventListener("wheel",onWheel);},[w,h,setCamera,online]);
 return <div className="world-screen"><div className="map-status"><div className="map-identity"><strong>{name} <small>· {profile.airlineIcao}</small></strong><small>{formatZone(now,"UTC","time")} UTC · {paused?"Paused":"Running"}</small></div><div className="map-kpis"><div><small>Balance</small><strong>{currency(profile.balance)}</strong></div><div><small>Fleet</small><strong>0</strong></div><div><small>Reputation</small><strong>{profile.reputation}%</strong></div></div></div>
 <div className="map-frame">{online?<OnlineMap view={onlineView} onFallback={showFallback}/>:<><div ref={host} className="map-gesture" role="region" aria-label="Interactive world map. Use arrow keys to pan and plus or minus to zoom." tabIndex={0} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={e=>{const deltas:Record<string,[number,number]>={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};if(deltas[e.key]){e.preventDefault();const [dx,dy]=deltas[e.key];setCamera(old=>panCamera(normalizeCamera(old,w,h),dx,dy,w,h));}else if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();zoom(e.key==="-"?1/1.5:1.5);}else if(e.key==="Home"){e.preventDefault();setCamera({...DEFAULT_CAMERA});}}}>
 <svg width="100%" height="100%" viewBox={`${c.x-v.width/2} ${c.y-v.height/2} ${v.width} ${v.height}`} aria-hidden="true"><Geography/></svg></div>
 <div className="map-live"><span className="map-dot"/>OFFLINE · WORLD MAP</div>
 <div className="map-controls"><button aria-label="Zoom in" disabled={c.zoom>=MAX_ZOOM} onClick={()=>zoom(1.5)}>+</button><button aria-label="Zoom out" disabled={c.zoom<=MIN_ZOOM} onClick={()=>zoom(1/1.5)}>−</button><button aria-label="Reset world view" onClick={()=>setCamera({...DEFAULT_CAMERA})}>◎</button><small>{c.zoom.toFixed(1)}×</small></div>
 <div className="offline-retry"><button onClick={()=>{if(navigator.onLine===false){setFallbackReason("No internet connection");return;}setOnline(true);setFallbackReason("");}}>Try online OSM map</button><small>{fallbackReason}</small></div><div className="map-bottom"><div className="map-counts"><span>0 Airborne</span><span>0 Taxiing</span><span>0 Parked</span></div><small>Natural Earth · 1:110m · Offline base map</small><small>No aircraft yet · Airport database in v0.0.2d</small></div></>}</div></div>;
}
