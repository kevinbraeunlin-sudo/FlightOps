// Compact, deduplicated local audit defaults. The original verified
// source samples are retained; editing copies poses, never mutates them.
// A local native pushback + forward join pass is not dispatch admission.
export function createXpAutomaticPushbackCollector(){
 const defaults=[],paths=[],chosen=new Set(),byTrial=new WeakMap();
 function capture(standId,modelId,trial,evidence){
  const key=standId+'|'+modelId;
  if(evidence?.status!=='passed'||chosen.has(key))return;
  let pathId=byTrial.get(trial);
  if(pathId===undefined){
   const push=trial?.aligned?.samples,forward=trial?.taxiOut?.samples;
   if(!Array.isArray(push)||push.length<2||push.length>6000||!Array.isArray(forward)||forward.length<2||forward.length>6000)return;
   const compact=rows=>rows.map(p=>[p.coordinates?.[0],p.coordinates?.[1],p.heading]);
   const reverse=compact(push),taxiOut=compact(forward);
   if([...reverse,...taxiOut].some(p=>!p.every(Number.isFinite)))return;
   pathId=paths.length;paths.push({reverse,taxiOut,networkSourceNode:trial.taxiOut.networkEndNode});byTrial.set(trial,pathId);
  }
  chosen.add(key);defaults.push({standId,modelId,pathId,pushbackM:evidence.pushbackM,taxiJoinM:evidence.taxiJoinM,status:'local-native-pass',operational:false});
 }
 return {capture,report:()=>({version:1,defaults,paths,operational:false})};
}
export function automaticXpPushback(preview,record,standId,modelId){
 if(!preview?.origin||record?.icao!==preview.icao||record.sourceSha!==preview.sourceSha||record.correctionKey!==preview.correctionKey)return null;
 const data=record.report?.automaticPushback;
 if(data?.version!==1||data.operational!==false)return null;
 const entry=data.defaults.find(r=>r.standId===standId&&r.modelId===modelId&&r.status==='local-native-pass'&&r.operational===false);
 if(!entry)return null;
 const path=data.paths[entry.pathId],stand=preview.stands.find(s=>s.id===standId);
 if(!path||!stand||!Array.isArray(path.reverse)||path.reverse.length<2||!Array.isArray(path.taxiOut)||path.taxiOut.length<2)return null;
 const {lat,lng}=preview.origin,project=([lon,latitude,heading])=>({x:(lon-lng)*111195*Math.cos(lat*Math.PI/180),y:(lat-latitude)*111195,heading});
 const samples=path.reverse.map(project),taxiOut=path.taxiOut.map(project);
 if([...samples,...taxiOut].some(p=>![p.x,p.y,p.heading].every(Number.isFinite)))return null;
 const first=samples[0],last=samples.at(-1),join=taxiOut[0],delta=(a,b)=>Math.abs((a-b+540)%360-180);
 if(Math.hypot(first.x-stand.point[0],first.y-stand.point[1])>.5||delta(first.heading,stand.heading)>5||Math.hypot(last.x-join.x,last.y-join.y)>.5||delta(last.heading,join.heading)>5)return null;
 // Preserve original path separately. Pick a small set of editable poses
 // from its actual samples, including the end of the initial straight
 // and the precise release pose. Replanning an edit needs its own checks.
 const anchors=[];let previous=first,straight=true;
 for(let i=1;i<samples.length-1;i++){
  const p=samples[i],next=samples[i+1];
  if(straight&&delta(next.heading,first.heading)>3){straight=false;if(Math.hypot(p.x-first.x,p.y-first.y)>=5){anchors.push({...p});previous=p;continue;}}
  if(anchors.length<7&&Math.hypot(p.x-previous.x,p.y-previous.y)>=30&&delta(p.heading,previous.heading)>=25&&Math.hypot(p.x-last.x,p.y-last.y)>=12){anchors.push({...p});previous=p;}
 }
 anchors.push({...last});
 return {...entry,samples,taxiOut,anchors,networkSourceNode:path.networkSourceNode,sourceSha:preview.sourceSha,correctionKey:preview.correctionKey};
}
