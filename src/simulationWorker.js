import {runSimulationJob,applyGroundDelta,bindNativeWorkerEnvironment} from "./simulationJobs.js";
import {encodeCheckpointResponse} from "./simulationRecordDelta.js";
const ground=new Map();
self.onmessage=({data:m})=>{
 try{
  const environment=m.environment?bindNativeWorkerEnvironment({...m.environment,ground:applyGroundDelta(ground,m.delta)}):null;
  const start=performance.now(),value=runSimulationJob(m.job,environment);
  const ms=performance.now()-start;
  const reply=m.recordDelta===true?encodeCheckpointResponse(m.job,value):{value};
  self.postMessage({id:m.id,ok:true,...reply,ms});
 }catch(e){self.postMessage({id:m.id,ok:false,error:e instanceof Error?e.message:String(e)});}
};
