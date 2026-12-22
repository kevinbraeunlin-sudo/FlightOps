// Device-local, source-version-bound simulation proposals. Never mutate the
// raw source, operational airport cache, admission registry or player save.
const CODE=/^[A-F]$/,ID=/^xp-edge\/\d+$/,ICAO=/^[A-Z][A-Z0-9]{3}$/,SHA=/^[a-f0-9]{40}$/;
const validCode=c=>typeof c==="string"&&CODE.test(c);
function identity(source){
 if(!ICAO.test(source?.icao||"")||!SHA.test(source?.gitBlobSha||"")||source.eligibleForProduction!==false)throw Error("Invalid taxiway correction source identity");
 return "flightops-xp-taxiway-corrections:"+source.icao+":"+source.gitBlobSha;
}
export function normalizeXpTaxiwayCorrections(records=[]){
 if(!Array.isArray(records)||records.length>2000)throw Error("Invalid taxiway corrections");
 const seen=new Set();
 return records.map(r=>{
  if(!r||!ID.test(r.id||"")||seen.has(r.id)||!Number.isSafeInteger(r.from)||!Number.isSafeInteger(r.to)||r.from===r.to||typeof r.name!=="string"||r.name.length>200||r.originalCode!==null&&!validCode(r.originalCode)||!validCode(r.code)||r.code===r.originalCode)throw Error("Invalid taxiway correction");
  seen.add(r.id);return {id:r.id,from:r.from,to:r.to,name:r.name,originalCode:r.originalCode,code:r.code};
 }).sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
}
export const xpTaxiwayCorrectionKey=records=>JSON.stringify(normalizeXpTaxiwayCorrections(records));
export function readXpTaxiwayCorrections(source,storage=globalThis.localStorage){
 const key=identity(source);if(!storage)return [];
 const raw=storage.getItem(key);return raw===null?[]:normalizeXpTaxiwayCorrections(JSON.parse(raw));
}
export function saveXpTaxiwayCorrection(source,edge,code,storage=globalThis.localStorage){
 const key=identity(source);
 if(!storage)throw Error("Local storage unavailable");
 if(code!==null&&!validCode(code))throw Error("Invalid taxiway code");
 const records=readXpTaxiwayCorrections(source,storage).filter(r=>r.id!==edge.id);
 if(code!==null&&code!==edge.originalCode)records.push({id:edge.id,from:edge.sourceFrom,to:edge.sourceTo,name:edge.name,originalCode:edge.originalCode,code});
 const next=normalizeXpTaxiwayCorrections(records);
 if(next.length)storage.setItem(key,JSON.stringify(next));else storage.removeItem(key);
 return next;
}
export function applyXpTaxiwayCorrections(parsed,source,records=[]){
 identity(source);
 if((parsed.metadata?.icao_id||parsed.metadata?.icao_code||parsed.ident)!==source.icao)throw Error("Taxiway correction airport mismatch");
 const list=normalizeXpTaxiwayCorrections(records);
 if(!list.length)return parsed;
 const byIndex=new Map();
 for(const r of list){
  const i=Number(r.id.split("/")[1]),e=parsed.edges[i];
  if(!e||e.kind!=="taxiway"||e.from!==r.from||e.to!==r.to||(e.name||"")!==r.name||(e.maxCode??null)!==r.originalCode)throw Error("Taxiway source changed: "+r.id);
  byIndex.set(i,r);
 }
 return {...parsed,edges:parsed.edges.map((e,i)=>{const r=byIndex.get(i);return r?{...e,sourceMaxCode:e.maxCode??null,maxCode:r.code,capacityProvenance:"Local simulation correction; revalidation required"}:e;})};
}
