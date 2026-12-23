// One session worker owns the catalog and index; return only bounded search results.
let worker=null,ready=null,serial=0,phase="worker bootstrap";
const pending=new Map(),cache=new Map();
export function searchKey(query="",filters={},limit=60){return JSON.stringify([query.trim().toLowerCase(),filters.type||"all",!!filters.scheduled,filters.diagnostic===true,filters.browse===true,limit]);}
function fail(error){if(worker)worker.terminate();worker=null;ready=null;cache.clear();for(const p of pending.values()){clearTimeout(p.timer);p.reject(error);}pending.clear();}
function send(type,extra={}){
 return new Promise((resolve,reject)=>{
  try{
   if(!worker){phase="worker bootstrap";worker=new Worker(new URL("./airportWorker.js",import.meta.url),{type:"module"});const current=worker;worker.onmessage=({data:m})=>{if(worker!==current)return;if(m.phase){phase=m.phase;return;}const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.ok)p.resolve(m.value);else if(p.type==="init"){const error=Error(m.error);fail(error);p.reject(error);}else p.reject(Error(m.error));};worker.onerror=e=>{if(worker===current)fail(Error("Airport worker ("+phase+"): "+(e.message||"browser terminated or could not load worker")+(e.filename?" ["+e.filename+":"+e.lineno+"]":"")));};worker.onmessageerror=()=>{if(worker===current)fail(Error("Airport response could not be decoded ("+phase+")"));};}
   const id=++serial,timer=setTimeout(()=>fail(Error("Airport database request timed out ("+phase+")")),type==="init"?60000:15000);pending.set(id,{resolve,reject,timer,type});worker.postMessage({type,id,...extra});
  }catch(e){fail(e);reject(e);}
 });
}
export function preloadAirports(){if(!ready){ready=send("init").then(info=>{cache.set(searchKey(),info.initial);cache.set(searchKey("",{browse:true}),info.browseInitial);return info;}).catch(e=>{ready=null;throw e;});}return ready;}
export function cachedAirportSearch(query="",filters={},limit=60){return cache.get(searchKey(query,filters,limit))||null;}
export async function searchAirportsAsync(query="",filters={},limit=60){await preloadAirports();const k=searchKey(query,filters,limit);if(cache.has(k))return cache.get(k);const result=await send("search",{query,filters,limit});cache.set(k,result);if(cache.size>40){const first=[...cache.keys()].find(x=>x!==searchKey());if(first)cache.delete(first);}return result;}

export async function visibleAirportsAsync(view){await preloadAirports();return send("markers",{view});}

export async function airportDetailsAsync(airportId){await preloadAirports();return send("details",{airportId});}

export async function airportDetailsByIcaosAsync(codes){await preloadAirports();return send("detailsByIcaos",{codes});}
