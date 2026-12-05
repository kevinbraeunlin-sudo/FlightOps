// A bounded latest-wins queue. Active work is never interrupted by a new clock tick.
export function createSimulationQueue(limit=4){
 const jobs=[];
 return {
  add(job){
   const old=jobs.findIndex(x=>x.key===job.key);
   if(old>=0){const [removed]=jobs.splice(old,1);removed.reject(Error("Simulation request superseded"));}
   if(jobs.length>=limit){job.reject(Error("Simulation queue full"));return;}
   jobs.push(job);
  },
  take(){if(!jobs.length)return null;let best=0;for(let i=1;i<jobs.length;i++)if(jobs[i].priority>jobs[best].priority)best=i;return jobs.splice(best,1)[0];},
  size(){return jobs.length;}
 };
}
