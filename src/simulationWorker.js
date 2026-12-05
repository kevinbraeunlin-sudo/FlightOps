import {runSimulationJob,applyGroundDelta} from "./simulationJobs.js";
const ground=new Map();
self.onmessage=({data:m})=>{
 try{
  const environment=m.environment?{...m.environment,ground:applyGroundDelta(ground,m.delta)}:null;
  const start=performance.now(),value=runSimulationJob(m.job,environment);
  self.postMessage({id:m.id,ok:true,value,ms:performance.now()-start});
 }catch(e){self.postMessage({id:m.id,ok:false,error:e instanceof Error?e.message:String(e)});}
};
