// v3 airborne geometry: tangent-connected quadratic corner fillets,
// sampled by arc distance. Simulation approximation, not an ATC procedure.
// Preserve all ground/runway paths and the existing straight final fixes.
import {bearing,distance,interpolate,offset} from "./runwayPlanning.js";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const turn=(a,b)=>((b-a+540)%360)-180;
const norm=a=>(a+360)%360;
const mix=(a,b,t)=>({lat:a.lat+(b.lat-a.lat)*t,lng:((a.lng+turn(a.lng,b.lng)*t+540)%360)-180});
export function roundedAirTrack(input){
 const nodes=[],marks=[],headings=[];let total=0;
 const push=p=>{
  const last=nodes.at(-1),d=last?distance(last,p):0;
  if(last&&d<1e-8)return;
  total+=d;nodes.push({...p,nm:total});
 };
 push(input[0]);marks.push(0);
 for(let i=1;i<input.length-1;i++){
  const a=input[i-1],b=input[i],c=input[i+1],incoming=bearing(b,a),outgoing=bearing(b,c),delta=Math.abs(turn(norm(incoming+180),outgoing));
  const cut=Math.min(1.5,distance(a,b)*.4,distance(b,c)*.4);
  if(delta<2||cut<.005){push(b);marks.push(total);continue;}
  const entry=offset(b,incoming,cut),exit=offset(b,outgoing,cut);
  push(entry);
  // A near reciprocal route needs a lateral dogleg instead of a cusp.
  // Choose a deterministic side and use two quadratic corners.
  if(delta>165){
   const side=offset(b,norm(incoming+90),cut);
   const p=mix(entry,b,.5),q=mix(side,b,.5);
   const control1=b,control2=side;
   // For a reciprocal course the two ends may coincide; use a loop
   // of cubic Bézier pieces with an explicit lateral excursion.
   const middle=offset(b,norm(incoming+90),cut*1.5);
   const c1=offset(entry,norm(incoming+180),cut*1.4);
   const c2=offset(middle,norm(incoming+180),cut*.8);
   const c3=offset(middle,incoming,cut*.8);
   const c4=offset(exit,norm(outgoing+180),cut*1.4);
   const cubic=(p0,p1,p2,p3,t)=>mix(mix(mix(p0,p1,t),mix(p1,p2,t),t),mix(mix(p1,p2,t),mix(p2,p3,t),t),t);
   for(let j=1;j<=32;j++)push(cubic(entry,c1,c2,middle,j/32));
   marks.push(total);
   for(let j=1;j<=32;j++)push(cubic(middle,c3,c4,exit,j/32));
  }else{
   for(let j=1;j<=48;j++){
    const u=j/48;push(mix(mix(entry,b,u),mix(b,exit,u),u));
    if(j===24)marks.push(total);
   }
  }
 }
 push(input.at(-1));marks.push(total);
 for(let i=0;i<nodes.length;i++){
  const prev=i?bearing(nodes[i-1],nodes[i]):bearing(nodes[i],nodes[i+1]);
  const next=i<nodes.length-1?bearing(nodes[i],nodes[i+1]):prev;
  headings.push(norm(prev+turn(prev,next)/2));
 }
 return {rounded:true,nodes,headings,marks,total};
}
export function airTrackPosition(track,nm){
 const d=clamp(nm,0,track.total),nodes=track.nodes;
 let lo=0,hi=nodes.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(nodes[mid].nm<=d)lo=mid;else hi=mid;}
 const a=nodes[lo],b=nodes[hi],u=clamp((d-a.nm)/(b.nm-a.nm),0,1);
 return {...interpolate(a,b,u),heading:norm(track.headings[lo]+turn(track.headings[lo],track.headings[hi])*u)};
}
