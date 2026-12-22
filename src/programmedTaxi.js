// Persist the exact directed mapped edges, not entire selected taxiway features.
export function validateProgrammedSegment(raw,allowXp=false){
 if(raw==null)return undefined;
 if(!Array.isArray(raw)||!raw.length||raw.length>500)throw Error("Invalid programmed taxi segment");
 const out=raw.map(e=>{if(!e||!Number.isSafeInteger(e.from)||e.from<=0||!Number.isSafeInteger(e.to)||e.to<=0||e.from===e.to||typeof e.wayId!=="string"||(!/^way\/[1-9][0-9]{0,15}$/.test(e.wayId)&&!(allowXp===true&&/^xp-edge\/(?:0|[1-9][0-9]{0,8})$/.test(e.wayId))))throw Error("Invalid programmed taxi edge");return {from:e.from,to:e.to,wayId:e.wayId};});
 if(out.some((e,i)=>i>0&&out[i-1].to!==e.from)||new Set([out[0].from,...out.map(e=>e.to)]).size!==out.length+1)throw Error("Programmed segment must be continuous and loop-free");
 return out;
}
export function programmedSegmentNodes(segment){return segment?.length?[segment[0].from,...segment.map(e=>e.to)]:[];}

export const MAX_TAXI_VARIANTS=60;
export function programmedVariants(rule){return rule?.programmedSegments??(rule?.programmedSegment?.length?[rule.programmedSegment]:[]);}
export function programmedSegmentKey(segment){return segment.map(e=>e.from+":"+e.to+":"+e.wayId).join("|");}
export function validateProgrammedVariants(raw){
 if(raw==null)return undefined;
 if(!Array.isArray(raw)||!raw.length||raw.length>MAX_TAXI_VARIANTS)throw Error("Invalid programmed taxi variants");
 const variants=raw.map(s=>{const v=validateProgrammedSegment(s);if(!v)throw Error("Invalid taxi variant");return v;});
 if(new Set(variants.map(programmedSegmentKey)).size!==variants.length)throw Error("Duplicate taxi variant");
 return variants;
}

// Authoring only: exact directed mapped node chains, independent of aircraft dispatch.
export function buildNodeTaxiSegment(data, anchors, {edgeAllowed=()=>true}={}){
 if(!Array.isArray(anchors)||anchors.length<2||anchors.length>501||new Set(anchors).size!==anchors.length||anchors.some(n=>!Number.isSafeInteger(n)||!data.graph.nodes[n]))throw Error("Select distinct mapped taxi nodes");
 const adj=new Map(),add=(from,to,e)=>{const directed={from,to,wayId:e.wayId,lengthM:e.lengthM};if(!edgeAllowed(directed))return;if(!adj.has(from))adj.set(from,[]);adj.get(from).push(directed);};
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind)||!Number.isFinite(e.lengthM)||e.lengthM<=0||!data.graph.nodes[e.from]||!data.graph.nodes[e.to])continue;
  const dir=String(e.oneway||"").toLowerCase();
  if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;
  if(dir!=="-1")add(e.from,e.to,e);
  if(!["yes","1","true"].includes(dir))add(e.to,e.from,e);
 }
 const runwayNodes=new Set(data.features.filter(f=>f.kind==="runway"&&!f.area).flatMap(f=>f.nodeIds||[]));
 const used=new Set([anchors[0]]),edges=[];
 function push(h,v){let i=h.length;h.push(v);while(i){const p=(i-1)>>1;if(h[p].cost<=v.cost)break;h[i]=h[p];i=p;}h[i]=v;}
 function pop(h){const first=h[0],last=h.pop();if(h.length){let i=0;while(i*2+1<h.length){let c=i*2+1;if(c+1<h.length&&h[c+1].cost<h[c].cost)c++;if(h[c].cost>=last.cost)break;h[i]=h[c];i=c;}h[i]=last;}return first;}
 for(let i=1;i<anchors.length;i++){
  const start=anchors[i-1],target=anchors[i],reserved=new Set(anchors.slice(i+1));
  const allowed=e=>!used.has(e.to)&&!reserved.has(e.to)&&(!runwayNodes.has(e.to)||e.to===target);
  // A directly tapped adjacent segment takes priority over an inferred detour.
  const direct=(adj.get(start)||[]).filter(e=>e.to===target&&allowed(e));
  if(direct.length>1&&new Set(direct.map(e=>e.wayId)).size>1)throw Error("Ambiguous parallel taxi edges between selected nodes");
  let leg=direct.length?[direct[0]]:[];
  if(!leg.length){
   const heap=[],dist=new Map([[start,0]]),prev=new Map();let visited=0;push(heap,{node:start,cost:0});
   while(heap.length){const cur=pop(heap);if(cur.cost!==dist.get(cur.node))continue;if(++visited>20000)throw Error("Node route search limit reached");if(cur.node===target)break;
    for(const e of adj.get(cur.node)||[]){if(!allowed(e))continue;const cost=cur.cost+e.lengthM;if(cost>=(dist.get(e.to)??Infinity))continue;dist.set(e.to,cost);prev.set(e.to,e);push(heap,{node:e.to,cost});}
   }
   if(!prev.has(target))throw Error("No mapped directed taxi path between nodes "+start+" and "+target);
   for(let n=target;n!==start;){const e=prev.get(n);leg.push(e);n=e.from;}leg.reverse();
  }
  for(const e of leg){if(used.has(e.to))throw Error("Node route would revisit a node");used.add(e.to);edges.push(e);}
  if(edges.length>500)throw Error("Node route exceeds 500 edges");
 }
 const segment=edges.map(({from,to,wayId})=>({from,to,wayId})),distanceM=edges.reduce((s,e)=>s+e.lengthM,0);
 return {segment,nodes:[anchors[0],...edges.map(e=>e.to)],distanceM,minutes:distanceM/1852/22.5*60};
}
