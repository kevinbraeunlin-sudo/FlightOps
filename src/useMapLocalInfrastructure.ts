import {useEffect,useMemo,useState} from "react";
import {visibleAirportsAsync} from "./airportClient.js";
import {localMapCandidates} from "./mapLocalInfrastructure.js";
import {networkAirportIds,networkStatus,subscribeNetworkStatus} from "./networkInfrastructure.js";
import {readCachedXpMap,subscribeXpMap} from "./xpSourceAcquisition.js";
import {cachedNativePackage} from "./nativePackageStore.js";
import {airportAdmission} from "./airportAdmission.js";
import {chooseXpMap,combineXpMaps,xpMapFromNativePackage} from "./xpMapGeometry.js";
export function useMapLocalInfrastructure(view:any,visible:boolean,profile:any,setupHubId:number|null=null){
 const networkKey=networkAirportIds(profile?.homebase,profile?.routes,profile?.openedRoutes,setupHubId).sort((a,b)=>a-b).join(",");
 const [packs,setPacks]=useState<any[]>([]),[revision,setRevision]=useState(0);
 useEffect(()=>{if(!visible)return;const refresh=()=>setRevision(v=>v+1),off=subscribeXpMap(refresh),offNetwork=subscribeNetworkStatus(id=>{if(networkStatus(id)?.state==="ready")refresh();});return()=>{off();offNetwork();};},[visible]);
 useEffect(()=>{
  let live=true;
  if(!visible||!view||!networkKey){setPacks(old=>old.length?[]:old);return;}
  // Read only explicitly selected founding hub / committed network airports and verified local bytes. Camera motion
  // never requests a source, invokes audit/dispatch or activates an airport.
  const timer=window.setTimeout(async()=>{
   try{
    const network=new Set(networkKey.split(",").map(Number));
    const candidates=localMapCandidates((await visibleAirportsAsync({...view,networkIds:[...network]})).filter(a=>network.has(a.id)),view),next:any[]=[];
    for(const airport of candidates){
     if(!live||next.length>=4)break;
     const native=airportAdmission.isAdmitted(airport)?cachedNativePackage(airport):null;
     const raw=await readCachedXpMap(airport);
     if(!live)return;
     const map=chooseXpMap(raw,xpMapFromNativePackage(native));if(map)next.push(map);
    }
    if(live)setPacks(old=>old.length===next.length&&old.every((p,i)=>p===next[i])?old:next);
   }catch{if(live)setPacks([]);}
  },100);
  return()=>{live=false;window.clearTimeout(timer);};
 },[view?.key,visible,revision,networkKey]);
 // Filter immediately on network removal, even before an async cache read finishes.
 return useMemo(()=>{const ids=new Set(networkKey.split(",").map(Number));return combineXpMaps(packs.filter(p=>ids.has(p.airportId)));},[packs,networkKey]);
}
