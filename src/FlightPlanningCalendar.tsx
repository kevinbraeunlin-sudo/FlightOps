import React,{useMemo} from "react";
import type {Profile} from "./AirlineSetup";
import {routeAvailabilitySource} from "./routeAvailability.js";
import {draftTypeAvailability} from "./typeRotationPlanning.js";
import TypeWeekSummary from "./TypeWeekSummary";
const DAY=86400000;
export default function FlightPlanningCalendar({profile,view,now,legs,modelIds,excludeIds=[],onResolve,onRequire}:{onRequire?:(row:any,id:string)=>void;onResolve?:(row:any)=>void;profile:Profile;view:any;forecast:any[];now:number;legs:any[];modelIds:string[];excludeIds?:number[]}){
 const at=Math.ceil(now/60000)*60000;
 const plan=useMemo(()=>{
  if(legs.length!==2||legs[0]?.origin?.id!==profile.homebase?.id||!modelIds.length)return null;
  const source=routeAvailabilitySource(profile,view,at,{excludeIds,extend:true});
  return {...draftTypeAvailability(profile,source,legs,modelIds,at,at+7*DAY),projected:!!source.projected};
 },[profile,view,at,legs,modelIds,excludeIds]);
 if(!plan)return <small>Choose allowed aircraft types and a complete hub round trip for the weekly availability check.</small>;
 return <><TypeWeekSummary profile={profile} plan={plan} onResolve={onResolve} onRequire={onRequire}/>{view?.active&&excludeIds.length>0&&<small>Existing dated duties remain commitments. Matching existing round trips are counted once; changed times may still conflict with the old assignments until saved and replanned.</small>}</>;
}
