// Native movement check, deliberately independent of runway selection and Tower.
// A local pass is not approval of an entire departure or airport.
export function checkXpNativePushback({stand,modelId,trial,origin,surface,barriers,native}){
 const {liveGroundPath,livePose,liveRunwayLimit,distance}=native;
 const toPoint=s=>({lat:s.coordinates[1],lng:s.coordinates[0]});
 const near=(a,b)=>distance(a,b)*1852<=.1;
 const angle=(a,b)=>Math.abs((a-b+540)%360-180);
 const same=(a,b)=>near(a,b)&&angle(a.heading,b.heading)<=5;
 const samples=trial?.aligned?.samples,forward=trial?.taxiOut?.samples;
 if(!Array.isArray(samples)||samples.length<2||!Array.isArray(forward)||forward.length<2)throw Error('Missing pushback or forward taxi samples');
 const push=liveGroundPath(samples.map(toPoint),modelId,22.5,true);
 const taxi=liveGroundPath(forward.map(toPoint),modelId,22.5,false);
 if(!Number.isFinite(push.length)||push.length<=0||!Number.isFinite(taxi.length)||taxi.length<=0)throw Error('Invalid native path');
 if(!same(livePose(push,0),{...toPoint(stand),heading:stand.headingTrue}))throw Error('Parked pose mismatch');
 if(!same(livePose(push,push.length),livePose(taxi,0)))throw Error('Native forward taxi handoff mismatch');
 if(!near(livePose(taxi,taxi.length),toPoint(forward.at(-1))))throw Error('Native network anchor mismatch');
 for(const [path,tow] of [[push,true],[taxi,false]]){
  const limit=liveRunwayLimit(path,barriers,origin,null,0,tow);
  if(limit.distance!==path.length||limit.kind!==(tow?'pushback complete':'runway entry not verified'))throw Error('Protected runway conflict: '+limit.kind);
  const check=s=>{const p=livePose(path,s);if(![p.lat,p.lng,p.heading].every(Number.isFinite)||!surface.paved(surface.xy([p.lng,p.lat]))||surface.runway(surface.xy([p.lng,p.lat])))throw Error('Native path outside safe pavement');};
  for(let s=0;s<path.length;s+=1)check(s);check(path.length);
 }
 return {status:'passed',pushbackM:push.length,taxiJoinM:taxi.length,networkSourceNode:trial.taxiOut.networkEndNode,operational:false};
}

// A tie-down may permit self-taxi, but source ramp type alone is not that
// permission. Independently sample both directions; never reverse arrival.
export function checkXpNativeStandAccess({stand,modelId,candidate,anchor,direction,origin,surface,barriers,native}){
 const {liveGroundPath,livePose,liveRunwayLimit,distance}=native;
 if(!['arrival','departure'].includes(direction)||candidate?.direction!==direction||!Array.isArray(candidate.samples)||candidate.samples.length<2)throw Error('Missing independent stand access');
 const points=candidate.samples.map(s=>({lat:s.coordinates[1],lng:s.coordinates[0]}));
 const path=liveGroundPath(points,modelId,22.5),start=livePose(path,0),end=livePose(path,path.length),park=direction==='arrival'?end:start,join=direction==='arrival'?start:end;
 const turn=(a,b)=>Math.abs((a-b+540)%360-180),near=(a,b)=>distance(a,b)*1852<=.1;
 if(!near(park,{lat:stand.coordinates[1],lng:stand.coordinates[0]})||turn(park.heading,stand.headingTrue)>5)throw Error('Native parked pose mismatch');
 if(!near(join,anchor))throw Error('Mapped network anchor mismatch');
 const limit=liveRunwayLimit(path,barriers,origin,null);
 if(limit.kind!=='runway entry not verified'||limit.distance!==path.length)throw Error('Protected runway conflict: '+limit.kind);
 const check=s=>{const p=livePose(path,s);if(![p.lat,p.lng,p.heading].every(Number.isFinite)||!surface.paved(surface.xy([p.lng,p.lat]))||surface.runway(surface.xy([p.lng,p.lat])))throw Error('Native path outside safe pavement');};
 for(let s=0;s<path.length;s+=1)check(s);check(path.length);
 return {status:'sampled',distanceM:path.length,networkSourceNode:candidate.networkSourceNode,procedureVerified:false,operational:false};
}
