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
export function standsConflict(a,modelA,b,modelB){
 if(!a||!b)return false;
 if(a.id===b.id)return true;
 const x=envelope(modelA,a),y=envelope(modelB,b);if(!x||!y)return false;
 const d=[(b.position.lng-a.position.lng)*111320*Math.cos((a.position.lat+b.position.lat)*RAD/2),(b.position.lat-a.position.lat)*110574];
 if(!d.every(Number.isFinite)||Math.hypot(...d)>Math.hypot(x.length,x.span)+Math.hypot(y.length,y.span))return false;
 const radius=(box,axis)=>box.length*Math.abs(dot(box.forward,axis))+box.span*Math.abs(dot(box.side,axis));
 return [x.forward,x.side,y.forward,y.side].every(axis=>Math.abs(dot(d,axis))<radius(x,axis)+radius(y,axis));
}
export function adjacentStandConflict(stand,model,entries,airportId,modelFor,ignore=()=>false){
 return (entries||[]).find(o=>o.airportId===airportId&&!ignore(o)&&standsConflict(stand,model,o.stand,modelFor(o)))||null;
}
