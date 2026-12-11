import React,{useEffect,useMemo,useState} from "react";
import {fetchMunichGsePack,normalizeMunichGsePack,MUNICH_GSE_MAX} from "./munichGsePack.js";
import {gseCoverage} from "./gseInfrastructure.js";
import {planGseApproach} from "./gseApproach.js";
import {stepLiveGround} from "./liveAircraftGround.js";
import {GROUND_VEHICLES} from "./groundVehicles.js";
import GroundVehicleMapIcon from "./GroundVehicleMapIcon";
export default function MunichGseReview({airport,data}:{airport:any;data:any}){
 const [pack,setPack]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[approved,setApproved]=useState<string[]>([]),[from,setFrom]=useState(""),[to,setTo]=useState(""),[vehicle,setVehicle]=useState(GROUND_VEHICLES[0].id),[plan,setPlan]=useState<any>(null),[motion,setMotion]=useState<any>(null),[running,setRunning]=useState(false),[zoom,setZoom]=useState(1);
 const g=pack?.gse??data.gse,coverage=gseCoverage({gse:g});
 const clear=()=>{setRunning(false);setPlan(null);setMotion(null);};
 const install=(p:any)=>{clear();setApproved([]);setFrom("");setTo("");setPack(p);};
 const load=async()=>{setBusy(true);setError("");try{install(await fetchMunichGsePack());}catch(e){setError(String(e));}finally{setBusy(false);}};
 const nodes=useMemo(()=>[...new Set((g?.graph?.edges??[]).filter((e:any)=>approved.includes(e.wayId)).flatMap((e:any)=>[e.from,e.to]))].sort((a:any,b:any)=>a-b),[g,approved]);
 const project=(p:any)=>({x:(p.lon??p.lng)-airport.lng,y:airport.lat-p.lat});
 const xy=(p:any)=>{const q=project(p);return [q.x*111195*Math.cos(airport.lat*Math.PI/180),q.y*111195];};
 const center=motion?.pose??plan?.start??airport, [cx,cy]=xy(center),w=10000/zoom,h=6000/zoom;
 const screen=(p:any)=>{const [x,y]=xy(p);return [(x-cx+w/2)/w*100,(y-cy+h/2)/h*100];};
 const preview=()=>{clear();setError("");const p=planGseApproach({...data,gse:g},airport,vehicle,{fromNodeId:Number(from),toNodeId:Number(to),approvedWayIds:approved});if(!p){setError("No valid runway-free route between the selected reviewed road nodes.");return;}setPlan(p);setMotion({id:-1,modelId:p.path.modelId,path:p.path,s:0,v:0,end:p.path.length,pose:p.start});setZoom(12);};
 useEffect(()=>{if(!running||!motion||motion.complete)return;const t=setInterval(()=>{setMotion((v:any)=>v&&!v.complete?stepLiveGround([v],airport)[0]:v);},200);return()=>clearInterval(t);},[running,!!motion,motion?.complete,airport]);
 useEffect(()=>{if(motion?.complete)setRunning(false);},[motion?.complete]);
 const selectWay=(id:string)=>{clear();setFrom("");setTo("");setApproved(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);};
 const line=(points:any[])=>points.map(p=>xy(p).join(",")).join(" ");
 return <section><details><summary>Munich GSE review · {coverage.status}</summary><p>Isolated vehicle test. Candidate roads are not approved airport routes. No airline save, aircraft route or live traffic is changed.</p><button disabled={busy} onClick={load}>{busy?"Loading…":"Download Munich GSE candidates"}</button><label>Import Munich GSE candidate JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setError("");try{if(file.size>MUNICH_GSE_MAX)throw Error("File too large");install(normalizeMunichGsePack(JSON.parse(await file.text())));}catch(err){setError(String(err));}}}/></label>
 {error&&<p role="status">{error}</p>}
 {g&&<><small>{coverage.roads} roads · {coverage.parking} parking candidates · {coverage.connectedParking} connected · {pack?.osmTimestamp??"source snapshot"}</small>
 <div style={{position:"relative",aspectRatio:"5 / 3",background:"#101b28",overflow:"hidden"}}>
 <svg width="100%" height="100%" viewBox={`${cx-w/2} ${cy-h/2} ${w} ${h}`} aria-label="Munich candidate review map">
 {data.features.filter((f:any)=>["runway","taxiway","taxilane"].includes(f.kind)&&!f.area).map((f:any)=><polyline key={f.id} points={line(f.geometry)} stroke={f.kind==="runway"?"#758295":"#49596b"} strokeWidth={f.kind==="runway"?45:12} fill="none"/>)}
 {g.roads.map((r:any)=><polyline key={r.id} points={line(r.geometry)} stroke={approved.includes(r.id)?"#66d5b3":r.airside==="yes"?"#78a5dc":"#a88a5f"} strokeWidth={3} vectorEffect="non-scaling-stroke" fill="none"/>)}
 {g.parking.map((r:any)=>{const p=xy(r.geometry[0]);return <circle key={r.id} cx={p[0]} cy={p[1]} r={w/140} fill="#f3cf53"/>;})}
 {plan&&<polyline points={line(plan.route.points)} stroke="#66d5b3" strokeWidth="3" vectorEffect="non-scaling-stroke" fill="none"/>}
 </svg>{motion&&<div style={{position:"absolute",left:screen(motion.pose)[0]+"%",top:screen(motion.pose)[1]+"%",transform:"translate(-50%,-50%)",pointerEvents:"none"}}><GroundVehicleMapIcon vehicleId={vehicle} heading={motion.pose.heading} mpp={w/350} overview/></div>}</div>
 <label>Zoom<input type="range" min="1" max="40" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
 <details><summary>Review road candidates · {approved.length} selected</summary><p>Choose only connected roads for this preview. Airside tags are hints, not proof.</p><div style={{maxHeight:240,overflow:"auto"}}>{g.roads.map((r:any)=><label key={r.id} className="map-layer-toggle"><span>{r.name||r.ref||r.id} · {r.airside||"airside unknown"} · {r.access||"access unknown"}</span><input type="checkbox" checked={approved.includes(r.id)} onChange={()=>selectWay(r.id)}/></label>)}</div></details>
 <label>Start node<select value={from} onChange={e=>{clear();setFrom(e.target.value);}}><option value="">Select</option>{nodes.map(n=><option key={String(n)} value={String(n)}>{String(n)}</option>)}</select></label>
 <label>Target node<select value={to} onChange={e=>{clear();setTo(e.target.value);}}><option value="">Select</option>{nodes.map(n=><option key={String(n)} value={String(n)}>{String(n)}</option>)}</select></label>
 <label>Vehicle<select value={vehicle} onChange={e=>{clear();setVehicle(e.target.value);}}>{GROUND_VEHICLES.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label><button disabled={!from||!to||from===to||!approved.length} onClick={preview}>Validate route preview</button>
 {plan&&motion&&<><small>{Math.round(motion.s)} / {Math.round(plan.path.length)} m · {motion.pose.groundSpeedKt.toFixed(1)} kt · {motion.complete?"Complete":running?"Driving · 5×":"Stopped"}</small><button disabled={motion.complete} onClick={()=>setRunning(v=>!v)}>{running?"Pause":"Drive test route"}</button><button onClick={preview}>Reset test</button></>}
 </>}
 <small>© OpenStreetMap contributors · ODbL. Simulation review only; not a real-world navigation tool.</small></details></section>;
}
