// Canonical matrix and evidence aggregation for isolated real-source tests.
// A catalogue ID is never omitted because the aircraft is unavailable.
import fs from "node:fs";
import assert from "node:assert/strict";
import {AIRCRAFT} from "../src/aircraft.js";
import {xpStagedAircraftReadiness} from "../src/xpStagedAircraft.js";
const models=AIRCRAFT.map(m=>({modelId:m.id,maker:m.maker,role:m.role,marketEligible:m.marketEligible,...xpStagedAircraftReadiness(m.id)}));
assert.equal(new Set(models.map(m=>m.modelId)).size,models.length,"Duplicate catalogue identity");
assert.ok(models.length,"Empty aircraft catalogue");
const ids=models.map(m=>m.modelId);
if(process.argv.includes("--report")){
 const dir=process.argv[3]??"full-fleet-results";
 const rows=models.map(m=>{
  const paths=[dir+"/full-fleet-model-"+m.modelId+"/summary.json",dir+"/"+m.modelId+"/summary.json"];
  const file=paths.find(f=>fs.existsSync(f));
  if(!file)return {...m,status:"missing",reason:"No model result artifact"};
  const r=JSON.parse(fs.readFileSync(file,"utf8"));
  assert.equal(r.modelId,m.modelId,"Wrong model result");
  if(process.env.GITHUB_SHA)assert.equal(r.revision,process.env.GITHUB_SHA,"Wrong model revision");
  const valid=r.status==="completed"&&r.simulatedMinutes===2880&&r.expectedLegs>0&&r.completed===r.expectedLegs&&r.replayVerified===true&&r.sourceProof?.length===2&&r.sourceProof.every(s=>/^[a-f0-9]{40}$/.test(s))&&r.airports?.length===2&&r.productionReady===false&&r.purchase?.status==="passed"&&r.legs?.length===r.expectedLegs&&r.legs.every(l=>["OUT","OFF","ON","IN"].every((k,i,ks)=>Number.isFinite(l.actual?.[k])&&(!i||l.actual[k]>l.actual[ks[i-1]])));
  return {...m,status:valid?"completed":r.status==="blocked"?"blocked":r.status==="failed"?"failed":"incomplete",reason:r.reason??r.error?.split("\n")[0]??null,simulatedMinutes:r.simulatedMinutes,completed:r.completed,expectedLegs:r.expectedLegs,replayVerified:r.replayVerified,airports:r.airports,sourceProof:r.sourceProof};
 });
 const counts=Object.fromEntries(["completed","blocked","failed","incomplete","missing"].map(s=>[s,rows.filter(r=>r.status===s).length]));
 const report={schema:1,revision:process.env.GITHUB_SHA??null,scope:"isolated shared native controller, actual X-Plane source, real catalogue airport IDs; not production admission",total:rows.length,counts,models:rows,productionReady:false};
 fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+"/fleet-summary.json",JSON.stringify(report,null,2));
 const md=["## Full catalogue native acceptance","",...Object.entries(counts).map(([k,v])=>"- "+k+": "+v),"","| Model | Status | Completed legs | Evidence / blocker |","| --- | --- | ---: | --- |",...rows.map(r=>"| "+r.modelId+" | "+r.status+" | "+(r.completed??0)+"/"+(r.expectedLegs??"—")+" | "+(r.reason??"").replaceAll("|","/")+" |")].join("\n")+"\n";
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
 console.log(JSON.stringify({total:rows.length,counts}));
 if(counts.completed!==rows.length)process.exitCode=1;
}else{
 fs.writeFileSync("full-fleet-plan.json",JSON.stringify({schema:1,revision:process.env.GITHUB_SHA??null,models},null,2));
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,"matrix="+JSON.stringify(ids)+"\n");
 console.log(JSON.stringify({total:ids.length,market:models.filter(m=>m.marketEligible).length,profileReady:models.filter(m=>m.supported).length,blocked:models.filter(m=>!m.supported)}));
}
