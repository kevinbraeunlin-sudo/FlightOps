// Build-time QA only. The real application and each worker must not import
// the former independent scenario UI, scripted movement or ghost injection.
const forbiddenNames=new Set([
 "MunichDayLab","DeveloperLiveMap","ProgressiveLifecyclePanel","MainMapGhostStress",
 "munichDayWorker","xpEnduranceWorker","xpRotationLab","airportLabScenario",
 "poeAirportLab","progressiveLifecycleLab","progressiveMappedLab","poeGhostTraffic"
]);
export function forbiddenPlayerModule(id){
 const clean=id.replace(/\\/g,"/").split("?")[0].replace(/^\0/,"");
 const base=clean.slice(clean.lastIndexOf("/")+1).replace(/\.[cm]?[jt]sx?$/,"");
 return forbiddenNames.has(base);
}
export function playerRuntimeGuard(){
 const check=(ctx,id)=>{if(forbiddenPlayerModule(id))ctx.error("Isolated test dependency in player build: "+id);};
 return {name:"flightops-player-runtime-guard",moduleParsed(info){check(this,info.id);},generateBundle(_options,bundle){
  for(const [name,chunk] of Object.entries(bundle)){
   if(/(?:munichDayWorker|xpEnduranceWorker)[.-]/.test(name))this.error("Isolated test worker in player build: "+name);
   if(chunk.type==="chunk")for(const id of Object.keys(chunk.modules))check(this,id);
  }
 }};
}
