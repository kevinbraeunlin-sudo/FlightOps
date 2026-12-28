import React,{useEffect,useMemo,useState} from "react";
import type {Airport} from "./AirportSearch";
import {airportAdmission} from "./airportAdmission.js";
import {readNativePackage,cachedNativePackage,admittedNativeStands} from "./nativePackageStore.js";
import {networkStatus,subscribeNetworkStatus,retryNetworkAirport} from "./networkInfrastructure.js";
import {airportGroundMapFit,projectedPoint} from "./airportInfrastructure.js";
import XpAirportTestPanel from "./XpAirportTestPanel";
const colors:Record<string,string>={runway:"#c1cad6",taxiway:"#d8b15e",taxilane:"#a688d8",apron:"#516577",terminal:"#8894a8",hangar:"#788ca0"};
export default function NativeAirportInfrastructure({airport,onBack,embedded=false}:{airport:Airport;onBack:()=>void;embedded?:boolean}){
 const entry=airportAdmission.entryFor(airport),[item,setItem]=useState<any>(()=>cachedNativePackage(airport)),[error,setError]=useState(""),[status,setStatus]=useState(()=>networkStatus(airport.id));
 useEffect(()=>{
  let alive=true;setItem(cachedNativePackage(airport));setStatus(networkStatus(airport.id));setError("");
  const load=()=>{if(!airportAdmission.isAdmitted(airport))return;readNativePackage(airport).then(p=>{if(alive){setItem(p);setError("");}}).catch(e=>{if(alive)setError(String(e?.message||e));});};
  load();const off=subscribeNetworkStatus(id=>{if(id===airport.id&&alive){const n=networkStatus(id);setStatus(n);if(n?.state==="ready")load();}});
  return()=>{alive=false;off();};
 },[airport.id]);
 const data=item?.candidate?.pack,stands=useMemo(()=>item?admittedNativeStands(item):[],[item]);
 const shapes=useMemo(()=>data?.features.filter((f:any)=>colors[f.kind]&&f.geometry?.length>1).map((f:any)=>({...f,pts:f.geometry.map((p:any)=>projectedPoint(p,airport))}))??[],[data,airport.id]);
 const fit=useMemo(()=>airportGroundMapFit(shapes,1.5),[shapes]),w=fit.size*1.5,unit=fit.size/340;
 return <><section>{!embedded&&<button onClick={onBack}>← Airport information</button>}<h3>X-Plane · operational ground</h3>
 <small>Source-pinned native package. Existing legacy saves use their original geometry.</small>
 {!entry?<p>Operational admission pending. No new ground package requested here.</p>:<><strong>Limited native admission</strong><small>Only verified aircraft, gate and runway procedures. Native ground settings are read-only for this rollout.</small>{entry.combinations.map(c=><small key={[c.modelId,c.standId,c.direction,c.runwayEnd].join(":")}>{c.modelId} · {c.direction==="departure"?"Departure":"Arrival"} · RWY {c.runwayEnd}</small>)}</>}
 {status&&<small role="status">{status.message||status.state}</small>}{error&&<p role="alert">{error}</p>}
 {entry&&!item&&status&&<button onClick={()=>retryNetworkAirport(airport.id)}>Retry X-Plane preparation</button>}
 {item&&<><small>Verified package SHA-256: {item.packageSha.slice(0,16)}…</small>{stands.map(s=><strong key={s.id}>{s.label} · {s.standCode?"Code "+s.standCode:"Reviewed stand"}</strong>)}
 <svg aria-label="Admitted native airport ground map" viewBox={[fit.x-w/2,fit.y-fit.size/2,w,fit.size].join(" ")} style={{width:"100%",background:"#101b2c",borderRadius:8}}>
 {shapes.map((f:any)=><polyline key={f.id} points={f.pts.map((p:number[])=>p.join(",")).join(" ")} fill={f.area?colors[f.kind]:"none"} fillOpacity=".3" stroke={colors[f.kind]} strokeWidth={unit*(f.kind==="runway"?3:1)}><title>{f.ref||f.name||f.kind}</title></polyline>)}
 {stands.map(s=>{const [x,y]=projectedPoint({lat:s.position.lat,lon:s.position.lng},airport);return <g key={s.id}><circle cx={x} cy={y} r={unit*5} fill="#66d5b3"/><text x={x+unit*7} y={y-unit*5} fill="#fff" fontSize={unit*9}>{s.label}</text></g>;})}
 </svg><small>Native apt.dat geometry · simulation only. Only the listed gate/runway combinations are admitted.</small></>}
 </section><section><details><summary>X-Plane source &amp; configuration</summary><XpAirportTestPanel key={airport.id} airport={airport}/></details></section></>;
}
