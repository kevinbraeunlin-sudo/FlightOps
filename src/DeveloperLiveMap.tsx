import React,{useMemo,useRef,useState} from "react";
import OnlineMap,{type Controls,type MapPrefs,type OSMView} from "./OnlineMap";
import {cachedTaxiwayGeoJSON} from "./osmMap.js";
import {cachedRunwayGeometry} from "./runwayMapGeometry.js";
import {getAircraft} from "./aircraft.js";
import {standCatalog} from "./gatePlanning.js";
import MunichDayMap from "./MunichDayMap";
export default function DeveloperLiveMap({session,markers,selected,onSelect}:{session:any;markers:any[];selected:number|null;onSelect:(id:number)=>void}){
 const airport=session.scenario.profile.homebase,view=useRef<OSMView>({lat:airport.lat,lng:airport.lng,zoom:12}),controls=useRef<Controls|null>(null);
 const [mode,setMode]=useState<"vector"|"raster"|"geometry">(navigator.onLine===false?"geometry":"vector"),[warning,setWarning]=useState(""),[ready,setReady]=useState(false);
 const ground=useMemo(()=>({[airport.id]:session.ground}),[session.ground,airport.id]);
 const taxiways=useMemo(()=>cachedTaxiwayGeoJSON(ground),[ground]),runways=useMemo(()=>cachedRunwayGeometry(ground,{[airport.id]:session.runways}),[ground,session.runways,airport.id]);
 const stands=useMemo(()=>standCatalog(session.ground,airport.icao),[session.ground,airport.icao]);
 const aircraft=useMemo(()=>markers.map(m=>({...m,icao:getAircraft(m.modelId)?.icao,registration:session.scenario.profile.fleet.find((a:any)=>a.id===m.id)?.registration??"LAB-"+m.id,route:m.ghost?"GHOST":"POE",altitudeReference:"MSL"})),[markers,session.scenario.profile.fleet]);
 const prefs:MapPrefs={mode:mode==="raster"?"raster":"vector",style:"dark",runways:true,taxiways:true};
 return <div><div className="traffic-lab-controls"><label>Map<select value={mode} onChange={e=>{setReady(false);setMode(e.target.value as any);setWarning("");}}><option value="vector">Main map · OSM vector</option><option value="raster">Main map · OSM raster</option><option value="geometry">Offline geometry</option></select></label><button onClick={()=>controls.current?.jump?.({lat:airport.lat,lng:airport.lng,zoom:15})}>Airport</button><button onClick={()=>controls.current?.jump?.({lat:airport.lat,lng:airport.lng,zoom:10})}>Terminal area</button></div>
 {mode==="geometry"?<MunichDayMap airport={airport} ground={session.ground} runways={session.runways} markers={markers} selected={selected} onSelect={onSelect} initialFootprints/>:<div style={{position:"relative",height:"55dvh",minHeight:280,overflow:"hidden",background:"#101b28"}}><OnlineMap key={mode} view={view} prefs={prefs} controls={controls} routeData={{type:"FeatureCollection",features:[]}} cachedTaxiways={taxiways} cachedRunways={runways} stands={stands} aircraft={aircraft} animate={false} airportsVisible={true} selectedId={null} homebaseId={airport.id} onAircraft={onSelect} onAirport={a=>controls.current?.jump?.({lat:a.lat,lng:a.lng,zoom:15})} onReady={()=>setReady(true)} onFail={reason=>{setWarning(reason);setReady(false);setMode(mode==="vector"?"raster":"geometry");}} onWarning={setWarning} onZoom={()=>{}} onMarkerError={setWarning}/>{!ready&&<small style={{position:"absolute",top:8,left:8,zIndex:2}}>Loading main map…</small>}</div>}
 <small>Developer traffic only · {mode==="geometry"?"mapped offline geometry":"same OSM renderer as main map"} · {aircraft.length} visible snapshot markers{warning?" · "+warning:""} · {mode!=="geometry"&&<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}</small></div>;
}
