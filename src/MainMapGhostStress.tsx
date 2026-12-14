import React,{useEffect,useRef,useState} from "react";
import {flightEnvironment} from "./flightEnvironment.js";
import {searchAirportsAsync,airportDetailsAsync} from "./airportClient.js";
import {readInfrastructure} from "./infrastructureClient.js";
import {createMunichTestClock,munichTestTarget,setMunichTestClock,readMunichTestRecipe,MUNICH_TEST_RATES} from "./munichTestClock.js";
import {DAY_START,DAY_END} from "./airportLabScenario.js";
const RECIPE_KEY="flightops:munich-local-test:v15";
const clockText=(at:number)=>at>=DAY_END?"24:00:00":new Date(at).toISOString().slice(11,19);
// Deliberately lazy: no ground-stress module or new saved fields at startup.
export function useMainMapGhostStress(profile:any,real:any[],now:number,paused:boolean,visible:boolean){
 const [testRate,setTestRate]=useState(10),[testRunning,setTestRunning]=useState(false);
 const [mode,setMode]=useState("day"),[count,setCount]=useState(20),[markers,setMarkers]=useState<any[]>([]),[report,setReport]=useState<any>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const runtime=useRef<any>(null),dayWorker=useRef<Worker|null>(null),token=useRef(0),latest=useRef({profile,real,now,paused,visible});latest.current={profile,real,now,paused,visible};
 const owner=profile?.createdAt+":"+profile?.homebase?.id;
 const store=(r:any)=>{try{localStorage.setItem(RECIPE_KEY,JSON.stringify({version:1,owner,count:r.count,clock:r.clock}));}catch{/* optional restore recipe; active session still works */}};
 const clearRecipe=()=>{try{localStorage.removeItem(RECIPE_KEY);}catch{}};
 const stop=()=>{clearRecipe();token.current++;dayWorker.current?.terminate();dayWorker.current=null;runtime.current=null;setMarkers([]);setReport(null);setLoading(false);setError("");setTestRunning(false);};
 useEffect(()=>{let saved=null;try{saved=readMunichTestRecipe(localStorage.getItem(RECIPE_KEY),owner);}catch{}if(saved&&profile?.homebase){setMode("day");setCount(saved.count);setTestRate(saved.clock.rate);void start("day",saved.count,saved.clock);}else stop();
 return()=>{token.current++;dayWorker.current?.terminate();dayWorker.current=null;runtime.current=null;};},[owner]);
 async function start(selectedMode=mode,selectedCount=count,savedClock:any=null){
  if(!savedClock)clearRecipe();
  setTestRunning(false);
  const id=++token.current;dayWorker.current?.terminate();dayWorker.current=null;runtime.current=null;setMarkers([]);setReport(null);setLoading(true);setError("");
  try{
   if(selectedMode==="day"){
    const result=await searchAirportsAsync("EDDM",{},10),airport=result.airports.find((a:any)=>a.icao==="EDDM"||a.ident==="EDDM");
    if(!airport)throw Error("Munich missing from airport catalog");
    const [details,cached]=await Promise.all([airportDetailsAsync(airport.id),readInfrastructure(airport)]);
    if(id!==token.current)return;
    if(!details?.runways?.length)throw Error("Munich runway catalog unavailable");
    const w=new Worker(new URL("./mainMapMunichDayWorker.js",import.meta.url),{type:"module"});dayWorker.current=w;
    runtime.current={mode:"day",pending:true,cursor:null,count:selectedCount,clock:savedClock,rate:savedClock?.rate??testRate};
    const fail=(message:string)=>{if(id!==token.current)return;w.terminate();dayWorker.current=null;runtime.current=null;setLoading(false);setMarkers([]);setReport(null);setTestRunning(false);setError(message);};
    w.onerror=e=>fail(e.message||"Munich day worker failed");
    w.onmessage=({data:m})=>{if(id!==token.current||!runtime.current)return;if(!m.ok){fail(m.error);return;}const r=runtime.current;r.pending=false;r.cursor=m.cursor;if(!r.clock){r.clock=createMunichTestClock(Date.now(),r.rate);store(r);}const target=munichTestTarget(r.clock,Date.now());setTestRunning(r.clock.running&&target<DAY_END);setMarkers(m.markers);setReport({...m.report,targetClock:clockText(target),lagSeconds:Math.floor(Math.abs(target-m.cursor)/1000),seeking:target<m.cursor});setLoading(false);};
    w.postMessage({type:"init",airport,runways:details.runways,cached:cached.data,count:selectedCount,baseURL:new URL(import.meta.env.BASE_URL,document.baseURI).href});return;
   }
   const api=await import("./mainMapGhostStress.js");if(id!==token.current)return;
   const {profile,now}=latest.current,hub=profile?.homebase;
   const s=api.createGhostStress(flightEnvironment().ground[hub?.id],hub,selectedCount,now);
   runtime.current={api,s};setReport(api.ghostStressReport(s,now));
  }catch(e){if(id===token.current)setError(String(e));}finally{if(id===token.current&&!dayWorker.current)setLoading(false);}
 }
 useEffect(()=>{
  const timer=window.setInterval(()=>{
   const r=runtime.current;if(!r)return;
   const {now,paused,visible,real}=latest.current;
   if(r.mode==="day"){
    if(!r.clock||r.cursor==null)return;
    const target=Math.floor(munichTestTarget(r.clock,Date.now())/1000)*1000;
    if(!r.pending&&target!==r.cursor){r.pending=true;dayWorker.current?.postMessage({type:"step",target});}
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
 },[]);
 const changeTestClock=(patch:any)=>{const r=runtime.current;if(r?.mode!=="day"||!r.clock)return;r.clock=setMunichTestClock(r.clock,Date.now(),patch);store(r);setTestRate(r.clock.rate);setTestRunning(r.clock.running&&munichTestTarget(r.clock,Date.now())<DAY_END);setReport((old:any)=>old?{...old,targetClock:clockText(munichTestTarget(r.clock,Date.now())),seeking:munichTestTarget(r.clock,Date.now())<r.cursor}:old);};
 return {mode,setMode,count,setCount,markers,report,error,loading,start:()=>start(),stop,testRate,testRunning,changeTestClock};
}
export function GhostStressPanel({test,close}:{test:ReturnType<typeof useMainMapGhostStress>;close:()=>void}){
 const r=test.report;
 return <div className="sim-clock-sheet" role="dialog" aria-label="Ghost traffic"><div className="compact-title"><strong>Ghost traffic test</strong><button aria-label="Close ghost traffic" onClick={close}>×</button></div><label>Test mode<select value={test.mode} disabled={test.loading||!!r} onChange={e=>test.setMode(e.target.value)}><option value="day">Munich · full 24h operations</option><option value="ground">Hub · taxiway stress</option></select></label><small>{test.mode==="day"?"Local continuous arrivals, turnaround and departures. Ghosts enter at 12 NM final and leave at the 10 NM outbound boundary. Only Munich infrastructure is needed. Separate ATC world; real and ghost aircraft do not coordinate.":"Hub taxiways · ghosts yield to real ground traffic; real flights do not yield to ghosts."} No airline save or finance changes.</small><label>Aircraft count · {test.count}<input aria-label="Ghost aircraft count" type="range" min="1" max="100" step="1" value={test.count} onChange={e=>test.setCount(Number(e.target.value))}/></label><div style={{display:"flex",gap:8}}><button className="primary" disabled={test.loading} onClick={test.start}>{test.loading?"Preparing…":r?"Restart / apply":"Start ghost test"}</button><button disabled={!r&&!test.loading} onClick={test.stop}>Stop &amp; clear</button></div>{r&&<><strong>{r.active} visible / {r.requested} aircraft {r.mode==="day"?"· "+r.clock+" UTC":""}</strong>{r.mode==="day"?<><small style={{display:"block"}}>{r.moving} moving / airborne · {r.live}/{r.requested} active pool · Target {r.targetClock} UTC</small><small style={{display:"block"}}>Spawned: {r.spawned} · Incoming: {r.arrivalSpawns} · Despawned: {r.despawned}</small>{r.wait&&<small style={{display:"block"}}>Injection waiting: {r.wait}</small>}<div className="traffic-lab-controls"><button onClick={()=>test.changeTestClock({running:!test.testRunning})}>{test.testRunning?"Pause test":"Play test"}</button><select aria-label="Ghost test speed" value={test.testRate} onChange={e=>test.changeTestClock({rate:Number(e.target.value)})}>{MUNICH_TEST_RATES.map(n=><option key={n} value={n}>{n}×</option>)}</select><button onClick={()=>test.changeTestClock({delta:-3600000})}>−1 h</button><button onClick={()=>test.changeTestClock({delta:3600000})}>+1 h</button></div><small style={{display:"block"}}>{r.seeking?"Restoring earlier checkpoint and replaying. ":""}Independent clock. Catches up elapsed time on resume; reload reconstructs the test.</small><small style={{display:"block"}}>Landings: {r.landings} · On-block: {r.completed} · Takeoffs: {r.departures} · Next departures: {r.turnarounds} · Holding: {r.holding} · Blocked: {r.blocked} · Runway intrusions: {r.runwayIntrusions}{r.done&&!r.seeking?" · Day completed":""}</small></>:<small>Completed: {r.completed} · Yielded to real traffic: {r.yielded}</small>}<small style={{display:"block"}}>Worker/step batch: {r.lastMs.toFixed(1)} ms · Peak: {r.maxMs.toFixed(1)} ms · {r.seeking?"Replay distance":"Backlog"}: {r.lagSeconds}s. {r.mode==="day"?"Test clock only.":"Follows the game clock and pause."}</small></>}{test.error&&<small role="alert">{test.error}</small>}</div>;
}
