// XP preview only. Join aligned reverse movement to a forward source-network path.
import {xpAlignedPushbackMarker} from "./xplanePushbackTrial.js";
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],heading=(a,b)=>(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360,angle=(a,b)=>Math.abs((a-b+540)%360-180);
function inside(p,r){let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
function project(p,a,b){const x=b[0]-a[0],y=b[1]-a[1],l=x*x+y*y;return mix(a,b,l?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/l)):0);}
export function attachXpTaxiOut(candidates,a,pavement,runways,options={}){
 const reference=options.reference??{lat:19.436,lng:-99.072},scale=options.reference?111320*Math.cos(reference.lat*Math.PI/180):105000;
 const xy=c=>[(c[0]-reference.lng)*scale,(c[1]-reference.lat)*111320],ll=p=>[p[0]/scale+reference.lng,p[1]/111320+reference.lat];
 const minimumCode=options.minimumCode||"C";if(!/^[A-F]$/.test(minimumCode))throw Error("Invalid diagnostic aircraft code");
 const polys=pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p[0])),maxX:Math.max(...r[0].map(p=>p[0])),minY:Math.min(...r[0].map(p=>p[1])),maxY:Math.max(...r[0].map(p=>p[1]))}));
 const rw=runways.map(f=>f.geometry.coordinates[0].map(xy));
 const paved=p=>polys.some(b=>p[0]>=b.minX&&p[0]<=b.maxX&&p[1]>=b.minY&&p[1]<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r)))&&!rw.some(r=>inside(p,r));
 const safe=(p,q)=>{const n=Math.max(1,Math.ceil(d(p,q)/2));for(let i=0;i<=n;i++)if(!paved(mix(p,q,i/n)))return false;return true;};
 const nodes=new Map(a.nodes.map(n=>[n.id,xy(n.coordinates)])),runwayNodes=new Set(a.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 const links=new Map(),edges=a.edges.filter(e=>e.kind==="taxiway"&&e.maxCode>=minimumCode&&!e.zones?.length&&!runwayNodes.has(e.from)&&!runwayNodes.has(e.to)&&nodes.has(e.from)&&nodes.has(e.to)&&safe(nodes.get(e.from),nodes.get(e.to)));
 for(const e of edges){for(const [u,v] of e.oneway?[[e.from,e.to]]:[[e.from,e.to],[e.to,e.from]]){if(!links.has(u))links.set(u,[]);links.get(u).push({v,e});}}
 function route(c){
  if(!c.aligned)return null;
  const last=c.aligned.samples.at(-1),start=xy(last.coordinates),h=last.heading,choices=[];
  for(const e of edges){const p=nodes.get(e.from),q=nodes.get(e.to);if(d(project(start,p,q),start)>.15)continue;
   for(const [u,v] of e.oneway?[[e.from,e.to]]:[[e.from,e.to],[e.to,e.from]]){const end=nodes.get(v);if(d(start,end)<5||angle(h,heading(start,end))>1)continue;choices.push({v,u,e});}
  }
  let best=null;
  for(const seed of choices){
   const points=[start,nodes.get(seed.v)],ids=[seed.v],names=[seed.e.name],sourceEdges=[{from:seed.u,to:seed.v,code:seed.e.maxCode,name:seed.e.name}],used=new Set([seed.u,seed.v]);let total=d(points[0],points[1]);
   while(total<450&&ids.length<16){
    const u=ids.at(-1),p=points.at(-2),q=points.at(-1),opts=(links.get(u)||[]).filter(x=>!used.has(x.v)&&angle(heading(p,q),heading(q,nodes.get(x.v)))<=55).sort((x,y)=>d(q,nodes.get(y.v))-d(q,nodes.get(x.v)));if(!opts.length)break;
    const {v,e}=opts[0];total+=d(q,nodes.get(v));points.push(nodes.get(v));ids.push(v);used.add(v);names.push(e.name);sourceEdges.push({from:u,to:v,code:e.maxCode,name:e.name});
   }
   if(total<35)continue;
   // Round bends with tangent-matched quadratic samples. Reject any off-pavement sample.
   const samples=[{coordinates:ll(start),heading:h,s:0}];let prev=start,length=0;
   function add(p,h){if(d(prev,p)<1e-5)return true;if(!safe(prev,p))return false;length+=d(prev,p);samples.push({coordinates:ll(p),heading:h,s:length});prev=p;return true;}
   let ok=true;
   for(let i=1;i<points.length-1;i++){
    const p=points[i-1],q=points[i],z=points[i+1],trim=Math.min(18,d(p,q)*.3,d(q,z)*.3);
    const begin=mix(q,p,trim/d(p,q)),end=mix(q,z,trim/d(q,z));
    if(!add(begin,heading(p,q))){ok=false;break;}
    for(let j=1;j<=16;j++){const t=j/16,g=1-t,m=[g*g*begin[0]+2*g*t*q[0]+t*t*end[0],g*g*begin[1]+2*g*t*q[1]+t*t*end[1]],v=[g*(q[0]-begin[0])+t*(end[0]-q[0]),g*(q[1]-begin[1])+t*(end[1]-q[1])];if(!add(m,heading([0,0],v))){ok=false;break;}}
    if(!ok)break;
   }
   if(!ok||!add(points.at(-1),heading(points.at(-2),points.at(-1))))continue;
   // Test ends on a source taxiway, never at an asserted runway hold point.
   if(!best||length>best.length)best={samples,length,networkEndNode:ids.at(-1),edgeNames:[...new Set(names)],sourceEdges,operational:false};
  }
  return best;
 }
 return candidates.map(c=>({...c,taxiOut:route(c)}));
}
export function xpDepartureMarker(c,elapsed){
 const base=xpAlignedPushbackMarker(c,elapsed);if(!c.taxiOut||!base.done)return base;
 const taxi=c.taxiOut,t=Math.max(0,elapsed-24-c.aligned.length/1.5);
 // Independent geometry trial: accelerate and brake over three simulated seconds.
 const v=Math.min(3,Math.sqrt(taxi.length)),ramp=v,cruise=Math.max(0,(taxi.length-v*v)/v),end=2*ramp+cruise,done=t>=end;
 const s=done?taxi.length:t<ramp?t*t/2:t<ramp+cruise?v*v/2+(t-ramp)*v:taxi.length-(end-t)**2/2;
 const speed=done?0:Math.min(t,v,end-t);
 let lo=0,hi=taxi.samples.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(taxi.samples[m].s<=s)lo=m;else hi=m;}
 const a=taxi.samples[lo],b=taxi.samples[hi],f=Math.max(0,Math.min(1,(s-a.s)/(b.s-a.s||1))),p=mix(a.coordinates,b.coordinates,f);
 return {...base,lng:p[0],lat:p[1],heading:(a.heading+((b.heading-a.heading+540)%360-180)*f+360)%360,phase:done?"Test complete":"Taxi-out",groundTowActive:false,towEngagement:0,groundSpeedKt:speed/0.514444,done};
}
