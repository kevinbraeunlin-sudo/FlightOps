// Stand-to-graph candidates and a separate graph-only taxi geometry trial.
// No operational controller, save or reservation imports this module.
const xy=c=>[(c[0]+99.072)*105000,(c[1]-19.436)*111320],ll=p=>[p[0]/105000-99.072,p[1]/111320+19.436];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function project(p,a,b){const d=dist(a,b)**2;return mix(a,b,d?Math.max(0,Math.min(1,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/d)):0);}
function inside(p,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
const heading=(a,b)=>(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360,angle=(a,b)=>Math.abs((a-b+540)%360-180);
// Wide centerlines (10/60) from apt.dat 1100, retained in source files; 101/105 are centerline lights.
const codes=new Set(["1","7","10","51","57","60","101","105"]);
export function buildXpGroundTrial(a,pavement,runways){
 const polys=pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p[0])),maxX:Math.max(...r[0].map(p=>p[0])),minY:Math.min(...r[0].map(p=>p[1])),maxY:Math.max(...r[0].map(p=>p[1]))}));
 const rw=runways.map(f=>f.geometry.coordinates[0].map(xy));
 const paved=p=>polys.some(b=>p[0]>=b.minX&&p[0]<=b.maxX&&p[1]>=b.minY&&p[1]<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r)))&&!rw.some(r=>inside(p,r));
 const safe=(p,q)=>{const n=Math.max(1,Math.ceil(dist(p,q)/3));for(let i=0;i<=n;i++)if(!paved(mix(p,q,i/n)))return false;return true;};
 const coords=[],adj=[],buckets=new Map();
 function add(p){const gx=Math.floor(p[0]),gy=Math.floor(p[1]);for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const id of buckets.get((gx+dx)+":"+(gy+dy))||[])if(dist(coords[id],p)<=0.75&&safe(coords[id],p))return id;const id=coords.length,key=gx+":"+gy;coords.push(p);adj.push([]);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(id);return id;}
 function connect(p,q){if(dist(p,q)<0.05||!safe(p,q))return;const u=add(p),v=add(q);if(u===v||!safe(coords[u],coords[v]))return;const d=dist(coords[u],coords[v]);adj[u].push([v,d]);adj[v].push([u,d]);}
 for(const f of a.pavement||[]){if(f.kind!=="marking")continue;let prev=null;for(const v of f.vertices){if(prev&&prev.attributes.some(c=>codes.has(c)))connect(xy(prev.coordinates),xy(v.coordinates));prev=[113,114,115,116].includes(v.code)?null:v;}}
 const graph=new Map(a.nodes.map(n=>[n.id,xy(n.coordinates)])),runwayNodes=new Set(a.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from,e.to]));
 const edges=a.edges.filter(e=>e.kind==="taxiway"&&!e.oneway&&!e.zones?.length&&!runwayNodes.has(e.from)&&!runwayNodes.has(e.to)&&e.maxCode&&graph.has(e.from)&&graph.has(e.to)&&safe(graph.get(e.from),graph.get(e.to)));
 const joins=coords.map(p=>edges.map(e=>({e,q:project(p,graph.get(e.from),graph.get(e.to))})).filter(j=>dist(p,j.q)<=1.5&&safe(p,j.q)));
 const reports=a.stands.map((s,index)=>{
  if(!s.maxCode||!paved(xy(s.coordinates)))return null;const p=xy(s.coordinates),best=new Map(),parent=new Map(),queue=[];
  for(let i=0;i<coords.length;i++)if(dist(p,coords[i])<=2&&safe(p,coords[i])){best.set(i,dist(p,coords[i]));queue.push(i);}
  while(queue.length){queue.sort((u,v)=>best.get(v)-best.get(u));const u=queue.pop(),d=best.get(u);if(d>220)continue;
   for(const j of joins[u]){if(j.e.maxCode<s.maxCode)continue;const end=[graph.get(j.e.from),graph.get(j.e.to)].sort((x,y)=>dist(j.q,y)-dist(j.q,x))[0];if(dist(j.q,end)<20)continue;
    const ids=[u];while(parent.has(ids[0]))ids.unshift(parent.get(ids[0]));const path=[p,...ids.map(i=>coords[i]),j.q,end].filter((x,i,arr)=>!i||dist(x,arr[i-1])>0.05);
    const first=path.find(x=>dist(p,x)>=1);if(!first||angle(heading(p,first),(s.headingTrue+180)%360)>65||!path.slice(1).every((x,i)=>safe(path[i],x)))continue;
    const length=path.slice(1).reduce((sum,x,i)=>sum+dist(path[i],x),0);if(length<25||length>450)continue;
    return {standIndex:index,name:s.name,code:s.maxCode,path:path.map(ll),lengthM:Math.round(length),taxiway:j.e.name,sourceEdgeNodes:[j.e.from,j.e.to],networkEndNode:dist(end,graph.get(j.e.from))<.01?j.e.from:j.e.to,connection:"candidate",operational:false};
   }
   for(const [v,w] of adj[u]){const n=d+w;if(n<(best.get(v)??Infinity)){best.set(v,n);parent.set(v,u);if(!queue.includes(v))queue.push(v);}}
  }return null;
 });
 const links=new Map();for(const e of edges.filter(e=>e.maxCode>="C"))for(const [u,v] of [[e.from,e.to],[e.to,e.from]]){if(!links.has(u))links.set(u,[]);links.get(u).push({v,e});}
 let trial=null;
 for(const start of links.keys()){
  const ids=[start],names=[];let total=0;
  while(ids.length<25&&total<500){const u=ids.at(-1),prev=ids.at(-2),options=(links.get(u)||[]).filter(x=>!ids.includes(x.v)&&(prev==null||angle(heading(graph.get(prev),graph.get(u)),heading(graph.get(u),graph.get(x.v)))<=60)).sort((x,y)=>dist(graph.get(u),graph.get(y.v))-dist(graph.get(u),graph.get(x.v)));if(!options.length)break;const {v,e}=options[0];total+=dist(graph.get(u),graph.get(v));ids.push(v);names.push(e.name);}
  if(total>=120&&(!trial||total>trial.lengthM))trial={name:"Taxiway-only trial",code:"C",path:ids.map(i=>ll(graph.get(i))),lengthM:Math.round(total),taxiway:[...new Set(names)].join(" / "),connection:"graph-only",operational:false};
 }
 return {candidates:reports.filter(Boolean),unresolved:reports.filter(x=>!x).length,markingNodes:coords.length,eligibleEdges:edges.length,trial};
}
export function xpTrialMarker(candidate,elapsed){
 const p=candidate.path.map(xy),lengths=p.slice(1).map((q,i)=>dist(p[i],q)),total=lengths.reduce((x,y)=>x+y,0);
 const d=Math.min(total,Math.max(0,elapsed*3));let left=d,i=0;while(i<lengths.length-1&&left>lengths[i])left-=lengths[i++];
 const q=ll(mix(p[i],p[i+1],lengths[i]?left/lengths[i]:0));
 return {id:-1780201,ghost:true,modelId:"a320-200",icao:"A320",registration:"XP-TEST",number:"XP taxi test",route:candidate.name+" · geometry trial",lng:q[0],lat:q[1],heading:heading(p[i],p[i+1]),phase:d>=total?"Test complete":"Ghost taxi",airborne:false,parked:false,aglFt:0,groundSpeedKt:d>=total?0:5.8,done:d>=total};
}
