import React from "react";
import {formatCatchupDuration} from "./catchupProgress.js";

export default function CatchupStatus({progress}:{progress:any}){
 if(!progress)return null;
 const {cursor,remainingMs,percent,speed,etaMs,phase,retryMs}=progress;
 const stamp=new Date(cursor).toISOString().slice(0,16).replace("T"," ")+" UTC";
 const phaseLabel=phase==="retry-wait"?"Retry in "+formatCatchupDuration(retryMs,{seconds:true}):phase==="retrying"?"Retrying synchronization":phase==="working"?"Processing next checkpoint":"Waiting for next checkpoint";
 return <div className="catchup-progress" role="status" aria-label="Simulation catch-up">
  <strong>Syncing operations · {formatCatchupDuration(remainingMs)} behind</strong>
  <small>Saved through {stamp}</small>
  {percent!==null&&<div className="catchup-meter"><progress value={percent} max={100} aria-label="Catch-up progress since synchronization started"/><small>{percent}%</small></div>}
  <small>{speed===null?phaseLabel:`${speed.toFixed(1)} sim min/s · ${etaMs===null?"Not gaining time":"ETA "+formatCatchupDuration(etaMs,{seconds:true})}`}</small>
 </div>;
}
