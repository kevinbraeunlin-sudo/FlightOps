import React,{useEffect,useRef,useState} from "react";
import {flightEnvironment} from "./flightEnvironment.js";
// Deliberately lazy: no ground-stress module or new saved fields at startup.
export function useMainMapGhostStress(profile:any,real:any[],now:number,paused:boolean,visible:boolean){
 const [count,setCount]=useState(20),[markers,setMarkers]=useState<any[]>([]),[report,setReport]=useState<any>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const runtime=useRef<any>(null),token=useRef(0),latest=useRef({profile,real,now,paused,visible});latest.current={profile,real,now,paused,visible};
 const stop=()=>{token.current++;runtime.current=null;setMarkers([]);setReport(null);setLoading(false);setError("");};
 const owner=profile?.createdAt+":"+profile?.homebase?.id;
 useEffect(()=>{stop();return()=>{token.current++;runtime.current=null;};},[owner]);
 async function start(){
  const id=++token.current;runtime.current=null;setMarkers([]);setReport(null);setLoading(true);setError("");
  try{
   const api=await import("./mainMapGhostStress.js");if(id!==token.current)return;
   const {profile,now}=latest.current,hub=profile?.homebase;
   const s=api.createGhostStress(flightEnvironment().ground[hub?.id],hub,count,now);
   runtime.current={api,s};setReport(api.ghostStressReport(s,now));
  }catch(e){if(id===token.current)setError(String(e));}finally{if(id===token.current)setLoading(false);}
 }
 useEffect(()=>{
  if(!report)return;
  const timer=window.setInterval(()=>{
   const r=runtime.current;if(!r)return;
   const {now,paused,visible,real}=latest.current;
   if(!visible||paused){r.s.at=Math.floor(now/1000)*1000;return;}
   if(now<r.s.at||now-r.s.at>120000){r.s.at=Math.floor(now/1000)*1000;return;}
   try{
    // At 10x a 100ms wall interval represents one simulated second.
    // Cap work per callback; report backlog instead of skipping physics.
    let ticks=0;
    while(r.s.at+1000<=now&&ticks++<3)r.api.stepGhostStress(r.s,real);
    if(ticks>0){setMarkers(r.api.ghostStressMarkers(r.s));setReport(r.api.ghostStressReport(r.s,now));}
   }catch(e){runtime.current=null;setMarkers([]);setReport(null);setError("Ghost test stopped: "+String(e));}
  },100);
  return()=>window.clearInterval(timer);
 },[!!report]);
 return {count,setCount,markers,report,error,loading,start,stop};
}
export function GhostStressPanel({test,close}:{test:ReturnType<typeof useMainMapGhostStress>;close:()=>void}){
 const r=test.report;
 return <div className="sim-clock-sheet" role="dialog" aria-label="Ghost traffic"><div className="compact-title"><strong>Ghost ground stress</strong><button aria-label="Close ghost traffic" onClick={close}>×</button></div><small>Hub taxiways · transient test aircraft · no airline save or finance changes. Ghosts yield to live ground traffic; real flights do not yield to ghosts.</small><label>Aircraft count · {test.count}<input aria-label="Ghost aircraft count" type="range" min="1" max="100" step="1" value={test.count} onChange={e=>test.setCount(Number(e.target.value))}/></label><div style={{display:"flex",gap:8}}><button className="primary" disabled={test.loading} onClick={test.start}>{test.loading?"Preparing…":r?"Restart / apply":"Start ghost test"}</button><button disabled={!r&&!test.loading} onClick={test.stop}>Stop &amp; clear</button></div>{r&&<><strong>{r.active} / {r.requested} active · {r.completed} completed</strong><small>Yielded to real traffic: {r.yielded} · Ground step: {r.lastMs.toFixed(1)} ms · Peak: {r.maxMs.toFixed(1)} ms · Backlog: {r.lagSeconds}s</small><small>Count limited by usable mapped segments and separation. Follow the normal game clock and pause.</small></>}{test.error&&<small role="alert">{test.error}</small>}</div>;
}
