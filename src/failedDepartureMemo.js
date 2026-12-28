// Checkpoint-local negative memo for a deterministic geometric search.
// Never memoize a successful route, a clearance, a thrown error, or a retry
// timer. A new checkpoint gets a new memo and repeats the actual search.
import {countPerformance} from "./performanceDiagnostics.js";
export function createFailedDepartureMemo(limit=64){
 const byData=new WeakMap();
 return (data,kind,inputs,runway,compute)=>{
  if(!data||typeof data!=="object"||!runway||!["base","verified"].includes(kind))return compute();
  // Observation time/raw METAR text are copied into successful results, but
  // are not geometry inputs. The selected runway and all actual wind values
  // remain part of the key. Only null results are reusable.
  const wind=runway.wind;
  const frozen=wind?.raw==="FROZEN SIMULATION WIND";
  const normalized=frozen?{...runway,wind:{...wind}}:runway;
  if(frozen){delete normalized.wind.observedAt;delete normalized.wind.raw;}
  const key=JSON.stringify([kind,inputs,normalized]);
  let failures=byData.get(data);if(!failures){failures=new Set();byData.set(data,failures);}
  if(failures.has(key)){countPerformance("poe-departure-negative-cache-hits");return null;}
  countPerformance("poe-departure-geometry-searches");
  const value=compute();
  if(value===null){failures.add(key);if(failures.size>limit)failures.delete(failures.values().next().value);}
  return value;
 };
}
