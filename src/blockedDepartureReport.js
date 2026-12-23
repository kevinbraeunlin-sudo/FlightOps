// Read-only export of currently blocked departure inputs. No upload, reset,
// source substitution, or synthetic movement. The pack is exactly the one
// in the local environment, not the latest remote source.
export function blockedDepartureReport(state,environment,at){
 const runtime=state?.poeOperations,s=runtime?.lifecycle,p=runtime?.scenario?.profile;
 if(!s||!p)return null;
 const blocked=[],airportIds=new Set();
 for(const t of s.tails){
  const r=s.records[t.flightKey],g=r?.groundPreview;
  if(t.phase!=="Ready for departure"||!r?.actual||r.actual.OUT!=null||g?.stage!=="Blocked")continue;
  const route=p.routes.find(x=>x.id===r.routeId);
  if(!route)continue;
  airportIds.add(r.originId);
  blocked.push({tail:{id:t.id,modelId:t.modelId,phase:t.phase,airportId:t.airportId,flightKey:t.flightKey,registration:p.fleet.find(x=>x.id===t.id)?.registration},route,scheduled:r.scheduled,actual:r.actual,flightPlan:r.flightPlan,groundPreview:g,parkedStand:(s.parkedStands??s.initialStands)?.[t.id]??null,activationWait:r.activationWait??null});
 }
 if(!blocked.length)return null;
 const airports=[...airportIds].map(id=>({id,signature:runtime.environmentSignature?.find(x=>x[0]===id)??null,ground:environment?.ground?.[id]??null,runways:environment?.runways?.[id]??null,stands:environment?.stands?.[id]??null,preferences:p.airportPreferences?.filter(x=>x.airportId===id)??[]}));
 return {schema:1,kind:"blocked-departure-diagnostic",exportedAt:at,revision:state.revision,cursor:s.cursor,weather:runtime.weather,blocked,airports};
}
