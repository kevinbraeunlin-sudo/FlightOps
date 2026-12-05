// In-memory cache scoped to immutable downloaded airport package identity.
// A changed package, stand, runway, aircraft or preference produces a new key.
export function createGroundPlanCache(limit=96){
 const byPackage=new WeakMap();let hits=0,misses=0;
 return {
  get(data,key,compute){
   if(!data||typeof data!=="object")return compute();
   let cache=byPackage.get(data);if(!cache){cache=new Map();byPackage.set(data,cache);}
   const id=JSON.stringify(key);
   if(cache.has(id)){const value=cache.get(id);cache.delete(id);cache.set(id,value);hits++;return value;}
   misses++;const value=compute();cache.set(id,value);
   if(cache.size>limit)cache.delete(cache.keys().next().value);
   return value;
  },
  stats(){return {hits,misses};}
 };
}
