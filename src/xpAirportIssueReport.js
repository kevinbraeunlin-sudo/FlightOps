export function xpAirportIssues(record){
 if(!record?.report)return [];
 const issues=[];
 for(const r of record.report.rows||[]){
  if(r.status!=="blocked"&&r.status!=="not-exercised")continue;
  const reasons=[...new Set([r.reason,...(r.attempts||[]).filter(a=>a.status==="blocked").map(a=>a.reason)].filter(Boolean))];
  for(const reason of reasons.length?reasons:["No passing local movement"])issues.push({standId:r.standId,stand:r.standName,modelId:r.modelId,phase:"Local pushback / stand",reason});
 }
 for(const r of record.report.remoteAccess||[])for(const phase of ["arrival","departure"]){const x=r[phase];if(x?.status!=="sampled"||!r.procedureVerified)issues.push({standId:r.standId,stand:r.standName,modelId:r.modelId,phase:"Remote "+phase,reason:x?.reason??r.reason??"Stand procedure not verified"});}
 return issues;
}
