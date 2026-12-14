// GO-12: simulation-only oriented rectangular protection envelopes.
// Local metres; heading clockwise from north. Not a surveyed silhouette.
const dot=(a,b)=>a.x*b.x+a.y*b.y;
// Airport-local metric projection used by both ground authorities and diagnostics.
export const projectAirportMetres=(p,o)=>({x:(p.lng-o.lng)*111195*Math.cos(o.lat*Math.PI/180),y:(p.lat-o.lat)*111195});
export const footprintRadius=r=>Math.hypot(r.halfLength,r.halfWidth);
export function aircraftFootprint(p,bufferM=5){
 if(![p?.x,p?.y,p?.heading,p?.lengthM,p?.wingspanM,bufferM].every(Number.isFinite)||p.lengthM<=0||p.wingspanM<=0||bufferM<0)throw Error("Invalid aircraft footprint");
 const h=p.heading*Math.PI/180,u={x:Math.sin(h),y:Math.cos(h)},v={x:Math.cos(h),y:-Math.sin(h)};
 return {x:p.x,y:p.y,u,v,halfLength:p.lengthM/2+bufferM,halfWidth:p.wingspanM/2+bufferM};
}
export function footprintCorners(r){
 return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>({x:r.x+i*r.halfLength*r.u.x+j*r.halfWidth*r.v.x,y:r.y+i*r.halfLength*r.u.y+j*r.halfWidth*r.v.y}));
}
export function footprintsOverlap(a,b){
 const d={x:b.x-a.x,y:b.y-a.y};
 for(const axis of [a.u,a.v,b.u,b.v]){
  const ra=a.halfLength*Math.abs(dot(a.u,axis))+a.halfWidth*Math.abs(dot(a.v,axis));
  const rb=b.halfLength*Math.abs(dot(b.u,axis))+b.halfWidth*Math.abs(dot(b.v,axis));
  if(Math.abs(dot(d,axis))>ra+rb+1e-8)return false;
 }
 return true;
}
// Preserve the existing conservative broad phase and exact separating axes.
// Optional radii are only for callers with immutable current geometry.
export function protectedFootprintsOverlap(a,b,ar=footprintRadius(a),br=footprintRadius(b)){
 const dx=a.x-b.x,dy=a.y-b.y,r=ar+br;
 return dx*dx+dy*dy<=r*r&&footprintsOverlap(a,b);
}
export function protectedFootprintSetsOverlap(a,b){return a.some(x=>b.some(y=>protectedFootprintsOverlap(x,y)));}
export function straightSweep(r,travelM){
 if(!Number.isFinite(travelM)||travelM<0)throw Error("Invalid travel");
 return {...r,x:r.x+r.u.x*travelM/2,y:r.y+r.u.y*travelM/2,halfLength:r.halfLength+travelM/2};
}
export function clearForwardDistance(r,obstacles,maxM){
 if(!Number.isFinite(maxM)||maxM<0)throw Error("Invalid lookahead");
 const clear=d=>!obstacles.some(o=>footprintsOverlap(straightSweep(r,d),o));
 if(!clear(0))return 0;
 if(clear(maxM))return maxM;
 let lo=0,hi=maxM;
 for(let i=0;i<45;i++){const m=(lo+hi)/2;if(clear(m))lo=m;else hi=m;}
 return lo;
}
// Conservative straight-lane controller. Maintain braking envelope every step.
export function footprintSpeed(speed,free,available,accel,brake,dt){
 if(![speed,free,available,accel,brake,dt].every(Number.isFinite)||Math.min(speed,free,available)<0||Math.min(accel,brake,dt)<=0)throw Error("Invalid controller");
 const lo=Math.max(0,speed-brake*dt),hi=speed+accel*dt,remaining=Math.max(0,available-.1);
 const b=brake*dt,disc=b*b+4*brake*(2*remaining-speed*dt);
 const cap=disc<0?0:Math.max(0,(-b+Math.sqrt(disc))/2);
 const next=Math.max(lo,Math.min(hi,Math.max(lo,free),cap));
 // When a step ends at zero, constant deceleration can stop before the step ends;
 // the trapezoid remains a conservative distance bound. Never snap position.
 if((speed+next)*dt/2+next*next/(2*brake)>available-.05+1e-8)throw Error("Insufficient braking envelope");
 return next;
}
export const FOOTPRINT_DT=.2,FOOTPRINT_DURATION=100;
export function buildFootprintDemo(follower,leader,kinetics){
 const dt=FOOTPRINT_DT,frames=[];let x=-110,v=6;
 // Scripted leader beyond junction centre x=0, accelerates away after 45s.
 const leadX=t=>{const s=Math.max(0,t-45);return 95+(s<10?.25*s*s:25+5*(s-10));};
 const fp=(m,x)=>aircraftFootprint({...m,x,y:0,heading:90});
 for(let i=0;i<=Math.round(FOOTPRINT_DURATION/dt);i++){
  const t=i*dt,a=fp(follower,x),b=fp(leader,leadX(t)),clear=clearForwardDistance(a,[b],180);
  frames.push({t,x,v,leadX:leadX(t),clear,overlap:footprintsOverlap(a,b)});
  if(i===Math.round(FOOTPRINT_DURATION/dt))break;
  const available=clearForwardDistance(a,[straightSweep(b,leadX(t+dt)-leadX(t))],180);
  // Reserve an additional small discrete integration margin before braking.
  const next=footprintSpeed(v,6,available,kinetics.acceleration,kinetics.deceleration,dt);
  x+=(v+next)*dt/2;v=next;
 }
 return frames;
}
