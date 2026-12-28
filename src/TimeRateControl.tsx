import React from "react";
import {TIME_RATES} from "./clock.js";
export default function TimeRateControl({rate,paused,busy,change,onPause}:{rate:number;paused:boolean;busy:boolean;change:(r:number)=>void;onPause?:()=>void}){
 return <div className="sim-rate-control"><div className="compact-title"><strong>Simulation speed</strong><small>{paused?"Paused":rate+"×"}</small></div><div className="sim-rate-buttons">{TIME_RATES.map(r=><button key={r} className={rate===r?"primary":""} aria-pressed={rate===r} disabled={busy} onClick={()=>change(r)}>{r}×</button>)}{onPause&&<button className="sim-pause" aria-label={paused?"Resume simulation":"Pause simulation"} disabled={busy} onClick={onPause}>{paused?"▶":"Ⅱ"}</button>}</div>{rate>1&&<small>Simulation speed stays active until changed, including elapsed time while the app is closed.</small>}</div>;
}
