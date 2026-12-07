import {groundOccupancy} from "./groundOccupancy.js";
// Fictional, isolated geometry. No live airline, saved state, real airport or game clock.
const M=6371000*Math.PI/180,airport={id:1,ident:"TEST"},coord=(x,y)=>({lat:y/M,lng:x/M});
export const LAB_DURATION=60;
export const LAB_SCENARIOS=Object.freeze([
 {id:"following",label:"Following traffic",description:"A faster aircraft approaches a slower aircraft on the same taxiway.",expected:"following"},
 {id:"opposing",label:"Opposing traffic",description:"Two aircraft approach each other on a shared taxiway.",expected:"opposing"},
 {id:"junction",label:"Crossing traffic",description:"Two aircraft approach the same mapped junction from different taxiways.",expected:"junction"},
 {id:"clear",label:"Clear traffic",description:"Parallel taxiways stay separated. No potential conflict expected.",expected:null},
 {id:"stress24",label:"Stress test · 24 aircraft",description:"Twelve independent pairs approach on parallel test taxiways.",expected:"following"},
 {id:"stress100",label:"Stress test · 100 aircraft",description:"Fifty independent pairs exercise the same detector without buying aircraft.",expected:"following"}
]);
const cache=new Map();
export function labScenario(id){
 if(cache.has(id))return cache.get(id);
 const spec=LAB_SCENARIOS.find(s=>s.id===id);if(!spec)throw Error("Unknown lab scenario");
 const nodes={},edges=[],lines=[],paths=[];let serial=0;
 const node=(x,y)=>{const n=++serial,p=coord(x,y);nodes[n]={lat:p.lat,lon:p.lng};return n;};
 const edge=(from,to)=>{const a=nodes[from],b=nodes[to],key=from<to?from+":"+to:to+":"+from;
  edges.push({from,to,kind:"taxiway"});lines.push({id:key,x1:a.lon*M,y1:a.lat*M,x2:b.lon*M,y2:b.lat*M});return key;};
 const add=(x,y,vx,vy,keys)=>paths.push({id:paths.length+1,x,y,vx,vy,keys});
 const lane=y=>edge(node(0,y),node(600,y));
 const pair=y=>{const k=lane(y);add(40,y,5,0,[k]);add(250,y,2,0,[k]);};
 if(id==="following")pair(0);
 if(id==="opposing"){const k=lane(0);add(100,0,6,0,[k]);add(500,0,-6,0,[k]);}
 if(id==="junction"){
  const w=node(0,0),j=node(300,0),e=node(600,0),n=node(300,300),s=node(300,-300);
  const x=[edge(w,j),edge(j,e)],y=[edge(n,j),edge(j,s)];
  add(100,0,6,0,x);add(300,200,0,-6,y);
 }
 if(id==="clear"){add(100,0,5,0,[lane(0)]);add(100,200,5,0,[lane(200)]);}
 if(id==="stress24"||id==="stress100")for(let i=0;i<(id==="stress24"?12:50);i++)pair(i*200);
 const yMin=Math.min(...lines.flatMap(l=>[l.y1,l.y2]))-70,yMax=Math.max(...lines.flatMap(l=>[l.y1,l.y2]))+70;
 const result={...spec,paths,lines,ground:{1:{graph:{nodes,edges}}},bounds:{x:-35,y:yMin,width:670,height:yMax-yMin}};
 cache.set(id,result);return result;
}
export function labMarkers(id,seconds){
 const scene=labScenario(id),t=Math.max(0,Math.min(LAB_DURATION,Number.isFinite(seconds)?seconds:0));
 return scene.paths.map(p=>({id:p.id,number:"T"+String(p.id).padStart(3,"0"),...coord(p.x+p.vx*t,p.y+p.vy*t),heading:(Math.atan2(p.vx,p.vy)*180/Math.PI+360)%360,phase:"Taxi-out",airborne:false,motionFlight:{origin:airport,groundDeparture:{taxiRoute:{edges:p.keys}}}}));
}
export function labSnapshot(id,seconds){
 const scene=labScenario(id),t=Math.max(0,Math.min(LAB_DURATION,Number.isFinite(seconds)?seconds:0)),markers=labMarkers(id,t);
 const traffic=groundOccupancy(markers,scene.ground,t*1000);
 return {...traffic,seconds:t,markers:markers.map(m=>({...m,x:m.lng*M,y:m.lat*M}))};
}
// Independent expected outcomes at fixed checkpoints, not self-derived assertions.
export function runLabChecks(){
 return LAB_SCENARIOS.map(s=>{
  const initial=labSnapshot(s.id,0),middle=labSnapshot(s.id,30),end=labSnapshot(s.id,60);
  const expected=s.id==="stress24"?12:s.id==="stress100"?50:s.expected?1:0;
  const count=middle.conflicts.filter(c=>c.kind===s.expected).length;
  return {id:s.id,label:s.label,aircraft:middle.aircraft.length,expected,detected:middle.conflicts.length,passed:initial.conflicts.length===0&&middle.conflicts.length===expected&&count===expected&&[initial,middle,end].every(x=>x.unlocated===0)&&(s.id!=="clear"||end.conflicts.length===0)};
 });
}
