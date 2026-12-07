import {corridorConflicts} from "./corridorReservations.js";
// Simulation-only prospective directional reservation of mapped forward edges.
// Entire taxi intervals are deliberately conservative until segment ETAs exist.
const edgeKey=e=>{const [a,b]=e.split(":");return Number(a)<Number(b)?a+":"+b:b+":"+a;};
const reverse=e=>e.split(":").reverse().join(":");
const valid=e=>typeof e==="string"&&/^\d{1,16}:\d{1,16}$/.test(e);
export function directedTaxiEdges(path){
 if(!Array.isArray(path?.edges)||!path.edges.length)return [];
 const result=path.edges.map(e=>e.from+":"+e.to);
 return result.every(valid)?[...new Set(result)]:[];
}
export function validateDirectedTaxiEdges(raw,edges){
 if(raw==null)return null;
 if(!Array.isArray(raw)||!raw.length||raw.length>2000||raw.some(e=>!valid(e)||reverse(e)===e))throw Error("Invalid directed taxi edges");
 const result=[...new Set(raw)],keys=new Set(result.map(edgeKey));
 if(keys.size!==new Set(edges).size||edges.some(e=>!keys.has(e)))throw Error("Directed taxi edges do not match mapped route");
 return result;
}
export function opposingTaxiBlocks(traffic,start,durationMs){
 const result=new Set();
 if(!Number.isFinite(start)||!Number.isFinite(durationMs)||durationMs<=0)return result;
 for(const t of traffic||[]){
  if(!(t.start<start+durationMs&&t.end>start))continue;
  // Old saves only record undirected edges. Treat those as unknown direction,
  // not as permission to enter a possibly opposing segment.
  if(t.directedEdges?.length){for(const e of t.directedEdges)result.add(reverse(e));}
  else for(const e of t.edges||[]){result.add(e);result.add(reverse(e));}
 }
 return result;
}
export function taxiDirectionConflicts(g,traffic,start){
 const edges=g?.taxiRoute?.directedEdges,result=new Set();
 if(!Number.isFinite(start)||!Number.isFinite(g?.durationMs)||g.durationMs<=0)return [];
 for(const t of traffic||[]){
  if(!(t.start<start+g.durationMs&&t.end>start))continue;
  const timed=edges?.length?corridorConflicts(g,t,start):null;
  if(timed!==null){for(const e of timed)result.add(e);continue;}
  const blocks=opposingTaxiBlocks([t],start,g.durationMs);
  for(const e of edges?.length?edges:(g?.taxiRoute?.edges||[]))if(blocks.has(e)||!edges?.length&&blocks.has(reverse(e)))result.add(e);
 }
 return [...result];
}
function markAlternative(candidate,base,unwrap){
 const g=unwrap(candidate),original=unwrap(base).taxiRoute;
 const updated={...g,taxiRoute:{...g.taxiRoute,status:"traffic-alternative",preferredWayIds:original.preferredWayIds||[],...(original.preferredPoints?{preferredPoints:original.preferredPoints}:{}),...(original.preferenceName?{preferenceName:original.preferenceName}:{})}};
 return candidate===g?updated:{...candidate,ground:updated};
}
export function dynamicTaxiAlternative(base,traffic,start,solve,unwrap=x=>x){
 const g=unwrap(base);
 if(!g||!taxiDirectionConflicts(g,traffic,start).length)return base;
 const limit=g.durationMs+Math.min(300000,g.durationMs*.5);
 const clear=x=>{const p=unwrap(x);return p?.taxiRoute?.directedEdges?.length&&p.durationMs<=limit&&!taxiDirectionConflicts(p,traffic,start).length;};
 // Prefer already computed legal alternatives; the base cache is never mutated.
 const candidates=(base.alternatives||[]).filter(clear).sort((a,b)=>(b.fixedRank??0)-(a.fixedRank??0)||(b.corridorRank??0)-(a.corridorRank??0)||(a.score??0)-(b.score??0)||(a.runwayNodeId??0)-(b.runwayNodeId??0));
 if(candidates.length)return markAlternative(candidates[0],base,unwrap);
 const blocked=new Set(taxiDirectionConflicts(g,traffic,start));
 for(let i=0;i<2;i++){
  const alternative=solve([...blocked].sort());
  if(clear(alternative))return markAlternative(alternative,base,unwrap);
  const a=unwrap(alternative);
  if(!a?.taxiRoute?.directedEdges?.length||a.durationMs>limit)break;
  const before=blocked.size;
  for(const e of taxiDirectionConflicts(a,traffic,start))blocked.add(e);
  if(blocked.size===before)break;
 }
 return null;
}
