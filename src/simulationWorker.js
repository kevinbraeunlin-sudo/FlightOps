import {capturePerformance,measurePerformance} from "./performanceDiagnostics.js";
import {runSimulationJob,applyGroundDelta,bindNativeWorkerEnvironment} from "./simulationJobs.js";
import {encodeCheckpointResponse} from "./simulationRecordDelta.js";
const ground=new Map();
self.onmessage=({data:m})=>{
 try{
  const {value:result,timings}=capturePerformance(()=>{
   const environment=measurePerformance("worker-environment",()=>m.environment?bindNativeWorkerEnvironment({...m.environment,ground:applyGroundDelta(ground,m.delta)}):null);
   const start=performance.now(),value=runSimulationJob(m.job,environment),ms=performance.now()-start;
   const reply=measurePerformance("worker-response-encode",()=>m.recordDelta===true?encodeCheckpointResponse(m.job,value):{value});
   return {...reply,ms};
  });
  self.postMessage({id:m.id,ok:true,...result,timings});
 }catch(e){self.postMessage({id:m.id,ok:false,error:e instanceof Error?e.message:String(e)});}
};
