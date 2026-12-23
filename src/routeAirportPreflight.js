// Explicit route preparation, not a simulator movement or save operation.
// Browser dependencies are injected for deterministic regression coverage.
export async function prepareAirportForRoute(airport,{hydrate,ground,runways,download,allowDownload=true,inspect,onProgress=()=>{}}){
 const code=airport?.icao||airport?.ident||String(airport?.id);
 try{
  onProgress("Checking "+code+" airport data…");
  if(!Number.isFinite(airport?.elevationFt))throw Error("Airport elevation is missing from the catalogue");
  await hydrate();
  if(!Array.isArray(runways())||!runways().some(r=>!r.closed))throw Error("No usable runway catalogue");
  if(!ground()&&!allowDownload)throw Error("No local operational package. Open the route first and complete automatic airport preparation and admission.");
  if(!ground()){onProgress("Loading "+code+" airport infrastructure…");await download();}
  if(!ground())throw Error("No local infrastructure package");
  return inspect(airport,ground(),runways());
 }catch(e){throw Error(code+": "+String(e?.message??e));}
}
