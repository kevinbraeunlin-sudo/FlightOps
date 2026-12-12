import React,{useEffect,useRef,useState} from "react";
import {newTestRecording,observeTestRecording,stopTestRecording,recorderIssue,compactTestRecording,testRecordingReport,mergeTestPerformance,TEST_RECORDER_KEY} from "./testRecorder.js";
import {performanceDiagnostics,setTestPerformanceCapture,takeTestPerformance} from "./performanceDiagnostics.js";
function read(){try{const v=JSON.parse(localStorage.getItem(TEST_RECORDER_KEY)||"null");return v?.schema===1&&Array.isArray(v.events)&&Array.isArray(v.samples)&&v.flights&&v.markers?v:null;}catch{return null;}}
export function useTestRecorder(state:any,view:any,gameAt:number,wall:number,error:string,version:string){
 const report=useRef<any>(undefined);if(report.current===undefined)report.current=read();
 const [,redraw]=useState(0),[storageError,setStorageError]=useState(""),lastSave=useRef(0),wake=useRef<any>(null);
 const profile=state?.airlineProfile,profileKey=profile?profile.airlineIcao+":"+profile.createdAt:"";
 const cursor=state?.poeOperations?.lifecycle?.cursor??profile?.dispatch?.cursor;
 const persist=()=>{const r=report.current;if(!r)return;mergeTestPerformance(r,takeTestPerformance());try{localStorage.setItem(TEST_RECORDER_KEY,compactTestRecording(r));lastSave.current=Date.now();setStorageError("");}catch(e){setStorageError("Recording not saved: "+String(e));}};
 const keepAwake=async()=>{if(!report.current?.active||document.visibilityState!=="visible"||wake.current||!(navigator as any).wakeLock)return;try{const lock=await (navigator as any).wakeLock.request("screen");if(!report.current?.active){void lock.release();return;}wake.current=lock;lock.addEventListener("release",()=>{if(wake.current===lock)wake.current=null;});}catch{/* OS may refuse; report cannot assume background execution */}};
 useEffect(()=>{
  const flush=()=>{if(report.current?.active){persist();if(document.visibilityState==="visible")void keepAwake();}};
  const onError=(e:ErrorEvent)=>{recorderIssue(report.current,"browser-error",Date.now(),report.current?.lastCursor,e.message);};
  const onReject=(e:PromiseRejectionEvent)=>{recorderIssue(report.current,"unhandled-rejection",Date.now(),report.current?.lastCursor,String(e.reason));};
  document.addEventListener("visibilitychange",flush);window.addEventListener("pagehide",flush);window.addEventListener("error",onError);window.addEventListener("unhandledrejection",onReject);
  if(report.current?.active){setTestPerformanceCapture(true);void keepAwake();}
  return()=>{setTestPerformanceCapture(false);document.removeEventListener("visibilitychange",flush);window.removeEventListener("pagehide",flush);window.removeEventListener("error",onError);window.removeEventListener("unhandledrejection",onReject);};
 },[]);
 const sample=(atWall:number)=>{const r=report.current;if(!r?.active)return false;if(r.profileKey===profileKey&&r.lastWall!==null&&atWall-r.lastWall<15000&&Math.abs(cursor-r.lastCursor)<60000&&error===r.observedError)return false;return observeTestRecording(r,view,{wall:atWall,cursor,gameAt,profileKey,performance:performanceDiagnostics(),visible:document.visibilityState==="visible",error,paused:!!state?.paused});};
 useEffect(()=>{if(!state||!report.current?.active)return;const changed=sample(wall);if(changed&&(!report.current.active||wall-lastSave.current>=30000)){persist();if(!report.current.active)setTestPerformanceCapture(false);}},[state,view,gameAt,wall,error]);
 return {report:report.current,storageError,ready:!!profile&&!!view?.active&&Number.isFinite(cursor),
 start:()=>{if(report.current&&!confirm("Replace the previous local test report? Export it first if needed."))return;report.current=newTestRecording({wall:Date.now(),gameAt:cursor,profileKey,version,engine:state.poeMode?"POE":"legacy",fleet:profile.fleet,routes:profile.routes});setTestPerformanceCapture(true);sample(Date.now());persist();void keepAwake();redraw(v=>v+1);},
 stop:()=>{stopTestRecording(report.current,Date.now());persist();setTestPerformanceCapture(false);if(wake.current){void wake.current.release();wake.current=null;}redraw(v=>v+1);},
 download:()=>{const r=report.current;if(!r)return;persist();const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(testRecordingReport(r),null,2)],{type:"application/json"}));a.href=url;a.download="flightops-test-report-"+new Date(r.startedWall).toISOString().slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
 };
}
export function TestRecorderPanel({recorder}:{recorder:any}){
 const r=recorder.report;return <section><h3>Automatic test recorder</h3><p>{r?.active?"Recording locally":r?"Recording stopped":"Not recording"}</p><small>Records observed flight states, ground holds, marker data, stand conflicts, simulation lag and performance. A suspended or closed browser cannot keep observing. Screen wake lock is requested where available.</small>{r&&<><small>Started: {new Date(r.startedWall).toISOString()} · {r.engine} · {r.version}</small><small>{Object.keys(r.flights).length} duties · {r.samples.length} samples · {r.events.length} events · {r.gapCount} observation gaps</small><small>Prolonged ground stops: {r.counts["prolonged-ground-stop"]||0} · omitted older detail: {r.dropped.events+r.dropped.samples}</small></>}{recorder.storageError&&<p role="alert">{recorder.storageError}. Export before closing.</p>}<div className="button-row">{r?.active?<button onClick={recorder.stop}>Stop recording</button>:<button className="primary" disabled={!recorder.ready} onClick={recorder.start}>Start recording</button>}<button disabled={!r} onClick={recorder.download}>Download test report</button></div><small>Local only; no automatic upload. Export the JSON after your test.</small></section>;
}
