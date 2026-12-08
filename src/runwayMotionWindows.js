// Simulation-only runway occupancy of actual time/distance subsegments.
// Retains the caller's conservative protection margin. Never reserves a
// complete parent primitive merely because one of its subsegments touches.
const M=111195;
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
const clamp=x=>Math.max(0,Math.min(1,x));

function runwayProjection(a,b){
  if(!valid(a)||!valid(b))return null;
  const scale=M*Math.cos(a.lat*Math.PI/180),dx=(b.lng-a.lng)*scale,dy=(b.lat-a.lat)*M,len=Math.hypot(dx,dy);
  if(len<1)return null;
  return {len,point(p){
    if(!valid(p))return null;
    const x=(p.lng-a.lng)*scale,y=(p.lat-a.lat)*M;
    return {x:(x*dx+y*dy)/len,y:(-x*dy+y*dx)/len};
  }};
}
function clipLine(a,b,len,margin){
  let lo=0,hi=1;
  for(const [x,y,min,max] of [[a.x,b.x,-margin,len+margin],[a.y,b.y,-margin,margin]]){
    const d=y-x;
    if(Math.abs(d)<1e-10){if(x<min||x>max)return null;continue;}
    const t0=(min-x)/d,t1=(max-x)/d;
    lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));
    if(lo>hi)return null;
  }
  return [lo,hi];
}
function fractionAt(s,u){
  const mean=(s.v0+s.v1)/2;
  return mean>0?clamp((s.v0*u+(s.v1-s.v0)*u*u/2)/mean):u;
}
function timeAtFraction(s,f){
  if(f<=0)return 0;if(f>=1)return 1;
  let lo=0,hi=1;
  for(let i=0;i<42;i++){const m=(lo+hi)/2;if(fractionAt(s,m)<f)lo=m;else hi=m;}
  return (lo+hi)/2;
}
// Returns seconds relative to the plan, or null for unknown geometry.
// positionAtDistance is the existing groundPrimitivePosition implementation.
export function runwaySegmentIntervals(s,a,b,margin,positionAtDistance){
  const projection=runwayProjection(a,b);
  if(!projection||!Number.isFinite(margin)||margin<0||
     ![s?.start,s?.end,s?.v0,s?.v1].every(Number.isFinite)||s.end<=s.start||
     s.v0<0||s.v1<0)return null;
  const duration=s.end-s.start,interval=(lo,hi)=>({start:s.start+lo*duration,end:s.start+hi*duration});
  if(s.p&&(!Number.isFinite(s.from)||!Number.isFinite(s.to)||s.from<0||s.to<s.from||s.to>s.p.length+1e-5))return null;
  const position=f=>s.p?positionAtDistance(s.p,s.from+(s.to-s.from)*f):null;
  const first=projection.point(s.p?position(0):s.a),last=projection.point(s.p?position(1):s.b);
  if(!first||!last)return null;
  // A hold/pivot occupies only its actual fixed centre, with the same
  // conservative aircraft radius as movement; never the preceding edge.
  if(!s.p?.control||Math.abs(s.to-s.from)<1e-8){
    const hit=clipLine(first,last,projection.len,margin);
    if(!hit)return [];
    return [interval(timeAtFraction(s,hit[0]),timeAtFraction(s,hit[1]))];
  }
  // Curves: first screen by the full Bezier hull, then conservatively cover
  // only this subsegment in <=1 second pieces using the centre travel bound.
  const hull=[s.p.a,s.p.control,s.p.b].map(projection.point);
  if(hull.some(x=>!x))return null;
  if(Math.max(...hull.map(x=>x.x))< -margin||Math.min(...hull.map(x=>x.x))>projection.len+margin||
     Math.max(...hull.map(x=>x.y))< -margin||Math.min(...hull.map(x=>x.y))>margin)return [];
  const count=Math.ceil(duration),rows=[];
  for(let i=0;i<count;i++){
    const lo=i/count,hi=(i+1)/count,mid=(lo+hi)/2;
    const centre=projection.point(position(fractionAt(s,mid)));
    if(!centre)return null;
    // Speed and arc-length bound, plus 2 m local projection/sampling allowance.
    const extra=Math.max(s.v0,s.v1)*duration*(hi-lo)/2*1.02+2;
    if(centre.x>=-margin-extra&&centre.x<=projection.len+margin+extra&&Math.abs(centre.y)<=margin+extra){
      const row=interval(lo,hi),prev=rows.at(-1);
      if(prev&&row.start<=prev.end+1e-8)prev.end=row.end;else rows.push(row);
    }
  }
  return rows;
}
