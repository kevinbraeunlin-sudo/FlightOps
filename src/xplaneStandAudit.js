// Read-only source geometry diagnostics; never create operational edges.
const centerlineCodes=new Set(["1","7","10","51","57","60"]);
const mmmxXY=c=>[(c[0]+99.072)*105000,(c[1]-19.436)*111320];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function projection(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)):0;return distance(p,[a[0]+dx*t,a[1]+dy*t]);}
export function compactPreviewStand(name,code){const n=name.replace(/^T\d+\s+(?:Gate|Spot)\s+/i,"").replace(/^Remote\s+/i,"").replace(/^North Apron\s+/i,"N ").replace(/^South\s+/i,"S ");return (n.length>16?n.slice(0,15)+"…":n)+(code?" · "+code:"");}
export function auditPreviewStands(a,reference=null){
 const xy=reference?c=>[(c[0]-reference.lng)*111320*Math.cos(reference.lat*Math.PI/180),(c[1]-reference.lat)*111320]:mmmxXY;
 const nodes=new Map(a.nodes.map(n=>[n.id,xy(n.coordinates)]));
 const edges=a.edges.filter(e=>e.kind==="taxiway"&&nodes.has(e.from)&&nodes.has(e.to));
 // Extract only documented painted centerline segments, not apron boundaries,
 // runway marks, shoulder bars or vehicle roads. Curves are visual chords.
 const markings=[];
 for(const p of a.pavement||[]){if(p.kind!=="marking")continue;let previous=null,first=null;
  for(const v of p.vertices){if(!first)first=v;if(previous&&previous.attributes.some(c=>centerlineCodes.has(c)))markings.push([previous.coordinates,v.coordinates]);if([113,114].includes(v.code)&&first!==v&&v.attributes.some(c=>centerlineCodes.has(c)))markings.push([v.coordinates,first.coordinates]);if([113,114,115,116].includes(v.code)){previous=null;first=null;}else previous=v;}
 }
 const lines=markings.map(m=>m.map(xy));
 const reports=a.stands.map(s=>{
  const p=xy(s.coordinates);const eligible=edges.filter(e=>e.maxCode&&s.maxCode&&e.maxCode>=s.maxCode);
  let nearest=Infinity,nearestCompatible=Infinity,marking=Infinity;
  for(const e of edges)nearest=Math.min(nearest,projection(p,nodes.get(e.from),nodes.get(e.to)));
  for(const e of eligible)nearestCompatible=Math.min(nearestCompatible,projection(p,nodes.get(e.from),nodes.get(e.to)));
  for(const [x,y] of lines)marking=Math.min(marking,projection(p,x,y));
  // Distance is only a review aid, not a physical connection or clearance.
  return {nearestTaxiM:Number.isFinite(nearest)?Math.round(nearest):null,nearestCompatibleTaxiM:Number.isFinite(nearestCompatible)?Math.round(nearestCompatible):null,nearestMarkingM:Number.isFinite(marking)?Math.round(marking):null,markingNearby:marking<=5,connection:"unverified",historicalB748:!reference&&s.name.trim()==="T1 Gate 26"};
 });
 return {markings,reports,summary:{stands:reports.length,nearMarking:reports.filter(r=>r.markingNearby).length,unverified:reports.length}};
}
