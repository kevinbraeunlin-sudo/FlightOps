// A bounded latest-wins queue. Active work is never interrupted by a new clock tick.
export function createSimulationQueue(limit=4){
 const jobs=[];
 return {
  add(job){
   const old=jobs.findIndex(x=>x.key===job.key);
   if(old>=0){const [removed]=jobs.splice(old,1);removed.reject(Error("Simulation request superseded"));}
   if(jobs.length>=limit){
    // A queued forecast must never crowd out a higher-priority checkpoint/edit.
    // Evict the newest of the lowest-priority jobs; preserve FIFO among peers.
    let lowest=0;for(let i=1;i<jobs.length;i++)if(jobs[i].priority<=jobs[lowest].priority)lowest=i;
    if(job.priority<=jobs[lowest].priority){job.reject(Error("Simulation queue full"));return;}
    const [removed]=jobs.splice(lowest,1);removed.reject(Error("Simulation request superseded by higher priority work"));
   }
   jobs.push(job);
  },
  take(){if(!jobs.length)return null;let best=0;for(let i=1;i<jobs.length;i++)if(jobs[i].priority>jobs[best].priority)best=i;return jobs.splice(best,1)[0];},
  size(){return jobs.length;}
 };
}
