import {useEffect,useMemo,useState} from "react";
import {visibleAirportsAsync,airportDetailsAsync} from "./airportClient.js";
import {readInfrastructure,subscribeInfrastructureChanges} from "./infrastructureClient.js";
import {localMapCandidates} from "./mapLocalInfrastructure.js";
import {networkAirportIds} from "./networkInfrastructure.js";
import {cachedTaxiwayGeoJSON} from "./osmMap.js";
import {cachedRunwayGeometry} from "./runwayMapGeometry.js";
import {standCatalog} from "./gatePlanning.js";
import {applyStandCodeOverrides} from "./standCodes.js";
type Pack={airport:any;data:any;runways:any[];stands:any[]};
export function useMapLocalInfrastructure(view:any,visible:boolean,profile:any){
 const networkKey=networkAirportIds(profile?.homebase,profile?.routes,profile?.openedRoutes).sort((a,b)=>a-b).join(",");
 const [packs,setPacks]=useState<Pack[]>([]),[revision,setRevision]=useState(0);
 useEffect(()=>visible?subscribeInfrastructureChanges(()=>setRevision(v=>v+1)):undefined,[visible]);
 useEffect(()=>{
  let live=true;
  if(!visible||!view||!networkKey){setPacks(old=>old.length?[]:old);return;}
  // Keep the previous visible geometry while a new view is being read.
  const timer=window.setTimeout(async()=>{
   try{
    const network=new Set(networkKey.split(",").map(Number));
    const candidates=localMapCandidates((await visibleAirportsAsync(view)).filter(a=>network.has(a.id)),view),next:Pack[]=[];
    for(const airport of candidates){
     if(!live||next.length>=4)break;
     const cached=await readInfrastructure(airport);
     if(!live)return;
     if(!cached.data)continue;
     const details=await airportDetailsAsync(airport.id).catch(()=>null);
     if(!live)return;
     next.push({airport,data:cached.data,runways:details?.runways||[],stands:standCatalog(cached.data,airport.icao||airport.ident)});
    }
    if(live)setPacks(next);
   }catch{if(live)setPacks([]);}
  },300);
  return()=>{live=false;window.clearTimeout(timer);};
 },[view?.key,visible,revision,networkKey]);
 const geometry=useMemo(()=>{
  const ground=Object.fromEntries(packs.map(p=>[p.airport.id,p.data])),runways=Object.fromEntries(packs.map(p=>[p.airport.id,p.runways]));
  return {taxiways:cachedTaxiwayGeoJSON(ground),runways:cachedRunwayGeometry(ground,runways)};
 },[packs]);
 const codeKey=JSON.stringify((profile?.airportPreferences||[]).map(p=>[p.airportId,p.standCodes||[]]));
 const stands=useMemo(()=>Object.fromEntries(packs.map(p=>[p.airport.id,applyStandCodeOverrides(p.stands,profile,p.airport.id)])),[packs,codeKey]);
 return {...geometry,stands};
}
