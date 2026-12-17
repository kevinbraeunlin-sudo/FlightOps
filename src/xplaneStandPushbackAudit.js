// Exhaustive audit coverage; a passing local manoeuvre is not operational admission.
// Adapters must use the native movement and runway-protection implementation.
export function auditXpStandPushbacks({stands,models,compatibility,prepare,validate,progress=()=>{}}){
 const rows=[],prepared=new Map();
 for(const [i,model] of models.entries()){
  progress("Preparing aircraft paths "+(i+1)+"/"+models.length+" · "+model.id);
  try{const trials=prepare(model);if(!Array.isArray(trials))throw Error('Missing departure candidates');prepared.set(model.id,{trials});}
  catch(e){prepared.set(model.id,{error:String(e?.message??e)});}
 }
 for(const [index,stand] of stands.entries()){
  progress("Testing stand "+(index+1)+"/"+stands.length+" · "+stand.name);
  const standId='xp-stand/'+index;
  for(const model of models){
   const base={standId,standName:stand.name,standKind:stand.kind,modelId:model.id,operational:false};
   let match;
   try{match=compatibility(model,index);}catch(e){rows.push({...base,status:'blocked',reason:String(e?.message??e)});continue;}
   if(!match?.eligible){const unknown=match?.reason==='missing-dimensions'||match?.reason==='unknown-stand-size'||match?.reason==='source-identity-mismatch'||!match?.reason;rows.push({...base,status:unknown?'blocked':'excluded',reason:match?.reason==='missing-dimensions'?'Native aircraft dimensions or movement profile missing':match?.reason??'Compatibility unknown'});continue;}
   if(stand.kind!=='gate'){rows.push({...base,status:'not-exercised',reason:'Stand procedure must be classified before pushback'});continue;}
   const p=prepared.get(model.id);
   if(p.error){rows.push({...base,status:'blocked',reason:p.error});continue;}
   const candidates=p.trials.filter(t=>t.standId===standId),attempts=[];
   for(const candidate of candidates){
    try{const result=validate(model,index,candidate);if(result?.status!=='passed')throw Error(result?.reason??'No native movement evidence');attempts.push({status:'passed',evidence:result});}
    catch(e){attempts.push({status:'blocked',reason:String(e?.message??e)});}
   }
   rows.push({...base,status:attempts.some(a=>a.status==='passed')?'passed':'blocked',reason:!candidates.length?'No pushback candidate':null,attempts});
  }
 }
 const gates=stands.map((s,i)=>({s,i})).filter(({s})=>s.kind==='gate').map(({s,i})=>{
  const cases=rows.filter(r=>r.standId==='xp-stand/'+i),eligible=cases.filter(r=>r.status!=='excluded');
  return {standId:'xp-stand/'+i,name:s.name,status:!eligible.length?'not-exercised':eligible.every(r=>r.status==='passed')?'passed':'blocked',compatibleCases:eligible.length};
 });
 return {rows,gates,coverage:{stands:stands.length,gates:gates.length,models:models.length,cases:rows.length,passed:gates.filter(g=>g.status==='passed').length,blocked:gates.filter(g=>g.status==='blocked').length,notExercised:gates.filter(g=>g.status==='not-exercised').length},operational:false,productionReady:false};
}
