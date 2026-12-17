import React,{useEffect,useMemo,useRef,useState} from 'react';
import {requestXpSource} from './xpSourceAcquisition.js';
import {readXpAirportAudit} from './xpAirportValidation.js';
import {xpAirportTestPreview,xpStandTestRows} from './xpAirportTestPreview.js';
import {getAircraft} from './aircraft.js';
export default function XpAirportTestPanel({airport}:{airport:any}){
 const [preview,setPreview]=useState<any>(null),[record,setRecord]=useState<any>(null),[status,setStatus]=useState(''),[error,setError]=useState(''),[running,setRunning]=useState(false),[model,setModel]=useState(''),[selected,setSelected]=useState('');
 const alive=useRef(true),lock=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const rows=useMemo(()=>preview?xpStandTestRows(preview,record,model):[],[preview,record,model]);
 const byId=useMemo(()=>new Map(rows.map((s:any)=>[s.id,s])),[rows]);
 const models=useMemo(()=>[...new Set<string>((record?.report.rows||[]).map((r:any)=>r.modelId))].sort((a,b)=>(getAircraft(a)?.name||a).localeCompare(getAircraft(b)?.name||b)),[record]);
 const stand:any=byId.get(selected)||preview?.stands.find((s:any)=>s.id===selected);
 async function run(){if(lock.current)return;lock.current=true;setRunning(true);setError('');setRecord(null);setStatus('Checking local source…');
  try{const result=await requestXpSource(airport,(message:string)=>{if(alive.current)setStatus(message);},(source:any)=>{if(!alive.current)return;try{setPreview(xpAirportTestPreview(source,airport));}catch(e){setError(String(e));}});
   if(result.status!=='staged')throw Error(result.reason||result.status);
   if(result.validation?.status!=='audited')throw Error(result.validation?.reason||'Airport audit incomplete');
   const report=await readXpAirportAudit(airport);if(report.sourceSha!==result.gitBlobSha)throw Error('Audit version mismatch; retry');
   if(alive.current){setRecord(report);setStatus('Local airport audit complete · live admission pending');}
  }catch(e){if(alive.current){setError(String(e));setStatus('Airport test needs attention');}}finally{lock.current=false;if(alive.current)setRunning(false);}}
 const color=(s:any)=>{const a:any=byId.get(s.id);return !a?'#96a5b6':a.blocked?'#f0ab54':a.passed?'#66d5b3':a.remoteArrival||a.remoteDeparture?'#7db7ed':'#96a5b6';};
 return <div className="homebase-summary"><div className="compact-title"><strong>X-Plane airport test</strong><button disabled={running} onClick={run}>{running?'Testing…':record?'Recheck':'Test airport'}</button></div><small>Uses the same on-device audit as route opening. No active airport data is replaced.</small>{status&&<small role="status" aria-live="polite">{status}</small>}{error&&<small role="alert" className="error">{error}</small>}
 {preview&&<><small>{preview.runways.length} runways · {preview.stands.length} stands · {preview.edges.length} taxi segments</small><svg role="img" aria-label="Read-only source layout" viewBox={preview.viewBox.join(' ')} style={{width:'100%',height:'auto',maxHeight:320,background:'#101c29',borderRadius:8}}>{preview.edges.map((e:any,i:number)=><line key={i} x1={e.from[0]} y1={e.from[1]} x2={e.to[0]} y2={e.to[1]} stroke="#bca16b" strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}{preview.runways.map((r:any)=><line key={r.name} x1={r.from[0]} y1={r.from[1]} x2={r.to[0]} y2={r.to[1]} stroke="#c1cad6" strokeWidth={r.width}/>)}{preview.stands.map((s:any)=><circle key={s.id} cx={s.point[0]} cy={s.point[1]} r={Math.max(preview.viewBox[2],preview.viewBox[3])*.007} fill={color(s)} stroke={selected===s.id?'white':'none'} strokeWidth={2} vectorEffect="non-scaling-stroke" onClick={()=>setSelected(s.id)}/>)}</svg>
 {record&&<><small>Green: local pushback passed · orange: at least one blocked combination · blue: sampled remote access · grey: no passing evidence.</small><label>Aircraft type<select value={model} onChange={e=>setModel(e.target.value)}><option value="">All types</option>{models.map(id=><option key={id} value={id}>{getAircraft(id)?.name||id}</option>)}</select></label></>}
 <label>Parking stand<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose a stand</option>{preview.stands.map((s:any)=><option key={s.id} value={s.id}>{s.name} · {s.code||'unknown'}</option>)}</select></label>{stand&&<><strong>{stand.name} · Code {stand.code||'unknown'}</strong>{record&&<><small>{stand.passed} local passes · {stand.blocked} blocked · {stand.excluded} incompatible · {stand.untested} untested</small>{stand.kind!=='gate'&&<small>Remote access: {stand.remoteArrival} arrival / {stand.remoteDeparture} departure samples</small>}{stand.reasons?.length>0&&<details><summary>Test findings</summary>{stand.reasons.map((r:string)=><small key={r}>{r}</small>)}</details>}</>}</>}</>}
 </div>;
}
