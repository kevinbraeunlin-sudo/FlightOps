// Bounded local-only diagnostic side channel. Never part of a save or write lease.
import {recordPerformance} from "./performanceDiagnostics.js";

// Window and worker performance.now() have different zero points.
export function storageClockStamp(now=performance.now(),origin=performance.timeOrigin){
 return origin+now;
}
export function storageTransitMs(start,end){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return undefined;
 return end-start;
}
const metrics={totalMs:"storage-roundtrip",readyMs:"storage-ready-wait",workerConstructMs:"storage-worker-construct",startupToReadySignalMs:"storage-startup-to-ready-signal",readySignalTransitMs:"storage-ready-signal-transit",requestPostMs:"storage-request-post",requestTransitMs:"storage-request-transit",workerMs:"storage-worker",replyTransitMs:"storage-reply-transit",localMs:"storage-local"};
let last=null,slowest=null,attempts=0,committed=0;
export function recordCheckpointStorageTiming(timing){
 const sample={expectedRevision:timing.expectedRevision,coldStart:timing.coldStart,mode:timing.mode,outcome:timing.outcome};
 if(Number.isSafeInteger(timing.committedRevision))sample.committedRevision=timing.committedRevision;
 for(const [key,name] of Object.entries(metrics)){
  const ms=timing[key];if(!Number.isFinite(ms)||ms<0)continue;
  sample[key]=ms;recordPerformance(name,ms);
 }
 if(sample.coldStart&&sample.readyMs!==undefined)recordPerformance("storage-cold-ready-wait",sample.readyMs);
 attempts++;if(sample.outcome==="committed")committed++;
 last=sample;
 if(!slowest||sample.totalMs>slowest.totalMs)slowest=sample;
}
export function checkpointStorageDiagnostics(){
 return {schema:1,attempts,committed,last:last?{...last}:null,slowest:slowest?{...slowest}:null};
}
