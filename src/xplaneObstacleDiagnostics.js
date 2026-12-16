// Optional supplied obstacle polygons only, no inferred building footprints or surveyed clearance.
export function buildXpObstacleProbe(obstacles,xy){
 if(!Array.isArray(obstacles))throw Error("Obstacle list required");
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const on=(a,b,p)=>Math.abs(cross(a,b,p))<1e-7&&p.x>=Math.min(a.x,b.x)-1e-7&&p.x<=Math.max(a.x,b.x)+1e-7&&p.y>=Math.min(a.y,b.y)-1e-7&&p.y<=Math.max(a.y,b.y)+1e-7;
 const intersects=(a,b,c,d)=>{
  if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))return true;
  return (cross(a,b,c)>0)!==(cross(a,b,d)>0)&&(cross(c,d,a)>0)!==(cross(c,d,b)>0);
 };
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[j],b=r[i];if(on(a,b,p))return true;if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;};
 const bounds=r=>({minX:Math.min(...r.map(p=>p.x)),maxX:Math.max(...r.map(p=>p.x)),minY:Math.min(...r.map(p=>p.y)),maxY:Math.max(...r.map(p=>p.y))});
 const overlaps=(a,b)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY;
 const seen=new Set(),records=obstacles.map(o=>{
  if(typeof o?.id!=="string"||!o.id||seen.has(o.id)||!Array.isArray(o.ring)||o.ring.length<3||o.ring.length>10000||!o.ring.every(c=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)))throw Error("Invalid obstacle polygon");
  seen.add(o.id);const r=o.ring.map(xy);if(r.length>3&&r[0].x===r.at(-1).x&&r[0].y===r.at(-1).y)r.pop();
  if(r.length<3||!r.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("Invalid obstacle projection");
  const area=r.reduce((n,p,i)=>n+p.x*r[(i+1)%r.length].y-p.y*r[(i+1)%r.length].x,0);
  if(Math.abs(area)<1e-6)throw Error("Degenerate obstacle polygon");
  return {id:o.id,r,b:bounds(r)};
 });
 return {status:records.length?"provided-polygons-only":"no-obstacle-data",count:records.length,coverageVerified:false,hits(shape){
  const b=bounds(shape),out=[];
  for(const o of records){
   if(!overlaps(b,o.b))continue;
   if(shape.some(p=>inside(p,o.r))||o.r.some(p=>inside(p,shape))||shape.some((p,i)=>o.r.some((q,j)=>intersects(p,shape[(i+1)%shape.length],q,o.r[(j+1)%o.r.length]))))out.push(o.id);
  }return out;
 }};
}
