import React,{useEffect,useRef,useState,memo} from "react";
import {geoEquirectangular,geoPath,geoGraticule10} from "d3-geo";
import {feature} from "topojson-client";
import atlas from "world-atlas/countries-110m.json";
import {DEFAULT_CAMERA,WORLD_W,WORLD_H,viewport,normalizeCamera,panCamera,zoomCamera,gesture,MAX_ZOOM,MIN_ZOOM} from "./mapCamera.js";
import {currency} from "./gameConfig.js";
import {formatZone} from "./timezone.js";
import {fallbackMode,mapTransition,sameMap} from "./osmMap.js";
import OnlineMap,{type OSMView,type MapPrefs,type Controls} from "./OnlineMap";
import {visibleAirportsAsync} from "./airportClient.js";
import {offlineMarkerView} from "./airportMarkers.js";
import {countryName,TYPE_LABELS,airportView} from "./airportData.js";
import type {Airport} from "./AirportSearch";
import type {Profile} from "./AirlineSetup";
export type Camera={x:number;y:number;zoom:number};
const projection=geoEquirectangular().scale(WORLD_W/(2*Math.PI)).translate([WORLD_W/2,WORLD_H/2]).precision(.3);
const path=geoPath(projection);
const countries=feature(atlas,atlas.objects.countries).features.map((f:any,i:number)=>({id:String(f.id??i)+"-"+i,d:path(f)||""}));
const graticule=path(geoGraticule10())||"";
const Geography=memo(function Geography(){return <><rect width={WORLD_W} height={WORLD_H} className="map-ocean"/><path d={graticule} className="map-grid"/>{countries.map(c=><path key={c.id} d={c.d} className="map-country"/>)}</>;});
function OfflineMap({camera,setCamera,controls,showAirports,selectedId,onAirport}:{showAirports:boolean;selectedId:number|null;onAirport:(a:Airport)=>void;camera:Camera;setCamera:React.Dispatch<React.SetStateAction<Camera>>;controls:React.MutableRefObject<Controls|null>}){
 const host=useRef<HTMLDivElement>(null),pointers=useRef(new Map<number,{x:number;y:number}>()),[size,setSize]=useState({w:1000,h:500});
 useEffect(()=>{const el=host.current!;const measure=()=>{const r=el.getBoundingClientRect();if(r.width&&r.height)setSize({w:r.width,h:r.height});};measure();const ro=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;ro?.observe(el);window.addEventListener("resize",measure);return()=>{ro?.disconnect();window.removeEventListener("resize",measure);};},[]);
 const {w,h}=size,c=normalizeCamera(camera,w,h),v=viewport(c,w,h);
 const [markers,setMarkers]=useState<Airport[]>([]);
 const markerHistory=useRef<{ids:number[];zoom?:number}>({ids:[]});
 const markerView=offlineMarkerView(c,v,w,h,selectedId);
 useEffect(()=>{if(!showAirports){markerHistory.current={ids:[]};setMarkers([]);return;}let live=true;const timer=setTimeout(()=>{visibleAirportsAsync({...markerView,previousIds:markerHistory.current.ids,previousZoom:markerHistory.current.zoom}).then((a:Airport[])=>{if(live){markerHistory.current={ids:a.map(x=>x.id),zoom:markerView.zoom};setMarkers(a);}}).catch(()=>{/* Keep existing pins on a transient worker error. */});},110);return()=>{live=false;clearTimeout(timer);};},[showAirports,c.x,c.y,c.zoom,w,h,selectedId]);
 const point=(e:React.PointerEvent|WheelEvent)=>{const r=host.current!.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 function down(e:React.PointerEvent){if(e.pointerType==="mouse"&&e.button!==0||pointers.current.size>=2)return;try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}pointers.current.set(e.pointerId,point(e));}
 function move(e:React.PointerEvent){if(!pointers.current.has(e.pointerId))return;const before=gesture([...pointers.current.values()])!;pointers.current.set(e.pointerId,point(e));const after=gesture([...pointers.current.values()])!;setCamera(old=>{const base=normalizeCamera(old,w,h);return before.distance&&after.distance?zoomCamera(base,base.zoom*after.distance/before.distance,before,after,w,h):panCamera(base,after.x-before.x,after.y-before.y,w,h);});}
 function end(e:React.PointerEvent){pointers.current.delete(e.pointerId);}
 useEffect(()=>{const el=host.current!;const onWheel=(e:WheelEvent)=>{e.preventDefault();const p=point(e);setCamera(old=>{const b=normalizeCamera(old,w,h);return zoomCamera(b,b.zoom*Math.exp(-e.deltaY*.002),p,p,w,h);});};el.addEventListener("wheel",onWheel,{passive:false});controls.current={zoom:n=>setCamera(old=>{const b=normalizeCamera(old,w,h),p={x:w/2,y:h/2};return zoomCamera(b,b.zoom*Math.pow(1.5,n),p,p,w,h);}),reset:()=>setCamera({...DEFAULT_CAMERA})};return()=>{el.removeEventListener("wheel",onWheel);controls.current=null;};},[w,h,setCamera,controls]);
 return <div ref={host} className="map-gesture" role="region" aria-label="Offline world map" tabIndex={0} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={e=>{const ds:Record<string,[number,number]>={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};if(ds[e.key]){e.preventDefault();const [dx,dy]=ds[e.key];setCamera(old=>panCamera(normalizeCamera(old,w,h),dx,dy,w,h));}else if(["+","=","-","Home"].includes(e.key)){e.preventDefault();if(e.key==="Home")controls.current?.reset();else controls.current?.zoom(e.key==="-"?-1:1);}}}><svg width="100%" height="100%" viewBox={`${c.x-v.width/2} ${c.y-v.height/2} ${v.width} ${v.height}`} aria-hidden="true"><Geography/></svg>{showAirports&&markers.map(a=>{const x=(((a.lng+180)/360*1000)-(c.x-v.width/2))/v.width*100,y=(((90-a.lat)/180*500)-(c.y-v.height/2))/v.height*100;if(x<0||x>100||y<0||y>100)return null;return <button key={a.id} className={"airport-map-pin offline-airport-pin "+(a.id===selectedId?"selected ":"")+(a.type==="large_airport"?"major ":"")+"with-label"} style={{left:x+"%",top:y+"%"}} aria-label={a.name+" "+(a.icao||a.ident)} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onAirport(a);}}><span className="airport-pin-dot"/><span className="airport-pin-label">{a.iata||a.icao||a.ident}</span></button>;})}</div>;
}
const Button=({icon,label,onClick,disabled=false}:{icon:string;label:string;onClick:()=>void;disabled?:boolean})=><button className="float-icon" disabled={disabled} onClick={onClick} aria-label={label} title={label}><span aria-hidden="true">{icon}</span><small>{label}</small></button>;
export default function WorldMap({camera,setCamera,onlineView,profile,name,now,paused,prefs,setPrefs,go,visible,jumpRequest,onStartupReady,searchAirport}:{searchAirport:Airport|null;onStartupReady:()=>void;visible:boolean;jumpRequest:OSMView|null;onlineView:React.MutableRefObject<OSMView>;camera:Camera;setCamera:React.Dispatch<React.SetStateAction<Camera>>;profile:Profile;name:string;now:number;paused:boolean;prefs:MapPrefs;setPrefs:React.Dispatch<React.SetStateAction<MapPrefs>>;go:(id:string)=>void}){
 const [airportsVisible,setAirportsVisible]=useState(true),[selected,setSelected]=useState<Airport|null>(null),[markerError,setMarkerError]=useState("");
 useEffect(()=>{if(searchAirport){setSelected(searchAirport);setAirportsVisible(true);}},[searchAirport]);
 const [warning,setWarning]=useState(""),[layers,setLayers]=useState(false),[zoom,setZoom]=useState(onlineView.current.zoom);
 type Slot={id:number;mode:MapPrefs["mode"];style:MapPrefs["style"];view:{current:OSMView};controls:{current:Controls|null}};
 type Slots={active:Slot|null;pending:Slot|null};
 const serial=useRef(0),offlineControls=useRef<Controls|null>(null);
 const [slots,setSlots]=useState<Slots>(()=>({active:null,pending:null})),latestSlots=useRef(slots);
 const transition=(event:any)=>{const next=mapTransition(latestSlots.current,event) as Slots;if(next!==latestSlots.current){latestSlots.current=next;setSlots(next);}return next;};
 const request=(mode:MapPrefs["mode"],style:MapPrefs["style"])=>{
  const slot:Slot={id:++serial.current,mode,style,view:{current:{...onlineView.current}},controls:{current:null}};
  transition({type:"request",slot});
 };
 useEffect(()=>{request(navigator.onLine===false?"offline":prefs.mode,prefs.style);if(navigator.onLine===false&&prefs.mode!=="offline")setPrefs(old=>({...old,mode:"offline"}));},[prefs.mode,prefs.style]);
 useEffect(()=>{if(!visible)setLayers(false);},[visible]);
 useEffect(()=>{if(!jumpRequest)return;for(const slot of [latestSlots.current.active,latestSlots.current.pending]){if(slot){slot.view.current={...jumpRequest};slot.controls.current?.jump?.(jumpRequest);}}},[jumpRequest]);
 const {active,pending}=slots;
 const startupReported=useRef(false);
 useEffect(()=>{if(!startupReported.current&&(active||prefs.mode==="offline")){startupReported.current=true;onStartupReady();}},[active,prefs.mode,onStartupReady]);
 const control=active?active.controls:offlineControls,switching=!!pending,locked=!!active&&switching;
 function change(mode:MapPrefs["mode"],style=prefs.style){setWarning("");if(mode!=="offline"&&navigator.onLine===false){setWarning("No internet connection");return;}request(mode,style);setPrefs(old=>({...old,mode,style}));}
 function ready(slot:Slot){if(latestSlots.current.pending?.id!==slot.id)return;transition({type:"ready",id:slot.id});onlineView.current={...slot.view.current};setZoom(slot.view.current.zoom);setWarning("");}
 function failed(slot:Slot,reason:string){
  const current=latestSlots.current;if(current.active?.id!==slot.id&&current.pending?.id!==slot.id)return;
  setWarning(reason);if(navigator.onLine===false){request("offline",prefs.style);setPrefs(old=>({...old,mode:"offline"}));return;}
  const next=transition({type:"failed",id:slot.id});
  if(next.active){setPrefs(old=>({...old,mode:next.active!.mode,style:next.active!.style}));return;}
  if(next.pending)return;
  const mode=fallbackMode(slot.mode,true) as MapPrefs["mode"];request(mode,slot.style);setPrefs(old=>({...old,mode,style:slot.style}));
 }
 function saveView(slot:Slot,v:OSMView){if(latestSlots.current.active?.id===slot.id){onlineView.current={...v};setZoom(v.zoom);}}
 return <div className="full-map">
  <div className={"offline-underlay "+(active?"underlay-hidden":"")}><OfflineMap camera={camera} setCamera={setCamera} controls={offlineControls} showAirports={airportsVisible&&!active} selectedId={selected?.id??null} onAirport={setSelected}/></div>
  {[active,pending].filter((slot):slot is Slot=>!!slot).map(slot=><div key={slot.id} className={"online-layer "+(active?.id===slot.id?"map-visible":"")+(locked&&active?.id===slot.id?" map-switching":"")} aria-hidden={active?.id!==slot.id} inert={active?.id!==slot.id||locked}><OnlineMap airportsVisible={airportsVisible} selectedId={selected?.id??null} onAirport={setSelected} onMarkerError={message=>{if(latestSlots.current.active?.id===slot.id)setMarkerError(message);}} view={slot.view} prefs={{...prefs,mode:slot.mode,style:slot.style}} controls={slot.controls} onReady={()=>ready(slot)} onFail={reason=>failed(slot,reason)} onWarning={reason=>{if(latestSlots.current.active?.id===slot.id)setWarning(reason);}} onZoom={()=>{}} onView={v=>saveView(slot,v)}/></div>)}
  <div className="floating-top"><button className="float-pill airline-pill" onClick={()=>go("Airline")}><img className="map-brand-logo" src={import.meta.env.BASE_URL+"flightops-logo-v2.webp"} alt="FlightOps" width="36" height="36"/><strong>{name}</strong></button><button className="float-pill balance-pill" onClick={()=>go("Finance")}>{currency(profile.balance)}</button><button className="float-pill gear-pill" aria-label="Settings" onClick={()=>go("Settings")}>⚙</button></div>
  <div className="floating-clock"><button className="float-pill" onClick={()=>go("Overview")}><span className={paused?"clock-dot paused-dot":"clock-dot"}/>{formatZone(now,"UTC","time")} UTC · {paused?"Paused":"Running"}</button></div>
  <div className="float-left"><Button icon="✈" label="Fleet" onClick={()=>go("Fleet")}/><Button icon="♟" label="Crew" onClick={()=>go("Crew")}/><Button icon="⌁" label="OCC" onClick={()=>go("Operations")}/></div>
  <div className="float-right"><Button icon="+" label="Zoom in" disabled={locked} onClick={()=>control.current?.zoom(1)}/><Button icon="−" label="Zoom out" disabled={locked} onClick={()=>control.current?.zoom(-1)}/><Button icon="◎" label="Reset" disabled={locked} onClick={()=>control.current?.reset()}/><Button icon="▱" label="Layers" onClick={()=>setLayers(x=>!x)}/><Button icon="▶" label="Fly" onClick={()=>go("Fly")}/></div>
  {layers&&<div className="layers-pop" role="region" aria-label="Map layers"><div className="layers-title"><strong>Map layers</strong><button aria-label="Close layers" onClick={()=>setLayers(false)}>×</button></div><label>Map style<select value={prefs.mode==="vector"?prefs.style:prefs.mode} onChange={e=>{const v=e.target.value;if(v==="dark"||v==="light")change("vector",v);else change(v as MapPrefs["mode"]);}}><option value="dark">Dark · vector</option><option value="light">Light · vector</option><option value="raster">OSM standard · raster</option><option value="offline">Offline · Natural Earth</option><option disabled>Satellite · planned</option></select></label>{(["runways","taxiways"] as const).map(k=><label className="map-layer-toggle" key={k}><span>{k==="runways"?"Runways":"Taxiways"}</span><input type="checkbox" checked={prefs[k]} disabled={prefs.mode!=="vector"} onChange={e=>setPrefs(old=>({...old,[k]:e.target.checked}))}/></label>)}<label className="map-layer-toggle"><span>Airports</span><input type="checkbox" checked={airportsVisible} onChange={e=>{setAirportsVisible(e.target.checked);if(!e.target.checked){setSelected(null);setMarkerError("");}}}/></label><small>Every airport marker has a code. Existing on-screen airports remain during zoom-in; further airports appear as space allows. Flight, gate, weather and day/night layers follow later.</small><button onClick={()=>{if(navigator.onLine!==false)change("vector");else setWarning("No internet connection");}}>Retry online map</button></div>}
  {selected&&!layers&&airportsVisible&&<section className="airport-map-popup" aria-label="Airport information"><div className="airport-popup-top"><strong>{selected.icao||selected.ident}{selected.iata?" · "+selected.iata:""}</strong><button aria-label="Close airport" onClick={()=>setSelected(null)}>×</button></div><b>{selected.name}</b><small>{[selected.city,countryName(selected.country)].filter(Boolean).join(" · ")}</small><small>{TYPE_LABELS[selected.type]}{selected.scheduled?" · Scheduled service":""}{selected.elevationFt!=null?" · "+selected.elevationFt.toLocaleString("en-US")+" ft":""}</small><button onClick={()=>{const v=airportView(selected);if(!v)return;onlineView.current=v;for(const slot of [latestSlots.current.active,latestSlots.current.pending])if(slot){slot.view.current={...v};slot.controls.current?.jump?.(v);}setCamera({x:(v.lng+180)/360*1000,y:(90-v.lat)/180*500,zoom:16});}}>Zoom to airport</button></section>}
  <div className="floating-bottom"><div className="map-health" role="status">{active?(active.mode==="vector"?"OSM vector":"OSM raster"):"Natural Earth"} · {switching?(active?"Switching map…":"Loading online…"):active?"z"+zoom.toFixed(1):"Offline"}{warning&&<small>{warning}</small>}{markerError&&<small>{markerError}</small>}</div><div className="flight-counts">0 Airborne · 0 Taxiing · 0 Parked</div><div className="floating-dock" role="navigation" aria-label="Map navigation">{[{id:"More",icon:"▤",label:"Airline"},{id:"Search",icon:"⌕",label:"Search"},{id:"Flights",icon:"⇄",label:"Flights"},{id:"Market",icon:"✈",label:"Market"}].map(p=><button key={p.id} onClick={()=>go(p.id)}><span aria-hidden="true">{p.icon}</span><small>{p.label}</small></button>)}</div><div className="map-credit">{active?<><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>{active.mode==="vector"&&" · OpenFreeMap · OpenMapTiles"}</>:"Natural Earth · offline world map"} · v0.0.2d.2a</div></div>
 </div>;
}
