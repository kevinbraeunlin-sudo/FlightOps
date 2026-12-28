// Opt-in local gameplay evidence. Never changes the dispatcher or issues clearance.
const MIN=60000,MAX_EVENTS=5000,MAX_SAMPLES=3000,MAX_CHARS=1800000;
const text=v=>String(v??"").slice(0,240);
const finite=v=>Number.isFinite(v)?v:null;
const key=f=>f.routeId+":"+f.scheduled;
const round=v=>Number.isFinite(v)?Math.round(v*10)/10:null;
const code=a=>a?.icao||a?.ident||a?.iata||null;
const position=m=>({lat:finite(m.lat),lng:finite(m.lng),heading:round(m.heading),speedKt:round(m.groundSpeedKt),altitudeFt:round(m.altitudeFt),stand:m.standLabel??null,blocker:m.towBlockerRegistration??null,reason:text(m.towHoldReason??m.reason)});
export const TEST_RECORDER_KEY="flightops-test-recorder-v1";
export const RECORDING_DURATIONS=Object.freeze([0,15,30,60,120]);
export function newTestRecording({wall,gameAt,profileKey,version,engine,fleet=[],routes=[],durationMinutes=0}){
 if(!RECORDING_DURATIONS.includes(durationMinutes))throw Error("Invalid recording duration");
 if(engine!=="POE")throw Error("Gameplay recorder requires live POE operations");
 return {schema:1,active:true,startedWall:wall,startedGame:gameAt,profileKey,version,engine,durationMinutes,deadlineWall:durationMinutes?wall+durationMinutes*MIN:null,
 fleet:fleet.map(a=>({id:a.id,registration:a.registration,modelId:a.modelId})),
 routes:routes.map(r=>({id:r.id,number:r.flightNumber,origin:code(r.origin),destination:code(r.destination),departure:r.departure,days:r.days,enabled:r.enabled})),
 lastWall:null,lastCursor:null,lastObservedAt:null,endedWall:null,counts:{},dropped:{events:0,samples:0},events:[],samples:[],flights:{},markers:{},perf:{},lastError:"",gapCount:0};
}
function event(r,type,wall,at,detail={}){
 r.counts[type]=(r.counts[type]||0)+1;
 r.events.push({type,wall,at,...detail});
 if(r.events.length>MAX_EVENTS){r.events.splice(0,r.events.length-MAX_EVENTS);r.dropped.events++;}
}
export function recorderIssue(r,type,wall,at,message){
 if(!r?.active)return;
 const m=text(message);if(!m)return;
 if(r.lastError===type+":"+m)return;
 r.lastError=type+":"+m;event(r,type,wall,at,{message:m});
}
export function stopTestRecording(r,wall,reason="user"){
 if(!r?.active)return;
 r.active=false;r.endedWall=wall;event(r,"recording-stopped",wall,r.lastCursor,{reason});
}
function flightRow(f){
 const status=f.status??f.phase??"Unknown";
 return {routeId:f.routeId,number:f.number,scheduled:f.scheduled,aircraftId:f.aircraftId??null,origin:code(f.origin),destination:code(f.destination),status,reason:text(f.reason),departure:finite(f.departure),arrival:finite(f.arrival),actual:{OUT:finite(f.actual?.OUT),OFF:finite(f.actual?.OFF),ON:finite(f.actual?.ON),IN:finite(f.actual?.IN)},departureRunway:f.groundPreview?.tower?.plan?.ident??f.runwayPlan?.departure?.ident??null,arrivalRunway:f.groundPreview?.landing?.plan?.ident??f.runwayPlan?.arrival?.ident??null,departureStand:f.gates?.departure?.label??f.departureStand?.label??null,arrivalStand:f.gates?.arrival?.label??f.arrivalStand?.stand?.label??null};
}
export function recordingDeadlineReached(r,wall){return !!r?.active&&Number.isFinite(r.deadlineWall)&&wall>=r.deadlineWall;}
export function observeTestRecording(r,view,{wall,cursor,gameAt,profileKey,performance={},visible=true,error="",paused=false,revision=null,simulation=null,source=null,force=false}){
 if(!r?.active)return false;
 if(profileKey!==r.profileKey){stopTestRecording(r,wall,"airline changed");return true;}
 if(recordingDeadlineReached(r,wall)){stopTestRecording(r,wall,"duration reached");return true;}
 if(r.engine!=="POE"){stopTestRecording(r,wall,"legacy recording");return true;}
 if(!view?.active||view.poe!==true||!Number.isFinite(cursor))return false;
 const at=Number.isFinite(view.at)?Math.min(view.at,cursor):cursor;
 if(!force&&r.lastWall!==null&&wall-r.lastWall<15000&&Math.abs(cursor-r.lastCursor)<MIN&&error===r.observedError&&(!Number.isSafeInteger(revision)||revision===r.lastRevision))return false;
 const wallGap=r.lastWall===null?0:wall-r.lastWall,simGap=r.lastCursor===null?0:cursor-r.lastCursor;
 const gap=wallGap>60000||simGap>2*MIN||simGap<0;
 if(gap){r.gapCount++;event(r,"observation-gap",wall,at,{wallMs:wallGap,simulationMs:simGap,previousCursor:r.lastCursor});}
 r.lastWall=wall;r.lastCursor=cursor;r.lastObservedAt=at;r.observedError=error;r.lastRevision=revision;
 if(error)recorderIssue(r,"application-error",wall,at,error);else r.lastError="";
 for(const f of view.flights??[]){
  if(!Number.isFinite(f.scheduled))continue;
  const id=key(f),old=r.flights[id];
  // Include ongoing duties at recording start, but not unrelated historical flights.
  if(!old&&(f.scheduled>at+30*MIN||f.scheduled<r.startedGame&&(f.aircraftId==null||Number.isFinite(f.arrival)&&f.arrival<=r.startedGame)))continue;
  const row=flightRow(f);
  const signature=JSON.stringify(row);
  if(!old||old.signature!==signature){r.flights[id]={...row,signature,firstObservedAt:old?.firstObservedAt??at,lastObservedAt:at};event(r,"flight-state",wall,at,row);}
 }
 const occupied=new Map(),duplicates=[];
 for(const o of view.gateState?.occupied??[]){
  if(!o.stand?.id)continue;const k=o.airportId+":"+o.stand.id;
  if(occupied.has(k)&&occupied.get(k)!==o.aircraftId)duplicates.push({airportId:o.airportId,stand:o.stand.label??o.stand.id,aircraftIds:[occupied.get(k),o.aircraftId]});else occupied.set(k,o.aircraftId);
 }
 const dup=JSON.stringify(duplicates);
 if(duplicates.length&&dup!==r.duplicates)event(r,"duplicate-stand-observation",wall,at,{duplicates});r.duplicates=dup;
 const byMarker=new Set(),phases={},positions=[];let active=0;
 for(const m of view.markers??[]){
  const id=String(m.id),phase=text(m.phase||"Unknown");byMarker.add(id);phases[phase]=(phases[phase]||0)+1;
  const pos=position(m),parked=!!m.parked||/^(Parked|Turnaround|Departure prep|Arrival service)$/i.test(phase);
  positions.push({id,registration:m.registration??null,modelId:m.modelId??null,airportId:m.airportId??null,controller:m.controller??null,phase,airborne:!!m.airborne,parked,...pos});
  if(parked){delete r.markers[id];continue;}
  const old=r.markers[id],sig=JSON.stringify([phase,m.number,m.route,pos.stand,pos.blocker,pos.reason]);
  const invalid=pos.lat===null||pos.lng===null||pos.heading===null;
  if(invalid&&!old?.invalid)event(r,"invalid-marker-pose",wall,at,{id,registration:m.registration,phase,...pos});
  if(!old||old.signature!==sig)event(r,"aircraft-phase",wall,at,{id,registration:m.registration,modelId:m.modelId,number:m.number,route:m.route,phase,...pos});
  const ground=!m.airborne&&/taxi|pushback|holding|line.up|tow|ground issue/i.test(phase);
  const stationary=ground&&pos.speedKt!==null&&pos.speedKt<=.5&&!invalid;
  const moved=old?.lat==null||old?.lng==null||Math.hypot((pos.lat-old.lat)*111195,(pos.lng-old.lng)*111195*Math.cos(pos.lat*Math.PI/180))>3;
  const since=stationary?(gap||moved||old?.stationarySince==null?at:old.stationarySince):null;
  const alerted=stationary&&!gap&&!moved&&!!old?.alerted;
  const prolonged=since!==null&&at-since>=5*MIN;
  if(prolonged&&!alerted)event(r,"prolonged-ground-stop",wall,at,{id,registration:m.registration,number:m.number,route:m.route,phase,observedMs:at-since,...pos});
  if(old?.alerted&&!prolonged&&!gap)event(r,"ground-stop-ended",wall,at,{id,registration:m.registration,phase,...pos});
  r.markers[id]={signature:sig,invalid,stationarySince:since,alerted:prolonged,phase,registration:m.registration,...pos};
  active++;
 }
 for(const id of Object.keys(r.markers))if(!byMarker.has(id)){event(r,"active-marker-disappeared",wall,at,{id,previous:r.markers[id]});delete r.markers[id];}
 const missing=(view.tails??[]).filter(t=>t.stand?.position&&!byMarker.has(String(t.id))&&!/not delivered/i.test(t.status??"")).map(t=>({id:t.id,registration:t.aircraft?.registration,status:t.status,stand:t.stand?.label}));
 const msig=JSON.stringify(missing);if(missing.length&&msig!==r.missing)event(r,"expected-marker-missing",wall,at,{aircraft:missing});r.missing=msig;
 for(const [name,p] of Object.entries(performance)){if(!Number.isFinite(p?.max))continue;const prior=r.perf[name]??{max:0,maxP95:0,windows:0};r.perf[name]={max:Math.max(prior.max,p.max),maxP95:Math.max(prior.maxP95,p.p95??0),windows:prior.windows+1};}
 r.samples.push({wall,gameAt,cursor,at,revision,source,simulation,positions,visible,paused,catchingUp:!!view.catchingUp,rewound:!!view.rewound,lagMs:Math.max(0,gameAt-cursor),markers:byMarker.size,active,airborne:(view.markers??[]).filter(m=>m.airborne).length,phases,duplicateStands:duplicates.length,missingMarkers:missing.length,performance});
 if(r.samples.length>MAX_SAMPLES){r.samples.shift();r.dropped.samples++;}
 return true;
}
export function compactTestRecording(r){
 // Stay below typical localStorage quotas. Never silently discard evidence:
 // preserve totals and latest flight states, and count removed detail.
 let json=JSON.stringify(r);
 while(json.length>MAX_CHARS&&(r.samples.length>1||r.events.length>1)){
  if(r.samples.length>1&&r.samples.length>=r.events.length/3){const n=Math.min(100,r.samples.length-1);r.samples.splice(0,n);r.dropped.samples+=n;}
  else{const n=Math.min(100,r.events.length-1);r.events.splice(0,n);r.dropped.events+=n;}
  json=JSON.stringify(r);
 }
 return json;
}
export function mergeTestPerformance(r,measurements){
 if(!r)return;
 r.perfExact??={};
 for(const [name,v] of Object.entries(measurements)){
  const p=r.perfExact[name]??{count:0,sum:0,max:0,over50:0,over100:0,over250:0,over1000:0};
  for(const k of ["count","sum","over50","over100","over250","over1000"])p[k]+=v[k]??0;
  p.max=Math.max(p.max,v.max??0);
  r.perfExact[name]=p;
 }
}
export function testRecordingReport(r){
 const {flights,markers,lastError,observedError,duplicates,missing,...rest}=r;
 const rows=Object.values(flights).map(({signature,...f})=>f),statusCounts={};
 for(const f of rows)statusCounts[f.status]=(statusCounts[f.status]||0)+1;
 return {...rest,format:"flightops-gameplay-report",notes:["Local committed gameplay checkpoint observations, not proof of continuous collision-free movement. The recorder does not create simulated traffic or advance time.","Legacy departure/arrival fields are committed simulated times; POE actual fields are authoritative OOOI events.","Observation gaps cannot establish what occurred between samples.","Missing map-marker data does not prove a graphical rendering failure.","Performance p95 values are rolling-window measurements; perfExact contains cumulative counts, maxima and threshold exceedances from instrumented timings while recording. No frames are measured while the map is not visible."],summary:{distinctFlights:rows.length,statusCounts},flights:rows,activeMarkers:markers};
}
