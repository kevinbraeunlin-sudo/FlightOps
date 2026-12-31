// External Chromium diagnostics for the normal player UI, never bundled in FlightOps.
// Timestamps in the trace and CPU sample durations are microseconds.
import fs from "node:fs";
import {gzipSync} from "node:zlib";
import path from "node:path";

export function summarizeMapTrace(trace){
 const events=trace.traceEvents??[];
 const names=new Map(events.filter(e=>e.ph==="M"&&e.name==="thread_name").map(e=>[e.pid+":"+e.tid,e.args?.name]));
 const main=events.filter(e=>e.ph==="X"&&Number.isFinite(e.dur)&&names.get(e.pid+":"+e.tid)==="CrRendererMain");
 const tasks=main.filter(e=>/RunTask|ThreadControllerImpl::RunTask/.test(e.name)&&e.dur>=50000).sort((a,b)=>b.dur-a.dur).slice(0,12);
 const describe=e=>({name:e.name,category:e.cat,pid:e.pid,tid:e.tid,startUs:e.ts,durationMs:e.dur/1000,...(e.args?.data?.url?{url:e.args.data.url,line:e.args.data.lineNumber,column:e.args.data.columnNumber}:{})});
 const nested=tasks.map(t=>({...describe(t),longestChildren:main.filter(e=>e.pid===t.pid&&e.tid===t.tid&&e!==t&&e.ts>=t.ts&&e.ts+e.dur<=t.ts+t.dur&&e.dur>=10000).sort((a,b)=>b.dur-a.dur).slice(0,12).map(describe)}));
 const graphics=events.filter(e=>e.ph==="X"&&Number.isFinite(e.dur)&&e.dur>=50000&&/^(?:gpu|viz|cc)(?:,|$)|(?:^|,)(?:gpu|viz|cc)(?:,|$)/.test(e.cat??"")).sort((a,b)=>b.dur-a.dur).slice(0,20).map(e=>({...describe(e),thread:names.get(e.pid+":"+e.tid)??null}));
 const marks=events.filter(e=>e.name?.startsWith("flightops-profile-")).map(e=>({name:e.name,ts:e.ts,pid:e.pid,tid:e.tid}));
 return {eventCount:events.length,rendererLongTasks:nested,graphicsLongEvents:graphics,marks};
}
export function summarizeCpuProfile(profile,sourceContext=()=>undefined){
 const nodes=new Map(profile.nodes.map(n=>[n.id,n])),parents=new Map();
 for(const n of profile.nodes)for(const child of n.children??[])parents.set(child,n.id);
 const totals=new Map();
 for(const [i,id] of (profile.samples??[]).entries())totals.set(id,(totals.get(id)??0)+(profile.timeDeltas?.[i]??0));
 const frame=n=>{const f=n?.callFrame??{},context=sourceContext(f);return {function:f.functionName||"(anonymous)",url:f.url??"",line:f.lineNumber,column:f.columnNumber,...(context?{generatedContext:context}:{})};};
 const top=[...totals].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([id,us])=>{
  const stack=[];let p=id;
  while(p!==undefined&&stack.length<10){stack.push(frame(nodes.get(p)));p=parents.get(p);}
  return {sampledMs:us/1000,stack};
 });
 return {durationMs:(profile.endTime-profile.startTime)/1000,samples:profile.samples?.length??0,top};
}

// Vite's normal build is minified. Preserve a small excerpt at the actual
// generated source coordinate; do not change the production bundle or cache.
function localSourceContext(){
 const files=new Map();
 return f=>{
  try{
   const url=new URL(f.url);if(url.hostname!=="127.0.0.1"||!url.pathname.includes("/assets/")||!Number.isInteger(f.lineNumber)||!Number.isInteger(f.columnNumber))return;
   const name=path.basename(url.pathname);
   if(!files.has(name))files.set(name,fs.readFileSync(path.join("dist","assets",name),"utf8").split("\n"));
   const line=files.get(name)[f.lineNumber];if(line===undefined)return;
   return line.slice(Math.max(0,f.columnNumber-100),f.columnNumber+140);
  }catch{return undefined;}
 };
}
function deadline(p,ms=15000){
 let timer;
 return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Diagnostic command timed out")),ms);})]).finally(()=>clearTimeout(timer));
}

// Best effort diagnostics, bounded in wall time. A profiling failure must
// not change the normal scheduler, commit, flight assertions or save.
export async function beginPlayerMapProfile(page,dir,{maxMs=45000}={}){
 let session,traceStarted=false,cpuStarted=false,traceComplete,timer,stopping;
 const errors=[],result={status:"running",scope:"normal-player-clock-and-first-map-checkpoint",maxMs};
 const write=()=>fs.writeFileSync(dir+"/player-map-start-profile.json",JSON.stringify({...result,errors},null,2));
 const mark=async name=>{try{await deadline(page.evaluate(n=>performance.mark(n),"flightops-profile-"+name),15000);}catch(e){errors.push("mark: "+String(e));}};
 const stop=reason=>{
  if(stopping)return stopping;
  clearTimeout(timer);
  stopping=(async()=>{
   result.stopReason=reason;
   if(cpuStarted){try{const {profile}=await deadline(session.send("Profiler.stop"));result.cpu=summarizeCpuProfile(profile,localSourceContext());fs.writeFileSync(dir+"/player-map-start.cpuprofile.gz",gzipSync(JSON.stringify(profile)));}catch(e){errors.push("CPU stop: "+String(e));}}
   if(traceStarted){
    try{
     await deadline(session.send("Tracing.end"));
     const complete=await deadline(traceComplete);const stream=complete.stream;
     if(!stream)throw Error("Chromium returned no trace stream");
     const chunks=[];let eof=false,size=0;
     try{while(!eof){const r=await deadline(session.send("IO.read",{handle:stream,size:1048576}));const chunk=Buffer.from(r.data,r.base64Encoded?"base64":"utf8");size+=chunk.length;if(size>64*1024*1024)throw Error("Diagnostic trace exceeded 64 MiB limit");chunks.push(chunk);eof=r.eof;}}
     finally{await deadline(session.send("IO.close",{handle:stream})).catch(()=>{});}
     const raw=Buffer.concat(chunks);result.trace=summarizeMapTrace(JSON.parse(raw.toString("utf8")));
     result.traceDataLoss=complete.dataLossOccurred===true;
     fs.writeFileSync(dir+"/player-map-start.trace.json.gz",gzipSync(raw));
    }catch(e){errors.push("trace stop: "+String(e));}
   }
   if(session)await deadline(session.detach(),5000).catch(()=>{});
   result.status=result.cpu&&result.trace?"completed":result.cpu||result.trace?"partial":"unavailable";
   write();return result;
  })();
  return stopping;
 };
 try{
  session=await deadline(page.context().newCDPSession(page));
  await deadline(session.send("Profiler.enable"));
  await deadline(session.send("Profiler.setSamplingInterval",{interval:1000}));
  await deadline(session.send("Profiler.start"));cpuStarted=true;
  traceComplete=new Promise(resolve=>session.once("Tracing.tracingComplete",resolve));
  await deadline(session.send("Tracing.start",{categories:"toplevel,devtools.timeline,blink.user_timing,cc,viz,gpu",options:"record-until-full",transferMode:"ReturnAsStream"}));traceStarted=true;
 }catch(e){errors.push("profile start: "+String(e));}
 timer=setTimeout(()=>{void stop("wall-time-limit").catch(e=>console.warn("Map profile:",String(e)));},maxMs);
 await mark("clock-before");
 return {mark,stop};
}
