// Read-only session observations of *committed* POE checkpoints.
// Never advances the clock, writes a save or estimates from worker slices.
export const CATCHUP_VISIBLE_MS=60000;
const WINDOW=4, MIN_SAMPLES=2, STALE_MS=12000;
const finite=Number.isFinite;
const valid=p=>p&&Number.isSafeInteger(p.revision)&&finite(p.cursor)&&finite(p.target)&&finite(p.wall);
const lag=p=>Math.max(0,p.target-p.cursor);
export function beginCatchup(previous,point){
 if(!valid(point)||lag(point)<CATCHUP_VISIBLE_MS)return null;
 if(previous?.last.revision===point.revision&&previous.last.cursor===point.cursor&&point.wall>=previous.last.wall)return previous;
 return {firstCursor:point.cursor,last:point,samples:[]};
}
// Caller invokes this only after the revision-bound storage commit resolves.
export function committedCatchup(previous,point){
 if(!previous||!valid(point))return null;
 const last=previous.last,elapsed=point.wall-last.wall;
 if(point.revision!==last.revision+1||point.cursor<=last.cursor||point.target<last.target||elapsed<=0)return null;
 if(lag(point)<CATCHUP_VISIBLE_MS)return null;
 const samples=[...previous.samples,{elapsed,advanced:point.cursor-last.cursor,closed:lag(last)-lag(point)}].slice(-WINDOW);
 return {...previous,last:point,samples};
}
export function catchupProgress({tracker,revision,cursor,target,wall,working=false,retryMs=0,failed=false}){
 const point={revision,cursor,target,wall};
 if(!valid(point)||lag(point)<CATCHUP_VISIBLE_MS)return null;
 const remainingMs=lag(point);
 const matching=tracker?.last.revision===revision&&tracker.last.cursor===cursor&&wall>=tracker.last.wall;
 const observed=matching?tracker:null;
 const advanced=observed?cursor-observed.firstCursor:0;
 const percent=observed?Math.floor(100*advanced/(advanced+remainingMs)):null;
 // A long outstanding job, error or retry makes the last speed obsolete.
 const fresh=observed&&wall-observed.last.wall<=STALE_MS&&!failed&&retryMs<=0;
 let speed=null,etaMs=null;
 if(fresh&&observed.samples.length>=MIN_SAMPLES){
  const total=observed.samples.reduce((a,s)=>({elapsed:a.elapsed+s.elapsed,advanced:a.advanced+s.advanced,closed:a.closed+s.closed}),{elapsed:0,advanced:0,closed:0});
  speed=total.advanced/total.elapsed/60; // simulated minutes per real second
  // Net lag reduction includes clock advancement, scheduling gaps and saving.
  const eta=remainingMs*total.elapsed/total.closed;
  if(total.closed>0&&finite(eta))etaMs=eta;
 }
 return {cursor,remainingMs,percent,speed,etaMs,phase:retryMs>0?"retry-wait":failed?"retrying":working?"working":"waiting",retryMs:Math.max(0,retryMs)};
}
export function formatCatchupDuration(ms,{seconds=false}={}){
 let n=Math.max(1,Math.ceil(ms/(seconds?1000:60000)));
 if(seconds&&n<60)return n+"s";
 if(seconds)n=Math.ceil(n/60);
 const d=Math.floor(n/1440),h=Math.floor(n%1440/60),m=n%60;
 return [d?d+"d":"",h?h+"h":"",m?m+"m":""].filter(Boolean).join(" ");
}
