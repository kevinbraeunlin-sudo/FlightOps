// Explicit reverse-only pose-to-pose planning for FlightOps staged drafts.
// Coordinates: local metres east (x), south (y), heading clockwise from north.
// Radius is a provisional conservative centre-path limit, NOT manufacturer
// steering/towbar geometry. No changes to existing automatic movement profiles.
import {getAircraft} from './aircraft.js';
import {aircraftCode} from './standCodes.js';
import {groundSpeedProfile} from './groundSpeedProfiles.js';
import {gameTugForAircraft} from './groundVehicles.js';
const RAD=Math.PI/180,clampHeading=h=>(h%360+360)%360;
const sizeRadius={A:8,B:12,C:18,D:24,E:30,F:35};
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y}),norm=a=>Math.hypot(a.x,a.y),dot=(a,b)=>a.x*b.x+a.y*b.y,cross=(a,b)=>a.x*b.y-a.y*b.x;
const add=(a,b,t=1)=>({x:a.x+b.x*t,y:a.y+b.y*t});
const reverse=h=>({x:-Math.sin(h*RAD),y:Math.cos(h*RAD)});
const heading=v=>clampHeading(Math.atan2(-v.x,v.y)/RAD);
export function manualPushbackProfile(modelId){
 const m=getAircraft(modelId),code=aircraftCode(m?.wingspanM),tug=m&&gameTugForAircraft(m);
 if(!m||!groundSpeedProfile(modelId)||!code||!tug||!Number.isFinite(m.lengthM)||m.lengthM<=0)throw Error('Missing native aircraft or tug profile');
 return {modelId,lengthM:m.lengthM,wingspanM:m.wingspanM,minRadiusM:Math.max(sizeRadius[code],Math.ceil(m.lengthM*.55)),tugId:tug.id,calibration:'provisional-centre-radius-v1'};
}
function validatePose(p){if(!p||![p.x,p.y,p.heading].every(Number.isFinite)||Math.abs(p.x)>30000||Math.abs(p.y)>30000)throw Error('Invalid pushback pose');return {x:p.x,y:p.y,heading:clampHeading(p.heading)};}
export function reversePose(p,metres){const a=validatePose(p);if(!Number.isFinite(metres)||metres<=0)throw Error('Invalid reverse distance');return {...add(a,reverse(a.heading),metres),heading:a.heading};}
function cubic(a,b,c,d,t){
 const w=1-t,ab=sub(b,a),bc=sub(c,b),cd=sub(d,c);
 const p={x:w*w*w*a.x+3*w*w*t*b.x+3*w*t*t*c.x+t*t*t*d.x,y:w*w*w*a.y+3*w*w*t*b.y+3*w*t*t*c.y+t*t*t*d.y};
 const v=add(add(add({x:0,y:0},ab,3*w*w),bc,6*w*t),cd,3*t*t);
 const acc=add(add({x:0,y:0},sub(bc,ab),6*w),sub(cd,bc),6*t);
 return {p,v,acc};
}
export function planReversePoseLeg(start,end,minRadiusM){
 const a=validatePose(start),d=validatePose(end),delta=sub(d,a),gap=norm(delta);
 if(!Number.isFinite(minRadiusM)||minRadiusM<=0||minRadiusM>200)throw Error('Invalid turning radius');
 if(gap<1)throw Error('Pushback requires movement; rotation in place is not allowed');
 if(gap>650)throw Error('Pushback leg exceeds 650 m');
 const u=reverse(a.heading),v=reverse(d.heading),unit={x:delta.x/gap,y:delta.y/gap};
 // A bounded local manoeuvre, not a search for arbitrarily long loops.
 if(dot(u,unit)<-1e-8||dot(v,unit)<-1e-8)throw Error('Selected pose requires a forward move or a reversal; add a reverse waypoint');
 const factors=[.2,.3,.39,.45,.55,.65,.8,1.0];
 let best=null;
 for(const f of factors)for(const g of factors){
  const b=add(a,u,gap*f),c=add(d,v,-gap*g),upper=norm(sub(b,a))+norm(sub(c,b))+norm(sub(d,c)),steps=Math.max(32,Math.ceil(upper/.75));
  if(steps>4000)continue;
  const samples=[];let min=Infinity,dist=0,ok=true;
  for(let i=0;i<=steps;i++){
   const {p,v:velocity,acc}=cubic(a,b,c,d,i/steps),speed=norm(velocity),bend=Math.abs(cross(velocity,acc)),radius=bend<1e-9?Infinity:speed**3/bend;
   if(speed<.01||dot(velocity,unit)<-1e-7||radius<minRadiusM){ok=false;break;}
   min=Math.min(min,radius);if(i)dist+=norm(sub(p,samples.at(-1)));
   samples.push({...p,heading:heading(velocity),s:dist});
  }
  if(!ok||dist>1000)continue;
  samples[0]={...a,s:0};samples[samples.length-1]={...d,s:dist};
  if(!best||dist<best.lengthM-1e-7)best={samples,lengthM:dist,minimumRadiusM:Number.isFinite(min)?min:null,controls:[a,b,c,d]};
 }
 if(!best)throw Error('No reverse curve meets the minimum turning radius; move the waypoint farther away or adjust heading');
 return best;
}
export function planManualPushback(start,waypoints,modelId){
 const profile=manualPushbackProfile(modelId);
 if(!Array.isArray(waypoints)||!waypoints.length||waypoints.length>16)throw Error('Select 1–16 pushback poses');
 const poses=[validatePose(start),...waypoints.map(validatePose)],samples=[],legs=[];let total=0,min=Infinity;
 for(let i=1;i<poses.length;i++){
  let leg;try{leg=planReversePoseLeg(poses[i-1],poses[i],profile.minRadiusM);}catch(e){throw Error('Waypoint '+i+': '+e.message);}
  for(const [j,p] of leg.samples.entries())if(i===1||j>0)samples.push({...p,s:total+p.s});
  legs.push({from:i-1,to:i,lengthM:leg.lengthM,minimumRadiusM:leg.minimumRadiusM});
  total+=leg.lengthM;if(leg.minimumRadiusM!==null)min=Math.min(min,leg.minimumRadiusM);
  if(total>1500||samples.length>6000)throw Error('Pushback draft exceeds bounded route length');
 }
 return {profile,poses,legs,samples,lengthM:total,minimumRadiusM:Number.isFinite(min)?min:null,operational:false};
}
