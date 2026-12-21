// One session worker owns the catalog and index; return only bounded search results.
let worker=null,ready=null,serial=0;
const pending=new Map(),cache=new Map();
export function searchKey(query="",filters={},limit=60){return JSON.stringify([query.trim().toLowerCase(),filters.type||"all",!!filters.scheduled,filters.diagnostic===true,filters.browse===true,limit]);}
function fail(error){if(worker)worker.terminate();worker=null;ready=null;cache.clear();for(const p of pending.values()){clearTimeout(p.timer);p.reject(error);}pending.clear();}
function send(type,extra={}){
 return new Promise((resolve,reject)=>{
  try{
   if(!worker){worker=new Worker(new URL("./airportWorker.js",import.meta.url),{type:"module"});worker.onmessage=({data:m})=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.ok?p.resolve(m.value):p.reject(Error(m.error));};worker.onerror=e=>fail(Error(e.message||"Airport worker failed"));worker.onmessageerror=()=>fail(Error("Airport response could not be decoded"));}
   const id=++serial,timer=setTimeout(()=>fail(Error("Airport database request timed out")),type==="init"?60000:15000);pending.set(id,{resolve,reject,timer});worker.postMessage({type,id,...extra});
  }catch(e){fail(e);reject(e);}
 });
}
export function preloadAirports(){if(!ready){ready=send("init").then(info=>{cache.set(searchKey(),info.initial);cache.set(searchKey("",{browse:true}),info.browseInitial);return info;}).catch(e=>{ready=null;throw e;});}return ready;}
export function cachedAirportSearch(query="",filters={},limit=60){return cache.get(searchKey(query,filters,limit))||null;}
export async function searchAirportsAsync(query="",filters={},limit=60){await preloadAirports();const k=searchKey(query,filters,limit);if(cache.has(k))return cache.get(k);const result=await send("search",{query,filters,limit});cache.set(k,result);if(cache.size>40){const first=[...cache.keys()].find(x=>x!==searchKey());if(first)cache.delete(first);}return result;}

export async function visibleAirportsAsync(view){await preloadAirports();return send("markers",{view});}

export async function airportDetailsAsync(airportId){await preloadAirports();return send("details",{airportId});}

export async function airportDetailsByIcaosAsync(codes){await preloadAirports();return send("detailsByIcaos",{codes});}
