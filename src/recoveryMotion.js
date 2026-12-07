// Isolated recovery-motion fixtures. No live dispatcher state is modified.
// Existing continuous ground kinetics, immutable timeline, explicit verified
// refuge geometry and exclusive staged movement. No real-world clearance.
import {planDeadlockRecovery} from "./deadlockRecovery.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {getAircraft} from "./aircraft.js";
import {groundOccupancy} from "./groundOccupancy.js";
import {distance,bearing} from "./runwayPlanning.js";
const M=6371000*Math.PI/180,KT=.514444,coord=(x,y)=>({lat:y/M,lng:x/M});
const key=(a,b)=>Number(a)<Number(b)?a+":"+b:b+":"+a;
const headingError=(a,b)=>Math.abs((a-b+540)%360-180);
const metres=(a,b)=>distance(a,b)*1852;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const SECONDS=5,BUFFER=3;
export const RECOVERY_CASES=Object.freeze([
 {id:"west",label:"Both retreats available",blocked:[],expected:1},
 {id:"east",label:"West retreat blocked",blocked:["2:8"],expected:2},
 {id:"blocked",label:"Both retreats blocked",blocked:["2:8","5:9"],expected:null}
]);
const modelIds=["a320neo","a350-900"],airport={id:1,ident:"RECOVERY TEST"};
function fixture(){
 const locations={1:[-120,0],2:[80,0],3:[250,0],4:[450,0],5:[620,0],6:[820,0],8:[80,200],9:[620,240]};
 const nodes=Object.fromEntries(Object.entries(locations).map(([id,[x,y]])=>{const p=coord(x,y);return [id,{lat:p.lat,lon:p.lng}];}));
 const pairs=[[1,2],[2,3],[3,4],[4,5],[5,6],[2,8],[5,9]];
 const edges=pairs.map(([from,to])=>({from,to,kind:"taxiway",lengthM:Math.hypot(locations[from][0]-locations[to][0],locations[from][1]-locations[to][1])}));
 const data={features:[],graph:{nodes,edges}};
 const tails=[{id:1,node:3,reverseNode:2,heading:90,clearEdges:["2:3","2:8"]},{id:2,node:4,reverseNode:5,heading:270,clearEdges:["4:5","5:9"]}].map((t,i)=>{
  const model=getAircraft(modelIds[i]);return {...t,modelId:model.id,stopped:true,lengthM:model.lengthM,wingspanM:model.wingspanM};
 });
 const refuges=[{id:"West refuge",node:8,clear:true,offCorridor:true,lengthM:100,widthM:100},{id:"East refuge",node:9,clear:true,offCorridor:true,lengthM:100,widthM:100}];
 const lines=pairs.map(([a,b])=>({id:key(a,b),x1:locations[a][0],y1:locations[a][1],x2:locations[b][0],y2:locations[b][1]}));
 return {data,tails,refuges,lines,locations,verified:tails.flatMap(t=>t.clearEdges)};
}
const cache=new Map();
function makeTrack(data,tail,ids,reverse,start,expectedHeading){
 const points=ids.map(n=>{const p=data.graph.nodes[n];if(!p)throw Error("Unknown recovery node");return {lat:p.lat,lng:p.lon};});
 if(ids.length<2||ids.some((n,i)=>i>0&&!data.graph.edges.some(e=>key(e.from,e.to)===key(ids[i-1],n))))throw Error("Recovery motion must follow mapped edges");
 const plan=buildSmoothGroundPlan(points,25,tail.modelId,false,reverse?"reverse":"forward",1,1);
 const first=smoothGroundPosition(plan,0),last=smoothGroundPosition(plan,plan.durationMs);
 if(headingError(first.heading,expectedHeading)>2||metres(last,points.at(-1))>.1)throw Error("Discontinuous recovery motion");
 return {id:tail.id,ids,points,plan,reverse,start,end:start+plan.durationMs/1000,first,last};
}
export function recoveryScene(id="west"){
 if(cache.has(id))return cache.get(id);
 const spec=RECOVERY_CASES.find(c=>c.id===id);if(!spec)throw Error("Unknown recovery scenario");
 const f=fixture(),selection=planDeadlockRecovery(f.data,f.tails,f.refuges,f.verified,spec.blocked);
 const requiredGapM=f.tails.reduce((s,t)=>s+Math.hypot(t.lengthM,t.wingspanM)/2,10);
 const tracks=[];
 if(selection){
  const retreat=f.tails.find(t=>t.id===selection.aircraftId),other=f.tails.find(t=>t.id!==retreat.id),west=retreat.id===1;
  const tug=makeTrack(f.data,retreat,selection.path,true,SECONDS,retreat.heading);
  // Only release the other aircraft once the retreat is fully stopped in
  // its verified off-corridor refuge. Resume the retreating tail last.
  const pass=makeTrack(f.data,other,west?[4,3,2,1]:[3,4,5,6],false,tug.end+BUFFER,other.heading);
  const onward=west?[8,2,3,4,5,6]:[9,5,4,3,2,1];
  const resume=makeTrack(f.data,retreat,onward,false,pass.end+BUFFER,tug.last.heading);
  if(metres(tug.last,resume.first)>.1)throw Error("Recovery endpoint mismatch");
  tracks.push(tug,pass,resume);
 }
 const duration=tracks.length?Math.ceil(tracks.at(-1).end+3):30;
 const scene={...spec,...f,selection,tracks,duration,requiredGapM,paths:f.tails.map(t=>({id:t.id})),bounds:{x:-175,y:-65,width:1050,height:370}};
 // Check centre-to-centre swept circles with a conservative sampling margin.
 // Max relative speed is bounded by the two 25 kt taxi caps. Between two
 // 0.1s samples the gap can shrink by no more than 2*25kt*0.1s.
 for(let t=0;t<=duration;t+=.1){if(recoveryFrame(scene,t).gapM<requiredGapM+2*25*KT*.1)throw Error("Recovery path has inadequate sampled clearance");}
 cache.set(id,scene);return scene;
}
function stateAt(scene,tail,t){
 const list=scene.tracks.filter(s=>s.id===tail.id),origin=scene.data.graph.nodes[tail.node];
 let p={lat:origin.lat,lng:origin.lon,heading:tail.heading,groundSpeedKt:0},status=scene.selection?"Holding":"Manual recovery required",holding=true,regulated=false;
 for(const track of list){
  if(t<track.start)break;
  if(t>=track.end){p={...track.last,groundSpeedKt:0};status=track.reverse?"In refuge":"Cleared";holding=track.reverse;continue;}
  p=smoothGroundPosition(track.plan,(t-track.start)*1000);
  status=track.reverse?"Tug reverse":tail.id===scene.selection.aircraftId?"Resuming taxi":"Passing corridor";
  holding=false;regulated=track.reverse;break;
 }
 return {...p,id:tail.id,modelId:tail.modelId,number:"T"+String(tail.id).padStart(3,"0"),x:p.lng*M,y:p.lat*M,speedMps:p.groundSpeedKt*KT,status,holding,regulated};
}
export function recoveryFrame(scene,seconds){
 const at=Math.max(0,Math.min(scene.duration,Number.isFinite(seconds)?seconds:0)),states=scene.tails.map(t=>stateAt(scene,t,at));
 const gapM=gap(states[0],states[1]);
 const stage=!scene.selection?"Manual recovery required":at<scene.tracks[0].start?"Both stopped":at<scene.tracks[0].end?"Tug reversing":at<scene.tracks[1].start?"Refuge secured":at<scene.tracks[1].end?"Other aircraft passing":at<scene.tracks[2].start?"Corridor cleared":at<scene.tracks[2].end?"Taxi resumed":"Both cleared";
 return {at,states,gapM,requiredGapM:scene.requiredGapM,violations:Number(gapM<scene.requiredGapM),stage,blocked:!scene.selection};
}
export function recoverySnapshot(scene,seconds){
 const frame=recoveryFrame(scene,seconds),keys=scene.data.graph.edges.map(e=>key(e.from,e.to));
 const markers=frame.states.map(s=>({...s,phase:s.status==="Tug reverse"?"Pushback":"Taxi-out",airborne:false,motionFlight:{origin:airport,groundDeparture:{taxiRoute:{edges:keys}}}}));
 const traffic=groundOccupancy(markers,{1:scene.data},frame.at*1000);
 return {...traffic,markers,frame,holdingControl:true};
}
export function runRecoveryMotionChecks(){
 return RECOVERY_CASES.map(spec=>{
  const scene=recoveryScene(spec.id);
  let minGap=Infinity,maxReverseKt=0,continuous=true,previous=recoveryFrame(scene,0),violations=0;
  for(let i=1;i<=scene.duration*10;i++){
   const next=recoveryFrame(scene,i/10);minGap=Math.min(minGap,next.gapM);violations+=next.violations;
   for(let j=0;j<next.states.length;j++){
    const a=previous.states[j],b=next.states[j];
    if(gap(a,b)>Math.max(a.speedMps,b.speedMps)*.1+.05||headingError(a.heading,b.heading)>10)continuous=false;
    if(b.status==="Tug reverse")maxReverseKt=Math.max(maxReverseKt,b.groundSpeedKt);
   }
   previous=next;
  }
  const outcome=spec.expected===null?previous.blocked&&previous.states.every(s=>s.speedMps===0):previous.stage==="Both cleared"&&previous.states.every(s=>s.status==="Cleared")&&maxReverseKt>0;
  return {id:spec.id,label:spec.label,selected:scene.selection?.aircraftId??null,minGapM:minGap,requiredGapM:scene.requiredGapM,maxReverseKt,continuous,violations,passed:(scene.selection?.aircraftId??null)===spec.expected&&outcome&&continuous&&violations===0&&maxReverseKt<=4+1e-6};
 });
}
