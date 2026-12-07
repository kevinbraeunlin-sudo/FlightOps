// Isolated simulation recovery planning; no dispatcher mutation or tug teleport.
// A refuge and eligible edges must be explicitly verified by the caller.
const key=(a,b)=>Number(a)<Number(b)?a+":"+b:b+":"+a;
const twoWay=e=>["","no","0","false"].includes(String(e.oneway||"").toLowerCase());
export function planDeadlockRecovery(data,tails,refuges,verifiedEdges,blockedEdges=[]){
 if(!data?.graph?.nodes||!Array.isArray(data.graph.edges)||!Array.isArray(tails)||tails.length!==2||tails.some(t=>t.stopped!==true||!Number.isFinite(t.lengthM)||!Number.isFinite(t.wingspanM)||!data.graph.nodes[t.node]))return null;
 const nodes=data.graph.nodes,allowed=new Set(verifiedEdges||[]),blocked=new Set(blockedEdges||[]);
 const runwayNodes=new Set((data.features||[]).filter(f=>f.kind==="runway").flatMap(f=>(f.nodeIds||[]).map(String)));
 const adj=new Map();
 for(const e of data.graph.edges){
  const a=String(e.from),b=String(e.to),id=key(a,b);
  if(!["taxiway","taxilane"].includes(e.kind)||!twoWay(e)||!allowed.has(id)||blocked.has(id)||runwayNodes.has(a)||runwayNodes.has(b)||!nodes[a]||!nodes[b]||!Number.isFinite(e.lengthM)||e.lengthM<=0)continue;
  for(const [u,v] of [[a,b],[b,a]]){if(!adj.has(u))adj.set(u,[]);adj.get(u).push({to:v,id,m:e.lengthM});}
 }
 const options=[];
 for(const tail of tails){
  const origin=String(tail.node),other=String(tails.find(t=>t.id!==tail.id)?.node);
  // Only a verified reverse-first edge can initiate recovery. Subsequent
  // edges must also be explicitly cleared for this aircraft's swept geometry.
  const clearance=new Set(tail.clearEdges||[]),first=String(tail.reverseNode);
  if(origin===other||!clearance.has(key(origin,first)))continue;
  const queue=[{node:origin,path:[origin],edges:[],m:0}],best=new Map([[origin,0]]);
  while(queue.length){
   queue.sort((a,b)=>a.m-b.m||a.node.localeCompare(b.node));const s=queue.shift();
   if(s.m!==best.get(s.node))continue;
   const refuge=(refuges||[]).find(r=>String(r.node)===s.node&&r.clear===true&&r.offCorridor===true&&r.lengthM>=tail.lengthM&&r.widthM>=tail.wingspanM);
   if(refuge&&s.edges.length){options.push({aircraftId:tail.id,holdAircraftId:tails.find(t=>t.id!==tail.id).id,refugeId:refuge.id,path:s.path,edges:s.edges,distanceM:s.m});break;}
   for(const e of adj.get(s.node)||[]){
    if(e.to===other||s.path.includes(e.to)||!clearance.has(e.id)||!s.edges.length&&e.to!==first)continue;
    const m=s.m+e.m;if(m>(best.get(e.to)??Infinity)||m>1500)continue;
    if(m===best.get(e.to))continue;
    best.set(e.to,m);queue.push({node:e.to,path:[...s.path,e.to],edges:[...s.edges,e.id],m});
   }
  }
 }
 return options.sort((a,b)=>a.distanceM-b.distanceM||String(a.aircraftId).localeCompare(String(b.aircraftId)))[0]||null;
}
export function recoveryLabChecks(){
 const data={features:[],graph:{nodes:{1:{},2:{},3:{},4:{},5:{},6:{}},edges:[[1,2,100],[2,3,200],[3,4,100],[1,5,50],[4,6,80]].map(([from,to,lengthM])=>({from,to,lengthM,kind:"taxiway"}))}};
 const tails=[{id:1,node:2,reverseNode:1,stopped:true,lengthM:38,wingspanM:36,clearEdges:["1:2","1:5"]},{id:2,node:3,reverseNode:4,stopped:true,lengthM:67,wingspanM:65,clearEdges:["3:4","4:6"]}];
 const refuges=[{id:"West refuge",node:5,clear:true,offCorridor:true,lengthM:90,widthM:80},{id:"East refuge",node:6,clear:true,offCorridor:true,lengthM:90,widthM:80}];
 const verified=["1:2","1:5","3:4","4:6"];
 const cases=[{label:"Shortest verified retreat",blocked:[],expected:1},{label:"West retreat blocked",blocked:["1:5"],expected:2},{label:"Both retreats blocked",blocked:["1:5","4:6"],expected:null}];
 return cases.map(c=>{const plan=planDeadlockRecovery(data,tails,refuges,verified,c.blocked);return {...c,plan,passed:(plan?.aircraftId??null)===c.expected};});
}
