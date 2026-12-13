// Conservative parked-aircraft footprint for the simulation, not airport-certified clearances.
// Ground marker and footprint use the same physical centre and heading.
const RAD=Math.PI/180,BUFFER_M=2;
function envelope(model,stand){
 if(!stand?.position||!Number.isFinite(stand.heading)||!Number.isFinite(model?.wingspanM)||model.wingspanM<=0)return null;
 const span=model.wingspanM,length=Number.isFinite(model.lengthM)&&model.lengthM>0?model.lengthM:span;
 const angle=stand.heading*RAD,forward=[Math.sin(angle),Math.cos(angle)],side=[Math.cos(angle),-Math.sin(angle)];
 return {forward,side,length:length/2+BUFFER_M/2,span:span/2+BUFFER_M/2};
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
function throughClearance(a,modelA,b,modelB){
 if(!a?.driveThrough||!a.position||!b?.position)return false;
 const x=envelope(modelA,a),y=envelope(modelB,b);if(!x||!y)return false;
 const scale=111320*Math.cos(b.position.lat*RAD),xy=p=>[(p.lng-b.position.lng)*scale,(p.lat-b.position.lat)*110574];
 // Reserve the entire parking corridor against parked neighbours. Use a
 // conservative swept circle, not an assumed apron width or wing clearance.
 const required=Math.hypot(x.length,x.span)+Math.hypot(y.length,y.span);
 for(const path of [a.accessPath,a.arrivalAccessPath])for(let i=1;i<(path||[]).length;i++){
  const p=xy(path[i-1]),q=xy(path[i]),dx=q[0]-p[0],dy=q[1]-p[1],t=Math.max(0,Math.min(1,-(p[0]*dx+p[1]*dy)/Math.max(1e-9,dx*dx+dy*dy)));
  if(Math.hypot(p[0]+t*dx,p[1]+t*dy)<required)return true;
 }
 return false;
}
export function standsConflict(a,modelA,b,modelB){
 if(!a||!b)return false;
 if(a.id===b.id)return true;
 if(throughClearance(a,modelA,b,modelB)||throughClearance(b,modelB,a,modelA))return true;
 const x=envelope(modelA,a),y=envelope(modelB,b);if(!x||!y)return false;
 const d=[(b.position.lng-a.position.lng)*111320*Math.cos((a.position.lat+b.position.lat)*RAD/2),(b.position.lat-a.position.lat)*110574];
 if(!d.every(Number.isFinite)||Math.hypot(...d)>Math.hypot(x.length,x.span)+Math.hypot(y.length,y.span))return false;
 const radius=(box,axis)=>box.length*Math.abs(dot(box.forward,axis))+box.span*Math.abs(dot(box.side,axis));
 return [x.forward,x.side,y.forward,y.side].every(axis=>Math.abs(dot(d,axis))<radius(x,axis)+radius(y,axis));
}
// MMMX overlapping multi-aircraft-ramp positions. Historical airport
// chart explicitly requires 34/35/36 empty for 35A widebody access.
const mexicoGroups=[["way/513702038","way/513702051","way/513702041","way/513702042"],["way/514154157","way/514154158","way/514154159"],["way/514154161","way/514154147","way/514154138"],["way/514154171","way/514154170"],["way/514064999","way/514064985","way/514064984"]];
function mexicoCombination(a,b,airportId){return airportId===4731&&mexicoGroups.some(([wide,...small])=>a?.id===wide&&small.includes(b?.id)||b?.id===wide&&small.includes(a?.id));}
export function adjacentStandConflict(stand,model,entries,airportId,modelFor,ignore=()=>false){
 return (entries||[]).find(o=>o.airportId===airportId&&!ignore(o)&&(mexicoCombination(stand,o.stand,airportId)||standsConflict(stand,model,o.stand,modelFor(o))))||null;
}
