import React,{useEffect,useState} from "react";
import {airportAdmission} from "./airportAdmission.js";
import {networkStatus,retryNetworkAirport,subscribeNetworkStatus} from "./networkInfrastructure.js";
import {cachedNativePackage,admittedNativeStands} from "./nativePackageStore.js";

export function useHubPreparation(airport:any){
 const [,refresh]=useState(0),id=airport?.id;
 useEffect(()=>{if(id==null)return;const off=subscribeNetworkStatus(changed=>{if(changed===id)refresh(n=>n+1);});refresh(n=>n+1);return()=>{off();};},[id]);
 const status=id==null?null:networkStatus(id),admitted=airportAdmission.isAdmitted(airport),native=admitted?cachedNativePackage(airport):null;
 return {status,admitted,ready:!!native,admittedStands:native?admittedNativeStands(native).length:null,mappedStands:status?.xp?.summary?.stands??null};
}
export function HubPreparation({airport,preparation}:{airport:any;preparation:ReturnType<typeof useHubPreparation>}){
 const {status,admitted,ready,admittedStands,mappedStands}=preparation,xp=status?.xp;
 return <div className="hub-preparation" aria-label="X-Plane hub preparation">
  <strong>X-Plane airport data</strong>
  <div role="status" aria-live="polite">
   <small>{ready?"Verified native package ready":status?.message||"Preparing selected airport…"}</small>
   {xp?.status&&<small>{xp.status==="staged"?"Source downloaded and verified":xp.reason||"Checking X-Plane source…"}</small>}
   {mappedStands!==null&&<small>{mappedStands} mapped source stands{admittedStands!==null?" · "+admittedStands+" admitted stands":""}</small>}
   {!admitted&&<small>Operational admission pending. Source data alone cannot enable flights.</small>}
  </div>
  {["offline","error","unavailable"].includes(status?.state)||["error","not-published","unavailable"].includes(xp?.status)?<button type="button" onClick={()=>retryNetworkAirport(airport.id)}>Retry X-Plane download</button>:null}
 </div>;
}
