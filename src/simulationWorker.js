import {registerWorkerGroundPackage} from "./airportGeometrySignature.js";
import {capturePerformance,measurePerformance} from "./performanceDiagnostics.js";
import {runSimulationJob,applyGroundDelta,bindNativeWorkerEnvironment} from "./simulationJobs.js";
import {encodeCheckpointResponse} from "./simulationRecordDelta.js";
const ground=new Map();
self.onmessage=({data:m})=>{
 try{
  const {value:result,timings}=capturePerformance(()=>{
   const environment=measurePerformance("worker-environment",()=>{
    if(!m.environment)return null;
    const packages=applyGroundDelta(ground,m.delta);
    for(const pack of Object.values(m.delta.patch))registerWorkerGroundPackage(pack);
    return bindNativeWorkerEnvironment({...m.environment,ground:packages});
   });
   const start=performance.now(),value=runSimulationJob(m.job,environment),ms=performance.now()-start;
   const reply=measurePerformance("worker-response-encode",()=>m.recordDelta===true?encodeCheckpointResponse(m.job,value):{value});
   return {...reply,ms};
  });
  self.postMessage({id:m.id,ok:true,...result,timings});
 }catch(e){self.postMessage({id:m.id,ok:false,error:e instanceof Error?e.message:String(e)});}
};
