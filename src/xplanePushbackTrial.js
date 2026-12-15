// Stand-to-taxiway geometric hypotheses for the A320 sandbox only.
// A positive result is not a clearance, a source edge, or a verified pushback procedure.
export function inferXpPushbacks(a,pavement,runways){
 const xy=c=>[(c[0]+99.072)*105000,(c[1]-19.436)*111320],ll=p=>[p[0]/105000-99.072,p[1]/111320+19.436];
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],norm=p=>Math.hypot(...p);
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const polys=pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p[0])),maxX:Math.max(...r[0].map(p=>p[0])),minY:Math.min(...r[0].map(p=>p[1])),maxY:Math.max(...r[0].map(p=>p[1]))}));
 const rw=runways.map(f=>f.geometry.coordinates[0].map(xy));
 const paved=p=>polys.some(b=>p[0]>=b.minX&&p[0]<=b.maxX&&p[1]>=b.minY&&p[1]<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r)))&&!rw.some(r=>inside(p,r));
 const nodes=new Map(a.nodes.map(n=>[n.id,xy(n.coordinates)])),runwayNodes=new Set(a.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 const edges=a.edges.filter(e=>e.kind==="taxiway"&&e.maxCode>="C"&&!e.oneway&&!e.zones?.length&&!runwayNodes.has(e.from)&&!runwayNodes.has(e.to)&&nodes.has(e.from)&&nodes.has(e.to));
 const stands=a.stands.map(s=>xy(s.coordinates));const candidates=[];
 for(const [index,s] of a.stands.entries()){
  if(s.kind!=="gate"||s.maxCode<"C"||!s.maxCode||!s.aircraftTypes?.includes("jets"))continue;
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
   best={standIndex:index,name:s.name,code:"C",sourceCode:s.maxCode,path:[s.coordinates,ll(q)],lengthM:t,taxiway:e.name,connection:"inferred-reverse-ray",operational:false,heading:s.headingTrue};
  }
  if(best)candidates.push({...best,lengthM:Math.round(best.lengthM)});
 }
 return candidates;
}
export function xpPushbackMarker(candidate,elapsed){
 const t=Math.max(0,Math.min(1,elapsed*1.5/candidate.lengthM)),a=candidate.path[0],b=candidate.path[1];
 return {id:-1780201,ghost:true,modelId:"a320-200",icao:"A320",registration:"XP-TEST",number:"XP pushback trial",route:candidate.name+" · inferred geometry",lng:a[0]+(b[0]-a[0])*t,lat:a[1]+(b[1]-a[1])*t,heading:candidate.heading,phase:t===1?"Test complete":"Ghost pushback (geometry)",airborne:false,parked:false,aglFt:0,groundSpeedKt:t===1?0:2.9,done:t===1};
}
