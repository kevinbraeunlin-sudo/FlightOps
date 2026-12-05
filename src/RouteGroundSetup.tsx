import React,{useEffect,useState} from "react";
import AirportInfrastructurePage from "./AirportInfrastructurePage";
import {airportDetailsAsync} from "./airportClient.js";
import {airportPreference} from "./airportPreferences.js";
import type {Homebase,Profile} from "./AirlineSetup";
import type {Airport} from "./AirportSearch";
export type GroundSelection={airport:Homebase;direction:"departure"|"arrival";routeId?:number};
export function RouteGroundLinks({origin,destination,paired,profile,onOpen,busy,routeId,returnRouteId}:{routeId?:number;returnRouteId?:number;origin:Homebase|null;destination:Homebase|null;paired:boolean;profile:Profile;onOpen:(s:GroundSelection)=>void;busy:boolean}){
 const airports=[...(origin?[{airport:origin,directions:paired?["departure","arrival"]:["departure"]}]:[]),...(destination&&destination.id!==origin?.id?[{airport:destination,directions:paired?["arrival","departure"]:["arrival"]}]:[])];
 return <div className="homebase-summary"><h3>Ground operations · Taxi routes</h3><small>Airport defaults are inherited automatically. Configure before saving or after creating the route. No preference is required for automatic routing.</small>{airports.map(({airport,directions})=><div key={airport.id}><strong>{airport.iata||airport.icao||airport.ident} · {airport.name}</strong>{directions.map(d=>{const direction=d as "departure"|"arrival",outbound=airport.id===origin?.id?direction==="departure":direction==="arrival",id=outbound?routeId:returnRouteId,count=airportPreference(profile,airport.id).taxiRoutes.filter(r=>r.direction===direction&&(r.routeId==null||r.routeId===id)).length;return <div key={d}><button disabled={busy} onClick={()=>onOpen({airport,direction,routeId:id})}>{direction==="departure"?"Taxi-out":"Taxi-in"} · {count?count+" saved preferences":"Automatic / configure"} →</button></div>;})}</div>)}<small>Save a flight first to configure flight-only preferences. Choose aircraft type separately; dispatch falls back to other mapped paths.</small></div>;
}
export default function RouteGroundSetup({selection,profile,busy,act,onBack}:{selection:GroundSelection;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;onBack:()=>void}){
 const [airport,setAirport]=useState<Airport|null>(null),[error,setError]=useState("");
 useEffect(()=>{let alive=true;airportDetailsAsync(selection.airport.id).then(d=>{if(alive){if(d)setAirport(d.airport);else setError("Airport not in catalog");}}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[selection.airport.id]);
 if(!airport)return <section><button onClick={onBack}>← Route editor</button><p>{error||"Opening airport taxi planner…"}</p></section>;
 return <AirportInfrastructurePage airport={airport} profile={profile} busy={busy} act={act} initialDirection={selection.direction} initialRouteId={selection.routeId} onBack={onBack} backLabel="Route editor"/>;
}
