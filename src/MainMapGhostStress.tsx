import React,{useEffect,useRef,useState} from "react";
import {flightEnvironment} from "./flightEnvironment.js";
import {searchAirportsAsync,airportDetailsAsync,airportDetailsByIcaosAsync} from "./airportClient.js";
import {readInfrastructure} from "./infrastructureClient.js";
// Deliberately lazy: no ground-stress module or new saved fields at startup.
export function useMainMapGhostStress(profile:any,real:any[],now:number,paused:boolean,visible:boolean){
 const [mode,setMode]=useState("day"),[count,setCount]=useState(20),[markers,setMarkers]=useState<any[]>([]),[report,setReport]=useState<any>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const runtime=useRef<any>(null),dayWorker=useRef<Worker|null>(null),token=useRef(0),latest=useRef({profile,real,now,paused,visible});latest.current={profile,real,now,paused,visible};
 const stop=()=>{token.current++;dayWorker.current?.terminate();dayWorker.current=null;runtime.current=null;setMarkers([]);setReport(null);setLoading(false);setError("");};
 const owner=profile?.createdAt+":"+profile?.homebase?.id;
 useEffect(()=>{stop();return()=>{token.current++;dayWorker.current?.terminate();dayWorker.current=null;runtime.current=null;};},[owner]);
 async function start(){
  const id=++token.current;dayWorker.current?.terminate();dayWorker.current=null;runtime.current=null;setMarkers([]);setReport(null);setLoading(true);setError("");
  try{
   if(mode==="day"){
    const {labDestinationIcaos}=await import("./airportLabScenario.js");
    const result=await searchAirportsAsync("EDDM",{},10),airport=result.airports.find((a:any)=>a.icao==="EDDM"||a.ident==="EDDM");
    if(!airport)throw Error("Munich missing from airport catalog");
    const [details,cached,catalog]=await Promise.all([airportDetailsAsync(airport.id),readInfrastructure(airport),airportDetailsByIcaosAsync(labDestinationIcaos).catch(()=>({}))]);
    if(id!==token.current)return;
    if(!details?.runways?.length)throw Error("Munich runway catalog unavailable");
    const w=new Worker(new URL("./mainMapMunichDayWorker.js",import.meta.url),{type:"module"});dayWorker.current=w;
    runtime.current={mode:"day",pending:true,cursor:null,lastNow:latest.current.now,target:null};
    const fail=(message:string)=>{if(id!==token.current)return;w.terminate();dayWorker.current=null;runtime.current=null;setLoading(false);setMarkers([]);setReport(null);setError(message);};
    w.onerror=e=>fail(e.message||"Munich day worker failed");
    w.onmessage=({data:m})=>{if(id!==token.current||!runtime.current)return;if(!m.ok){fail(m.error);return;}const r=runtime.current;r.pending=false;r.cursor=m.cursor;r.target??=m.cursor;setMarkers(m.markers);setReport({...m.report,lagSeconds:Math.max(0,Math.floor((r.target-m.cursor)/1000))});setLoading(false);};
    w.postMessage({type:"init",airport,runways:details.runways,cached:cached.data,catalog,count,baseURL:new URL(import.meta.env.BASE_URL,document.baseURI).href});return;
   }
   const api=await import("./mainMapGhostStress.js");if(id!==token.current)return;
   const {profile,now}=latest.current,hub=profile?.homebase;
   const s=api.createGhostStress(flightEnvironment().ground[hub?.id],hub,count,now);
   runtime.current={api,s};setReport(api.ghostStressReport(s,now));
  }catch(e){if(id===token.current)setError(String(e));}finally{if(id===token.current&&!dayWorker.current)setLoading(false);}
 }
 useEffect(()=>{
  if(!report)return;
  const timer=window.setInterval(()=>{
   const r=runtime.current;if(!r)return;
   const {now,paused,visible,real}=latest.current;
   if(r.mode==="day"){
    const delta=now-r.lastNow;r.lastNow=now;
    if(!visible||paused||delta<0||delta>120000||r.cursor==null||report.done)return;
    r.target+=delta;
    if(!r.pending&&r.target-r.cursor>=1000){r.pending=true;dayWorker.current?.postMessage({type:"step",target:Math.floor(r.target/1000)*1000});}
    return;
   }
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
 },[!!report,report?.done]);
 return {mode,setMode,count,setCount,markers,report,error,loading,start,stop};
}
export function GhostStressPanel({test,close}:{test:ReturnType<typeof useMainMapGhostStress>;close:()=>void}){
 const r=test.report;
 return <div className="sim-clock-sheet" role="dialog" aria-label="Ghost traffic"><div className="compact-title"><strong>Ghost traffic test</strong><button aria-label="Close ghost traffic" onClick={close}>×</button></div><label>Test mode<select value={test.mode} disabled={test.loading||!!r} onChange={e=>test.setMode(e.target.value)}><option value="day">Munich · full 24h operations</option><option value="ground">Hub · taxiway stress</option></select></label><small>{test.mode==="day"?"Fictional 24h POE traffic day on the main map. Separate ATC world; real and ghost aircraft do not coordinate with each other. Remote airports use existing lab boundaries.":"Hub taxiways · ghosts yield to real ground traffic; real flights do not yield to ghosts."} No airline save or finance changes.</small><label>Aircraft count · {test.count}<input aria-label="Ghost aircraft count" type="range" min="1" max="100" step="1" value={test.count} onChange={e=>test.setCount(Number(e.target.value))}/></label><div style={{display:"flex",gap:8}}><button className="primary" disabled={test.loading} onClick={test.start}>{test.loading?"Preparing…":r?"Restart / apply":"Start ghost test"}</button><button disabled={!r&&!test.loading} onClick={test.stop}>Stop &amp; clear</button></div>{r&&<><strong>{r.active} visible / {r.requested} aircraft {r.mode==="day"?"· "+r.clock+" UTC":""}</strong>{r.mode==="day"?<small>Landings: {r.landings} · On-block: {r.completed} · Takeoffs: {r.departures} · Next departures: {r.turnarounds} · Holding: {r.holding} · Blocked: {r.blocked} · Runway intrusions: {r.runwayIntrusions}{r.done?" · Day completed":""}</small>:<small>Completed: {r.completed} · Yielded to real traffic: {r.yielded}</small>}<small>Worker/step batch: {r.lastMs.toFixed(1)} ms · Peak: {r.maxMs.toFixed(1)} ms · Backlog: {r.lagSeconds}s. Follows the game clock and pause.</small></>}{test.error&&<small role="alert">{test.error}</small>}</div>;
}
