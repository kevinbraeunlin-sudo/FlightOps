// Stand-to-taxiway geometric hypotheses for the A320 sandbox only.
// A positive result is not a clearance, a source edge, or a verified pushback procedure.
export function inferXpPushbacks(a,pavement,runways,options={}){
 const minimumCode=options.minimumCode||"C",diagnostic=options.diagnostic===true;
 if(!/^[A-F]$/.test(minimumCode))throw Error("Invalid diagnostic aircraft code");
 const reference=options.reference??{lat:19.436,lng:-99.072},scale=options.reference?111320*Math.cos(reference.lat*Math.PI/180):105000;
 const xy=c=>[(c[0]-reference.lng)*scale,(c[1]-reference.lat)*111320],ll=p=>[p[0]/scale+reference.lng,p[1]/111320+reference.lat];
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],norm=p=>Math.hypot(...p);
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const polys=pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p[0])),maxX:Math.max(...r[0].map(p=>p[0])),minY:Math.min(...r[0].map(p=>p[1])),maxY:Math.max(...r[0].map(p=>p[1]))}));
 const rw=runways.map(f=>f.geometry.coordinates[0].map(xy));
 const paved=p=>polys.some(b=>p[0]>=b.minX&&p[0]<=b.maxX&&p[1]>=b.minY&&p[1]<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r)))&&!rw.some(r=>inside(p,r));
 const nodes=new Map(a.nodes.map(n=>[n.id,xy(n.coordinates)])),runwayNodes=new Set(a.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 const edges=a.edges.filter(e=>e.kind==="taxiway"&&e.maxCode>=minimumCode&&!e.oneway&&!e.zones?.length&&!runwayNodes.has(e.from)&&!runwayNodes.has(e.to)&&nodes.has(e.from)&&nodes.has(e.to));
 const stands=a.stands.map(s=>xy(s.coordinates));const candidates=[];
 for(const [index,s] of a.stands.entries()){
  if(s.kind!=="gate"||s.maxCode<minimumCode||!s.maxCode||!diagnostic&&!s.aircraftTypes?.includes("jets"))continue;
  const p=stands[index];if(!paved(p))continue;let best=null;
  // A straight reverse ray preserves parked aircraft heading. No diagonal snap.
  const h=(s.headingTrue+180)*Math.PI/180,u=[Math.sin(h),Math.cos(h)];
  for(const e of edges){const b=nodes.get(e.from),v=sub(nodes.get(e.to),b),w=sub(b,p),den=cross(u,v);if(Math.abs(den)<1e-8)continue;
   const t=cross(w,v)/den,k=cross(w,u)/den;if(t<20||t>130||k<0||k>1)continue;
   // Reject nearly parallel joins and endpoints close to another junction.
   if(Math.abs(dot(u,v)/norm(v))>0.85||Math.min(k,1-k)*norm(v)<3)continue;
   const q=[p[0]+u[0]*t,p[1]+u[1]*t];
   let ok=true;for(let i=0,n=Math.ceil(t/2);i<=n;i++){const m=[p[0]+u[0]*t*i/n,p[1]+u[1]*t*i/n];
    if(!paved(m)){ok=false;break;}
    if(i>0&&stands.some((z,j)=>j!==index&&norm(sub(z,p))>5&&norm(sub(z,m))<12)){ok=false;break;}
   }
   if(!ok||best&&best.lengthM<=t)continue;
   const turns=[nodes.get(e.from),nodes.get(e.to)].map(end=>roundedReverse(p,q,end,paved)).filter(Boolean).sort((x,y)=>x.turnDeg-y.turnDeg);const chosen=!options.reference&&/^T2 (Gate|Spot) (6[2-9]|7[0-9]|8[01])$/.test(s.name)?turns.find(t=>t.taxiHeading>=270&&t.taxiHeading<=360):turns[0];
   best={aligned:chosen?{length:chosen.length,turnDeg:chosen.turnDeg,taxiHeading:chosen.taxiHeading,samples:chosen.samples.map(x=>({coordinates:ll(x.p),heading:x.heading,s:x.s}))}:null,standIndex:index,name:s.name,code:minimumCode,sourceCode:s.maxCode,towSourceNodes:[e.from,e.to],towSourceCode:e.maxCode,path:[s.coordinates,ll(q)],lengthM:t,taxiway:e.name,connection:"inferred-reverse-ray",operational:false,heading:s.headingTrue};
  }
  if(best)candidates.push({...best,lengthM:Math.round(best.lengthM)});
 }
 return candidates;
}
export function xpPushbackMarker(candidate,elapsed){
 const t=Math.max(0,Math.min(1,elapsed*1.5/candidate.lengthM)),a=candidate.path[0],b=candidate.path[1];
 return {id:-1780201,ghost:true,modelId:"a320-200",icao:"A320",registration:"XP-TEST",number:"XP pushback trial",route:candidate.name+" · inferred geometry",lng:a[0]+(b[0]-a[0])*t,lat:a[1]+(b[1]-a[1])*t,heading:candidate.heading,phase:t===1?"Test complete":"Ghost pushback (geometry)",airborne:false,parked:false,aglFt:0,groundSpeedKt:t===1?0:2.9,done:t===1};
}

// Rounded reverse transition. Preview-only centerline samples, no footprint approval.
function roundedReverse(p,q,end,paved){
 const d=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]),unit=(a,b)=>[(b[0]-a[0])/d(a,b),(b[1]-a[1])/d(a,b)],h=u=>(Math.atan2(-u[0],-u[1])*180/Math.PI+360)%360;
 const u=unit(p,q),v=unit(q,end),turn=Math.acos(Math.max(-1,Math.min(1,u[0]*v[0]+u[1]*v[1])));
 if(!Number.isFinite(turn)||turn<0.25||turn>2.1)return null;
 const limit=Math.min(24,d(p,q)-10,d(q,end)-5);if(limit<10)return null;for(const t of [...new Set([limit,Math.min(limit,18),Math.min(limit,12),10])]){const result=sampleTurn(t);if(result)return result;}return null;
 function sampleTurn(t){
 const start=[q[0]-u[0]*t,q[1]-u[1]*t],finish=[q[0]+v[0]*t,q[1]+v[1]*t],samples=[];
 let length=0;
 function add(x,heading){if(!paved(x))return false;if(samples.length)length+=d(samples.at(-1).p,x);samples.push({p:x,heading,s:length});return true;}
 const n=Math.max(1,Math.ceil(d(p,start)/1.5));for(let i=0;i<=n;i++){const f=i/n;if(!add([p[0]+(start[0]-p[0])*f,p[1]+(start[1]-p[1])*f],h(u)))return null;}
 const m=Math.ceil(t*2/1.5);for(let i=1;i<=m;i++){const f=i/m,g=1-f,x=[g*g*start[0]+2*g*f*q[0]+f*f*finish[0],g*g*start[1]+2*g*f*q[1]+f*f*finish[1]],tangent=[g*(q[0]-start[0])+f*(finish[0]-q[0]),g*(q[1]-start[1])+f*(finish[1]-q[1])];if(!add(x,h(tangent)))return null;}
 return {samples,length,turnDeg:Math.round(turn*180/Math.PI),taxiHeading:h(v)};
 }
}
export function xpAlignedPushbackMarker(candidate,elapsed){
 const c=candidate.aligned;if(!c){const dock=12,seconds=candidate.lengthM/1.5,at=Math.max(0,elapsed-dock),done=at>=seconds+12,phase=done?"Test complete":elapsed<dock?"Coupling tug":at>=seconds?"Disconnecting tug":"Pushback";return {...xpPushbackMarker(candidate,at),phase,done,groundTowActive:!done,towEngagement:phase==="Coupling tug"?Math.max(0,elapsed/dock):phase==="Disconnecting tug"?Math.max(0,1-(at-seconds)/12):1,towTugHeading:candidate.heading,groundSpeedKt:phase==="Pushback"?2.9:0};}
 const dock=12,release=12,seconds=c.length/1.5,at=Math.max(0,elapsed-dock),s=Math.min(c.length,at*1.5);
 let lo=0,hi=c.samples.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(c.samples[m].s<=s)lo=m;else hi=m;}
 const a=c.samples[lo],b=c.samples[hi],t=Math.max(0,Math.min(1,(s-a.s)/(b.s-a.s||1))),heading=(a.heading+((b.heading-a.heading+540)%360-180)*t+360)%360;
 const done=elapsed>=dock+seconds+release,phase=done?"Test complete":elapsed<dock?"Coupling tug":at>=seconds?"Disconnecting tug":"Pushback",engagement=phase==="Coupling tug"?Math.max(0,elapsed/dock):phase==="Disconnecting tug"?Math.max(0,1-(at-seconds)/release):1;
 return {...xpPushbackMarker(candidate,0),lng:a.coordinates[0]+(b.coordinates[0]-a.coordinates[0])*t,lat:a.coordinates[1]+(b.coordinates[1]-a.coordinates[1])*t,heading,phase,groundTowActive:!done,towEngagement:engagement,towTugHeading:heading,groundSpeedKt:phase==="Pushback"?2.9:0,done};
}

export function auditXpHeavyStandRays(source,pavement,runways,chartStands){
 // Independent geometric evidence only. A reverse ray is not a validated tow or arrival.
 const lat0=source.runways[0].ends[0].coordinates[1],lon0=source.runways[0].ends[0].coordinates[0],xScale=111320*Math.cos(lat0*Math.PI/180);
 const xy=c=>[(c[0]-lon0)*xScale,(c[1]-lat0)*111320],ll=p=>[p[0]/xScale+lon0,p[1]/111320+lat0];
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],norm=p=>Math.hypot(...p);
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const polys=pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))),rw=runways.map(f=>f.geometry.coordinates[0].map(xy));
 const paved=p=>polys.some(b=>inside(p,b[0])&&!b.slice(1).some(r=>inside(p,r)))&&!rw.some(r=>inside(p,r));
 const nodes=new Map(source.nodes.map(n=>[n.id,xy(n.coordinates)])),runwayNodes=new Set(source.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 return chartStands.map(record=>{
  const matches=source.stands.map((s,i)=>({s,i})).filter(({s})=>s.name===record.name&&s.coordinates[0]===record.lon&&s.coordinates[1]===record.lat&&Math.abs(s.headingTrue-record.heading)<1e-8&&s.maxCode===record.sourceCode);
  if(matches.length!==1)return {label:record.label,modelIds:record.modelIds,status:"source-conflict",candidates:[],operational:false};
  const {s,i}=matches[0],p=xy(s.coordinates),h=(s.headingTrue+180)*Math.PI/180,u=[Math.sin(h),Math.cos(h)],candidates=[];
  const requiredTaxiway=["26","33A","35A"].includes(record.label)?"B":null;
  for(const [edgeIndex,e] of source.edges.entries()){
   if(e.kind!=="taxiway"||!nodes.has(e.from)||!nodes.has(e.to))continue;
   const a=nodes.get(e.from),b=nodes.get(e.to),v=sub(b,a),w=sub(a,p),den=cross(u,v);
   if(Math.abs(den)<1e-8)continue;
   const t=cross(w,v)/den,k=cross(w,u)/den;if(t<10||t>250||k<0||k>1)continue;
   const q=[p[0]+u[0]*t,p[1]+u[1]*t],steps=Math.ceil(t/2);
   const centerlinePaved=Array.from({length:steps+1},(_,j)=>paved([p[0]+u[0]*t*j/steps,p[1]+u[1]*t*j/steps])).every(Boolean);
   const blockers=[];
   if(e.maxCode!=="F")blockers.push("source-code-not-F");
   if(requiredTaxiway&&e.name!==requiredTaxiway)blockers.push("chart-tow-way-mismatch");
   if(requiredTaxiway&&u[1]>=0)blockers.push("chart-south-direction-mismatch");
   if(!centerlinePaved)blockers.push("centerline-off-pavement");
   if(e.oneway||e.zones?.length||runwayNodes.has(e.from)||runwayNodes.has(e.to))blockers.push("restricted-edge");
   const turns=blockers.length?[]:[e.from,e.to].map(id=>({id,turn:roundedReverse(p,q,nodes.get(id),paved)})).filter(x=>x.turn).map(({id,turn})=>({towardSourceNode:id,lengthM:turn.length,turnDeg:turn.turnDeg,taxiHeading:turn.taxiHeading,samples:turn.samples.map(s=>({coordinates:ll(s.p),heading:s.heading,s:s.s}))}));
   candidates.push({edgeIndex,taxiway:e.name,sourceNodes:[e.from,e.to],sourceCode:e.maxCode,rayLengthM:Math.round(t),intersection:ll(q),centerlinePaved,blockers,turns,operational:false});
  }
  candidates.sort((a,b)=>a.rayLengthM-b.rayLengthM||a.edgeIndex-b.edgeIndex);
  return {label:record.label,standIndex:i,modelIds:record.modelIds,requiredTaxiway,status:candidates.some(c=>!c.blockers.length)?"ray-candidate":"unresolved",candidates,operational:false};
 });
}

export function auditXpCurvedHeavyPushbacks(source,pavement,runways,chartStands,straightLeadM=0){
 if(!Number.isFinite(straightLeadM)||straightLeadM<0||straightLeadM>30)throw Error("Invalid straight pushback lead");
 // Diagnostic candidates only: cubic reverse trajectories, not operational tow clearance.
 const [lon0,lat0]=source.runways[0].ends[0].coordinates,scale=111320*Math.cos(lat0*Math.PI/180);
 const xy=c=>[(c[0]-lon0)*scale,(c[1]-lat0)*111320],ll=p=>[p[0]/scale+lon0,p[1]/111320+lat0];
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b,t)=>[a[0]+b[0]*t,a[1]+b[1]*t],norm=p=>Math.hypot(...p),unit=p=>p.map(x=>x/norm(p)),cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const polys=pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p[0])),maxX:Math.max(...r[0].map(p=>p[0])),minY:Math.min(...r[0].map(p=>p[1])),maxY:Math.max(...r[0].map(p=>p[1]))})),rw=runways.map(f=>f.geometry.coordinates[0].map(xy));
 const paved=p=>polys.some(b=>p[0]>=b.minX&&p[0]<=b.maxX&&p[1]>=b.minY&&p[1]<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r)))&&!rw.some(r=>inside(p,r));
 const nodes=new Map(source.nodes.map(n=>[n.id,xy(n.coordinates)])),runwayNodes=new Set(source.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 return chartStands.filter(r=>["26","35A"].includes(r.label)).map(r=>{
  const matches=source.stands.map((s,i)=>({s,i})).filter(({s})=>s.name===r.name&&s.coordinates[0]===r.lon&&s.coordinates[1]===r.lat&&Math.abs(s.headingTrue-r.heading)<1e-8&&s.maxCode===r.sourceCode);
  if(matches.length!==1)return {label:r.label,status:"source-conflict",candidates:[],operational:false};
  const {s,i}=matches[0],start=xy(s.coordinates),h=(s.headingTrue+180)*Math.PI/180,u=[Math.sin(h),Math.cos(h)];
  const originalStart=start.slice();
  const curveStart=add(start,u,straightLeadM);
  const candidates=[];
  for(const [edgeIndex,e] of source.edges.entries()){
   if(e.kind!=="taxiway"||e.name!=="B"||!["E","F"].includes(e.maxCode)||e.oneway||e.zones?.length||runwayNodes.has(e.from)||runwayNodes.has(e.to))continue;
   const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b)continue;
   const v0=sub(b,a),edgeLength=norm(v0);if(edgeLength<15)continue;
   if(Math.min(norm(sub(a,start)),norm(sub(b,start)))>400)continue;
   for(const direction of [1,-1]){
    const v=unit(v0).map(x=>x*direction);if(v[1]>=0)continue;
    let best=null;
    for(const f of [.15,.3,.45,.6,.75,.9]){
     const end=add(a,v0,f),delta=sub(end,curveStart),d=norm(delta);if(delta[1]>=-10||d<30||d>250||Math.min(f,1-f)*edgeLength<5)continue;
     for(const c1 of [.2,.35,.5,.65,.8])for(const c2 of [.2,.35,.5,.65,.8]){
      const p1=add(curveStart,u,d*c1),p2=add(end,v,-d*c2),n=Math.ceil((norm(sub(p1,curveStart))+norm(sub(p2,p1))+norm(sub(end,p2)))/1.5);
      let samples=[],length=0,minRadius=Infinity,valid=true;
      if(straightLeadM>0){const count=Math.ceil(straightLeadM/1.5);for(let z=0;z<count;z++){const point=add(originalStart,u,straightLeadM*z/count);if(!paved(point)){valid=false;break;}if(samples.length)length+=norm(sub(point,samples.at(-1).point));samples.push({point,heading:s.headingTrue,s:length});}if(!valid)continue;}
      for(let j=0;j<=n;j++){
       const t=j/n,w=1-t,point=[0,1].map(k=>w*w*w*curveStart[k]+3*w*w*t*p1[k]+3*w*t*t*p2[k]+t*t*t*end[k]);
       const vel=[0,1].map(k=>3*w*w*(p1[k]-curveStart[k])+6*w*t*(p2[k]-p1[k])+3*t*t*(end[k]-p2[k])),acc=[0,1].map(k=>6*w*(p2[k]-2*p1[k]+curveStart[k])+6*t*(end[k]-2*p2[k]+p1[k]));
       const speed=norm(vel),radius=speed**3/Math.max(1e-9,Math.abs(cross(vel,acc)));
       if(speed<.1||radius<25||!paved(point)||vel[1]>1e-6){valid=false;break;}
       minRadius=Math.min(minRadius,radius);if(samples.length)length+=norm(sub(point,samples.at(-1).point));
       samples.push({point,heading:(Math.atan2(-vel[0],-vel[1])*180/Math.PI+360)%360,s:length});
      }
      if(!valid||length>320)continue;
      if(!best||minRadius>best.minimumRadiusM)best={edgeIndex,taxiway:e.name,sourceNodes:[e.from,e.to],towardSourceNode:direction===1?e.to:e.from,sourceCode:e.maxCode,joinFraction:f,minimumRadiusM:minRadius,lengthM:length,straightLeadM,controls:[curveStart,p1,p2,end].map(ll),samples:samples.map(({point,...q})=>({...q,coordinates:ll(point)})),blockers:[...(e.maxCode!=="F"?["source-code-not-F"]:[]),"aircraft-envelope-unverified","tow-and-release-unverified","chart-crosswalk-pending"],operational:false};
     }
    }
    if(best)candidates.push(best);
   }
  }
  candidates.sort((a,b)=>Number(b.sourceCode==="F")-Number(a.sourceCode==="F")||b.minimumRadiusM-a.minimumRadiusM||a.edgeIndex-b.edgeIndex);
  return {label:r.label,standIndex:i,modelIds:r.modelIds,status:candidates.length?"curve-candidate":"unresolved",candidates,operational:false};
 });
}
