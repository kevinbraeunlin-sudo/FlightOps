// Checkpoint-local batching of the existing authoritative one-hour transition.
// Only the final result is eligible for the existing revision-bound save.
// No additional authority, persisted policy, larger physical dt or altered clock.
export const REPLAY_SLICE_MS=3600000,MAX_REPLAY_SLICES=4,REPLAY_WORK_BUDGET_MS=2000;
const cursorOf=s=>s?.poeOperations?.lifecycle?.cursor;
const positiveInt=n=>Number.isSafeInteger(n)&&n>0;
export function chooseReplaySlices({lagMs,mode,revision,previous}){
 if(mode!=="worker"||!Number.isFinite(lagMs)||lagMs<2*REPLAY_SLICE_MS)return 1;
 // Learn only from the last successfully committed automatic revision.
 if(previous?.revision!==revision||!positiveInt(previous.slices)||previous.slices>MAX_REPLAY_SLICES||
    !Number.isFinite(previous.computeMs)||previous.computeMs<0)return 1;
 const perSlice=Math.max(1,previous.computeMs/previous.slices);
 const affordable=Math.max(1,Math.floor(REPLAY_WORK_BUDGET_MS/perSlice));
 // Grow at most one slice per observation; reduce immediately on higher load.
 return Math.min(MAX_REPLAY_SLICES,Math.floor(lagMs/REPLAY_SLICE_MS),previous.slices+1,affordable);
}
export function runBoundedReplay(initial,target,maxSlices,advance,{now=()=>performance.now(),onSlice=()=>{}}={}){
 if(!positiveInt(maxSlices)||maxSlices>MAX_REPLAY_SLICES||!Number.isSafeInteger(initial?.revision)||
    !Number.isSafeInteger(cursorOf(initial))||!Number.isSafeInteger(target)||target<=cursorOf(initial))throw Error("Invalid adaptive replay request");
 const started=now();
 let next=initial,slices=0;
 // Each slice executes the same full transition as a normal checkpoint,
 // including planning, booking, economy and profile reconciliation.
 while(slices<maxSlices&&cursorOf(next)<target){
  const before=next,expected=Math.floor(Math.min(target,cursorOf(before)+REPLAY_SLICE_MS)/1000)*1000;
  if(expected<=cursorOf(before))break;
  const advanced=advance(before);
  if(advanced?.revision!==before.revision+1||cursorOf(advanced)!==expected)throw Error("Adaptive replay checkpoint made invalid progress");
  next=advanced;slices++;onSlice();
  if(now()-started>=REPLAY_WORK_BUDGET_MS)break;
 }
 if(!slices)throw Error("Adaptive replay made no progress");
 // Intermediate revisions were never published or written. Storage still
 // sees exactly one new revision and validates the complete final state.
 return {...next,revision:initial.revision+1};
}
