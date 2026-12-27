// A bounded, process-local memo of successfully validated pinned cost inputs.
// No financial value is trusted merely because a flight has been completed.
const classes=["economy","premium","business","first"],costs=["fuel","airport","handling","operations"],ledger=["version","at","revenue","fuelKg","net"],milestones=["OUT","OFF","ON","IN"];
const plain=x=>x!==null&&typeof x==="object"&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),"value"));
function signature(r,model,since){
 const b=r?.settlementBasis,s=r?.settlement,t=r?.booking?.transported,f=r?.fares,a=r?.actual;
 if(!Number.isSafeInteger(r?.routeId)||!Number.isSafeInteger(r?.scheduled)||typeof model?.id!=="string"||!Number.isSafeInteger(since)||
    !fields(b,["version","modelId","mtowKg","distanceNm"])||typeof b.modelId!=="string"||!Number.isFinite(b.mtowKg)||!Number.isFinite(b.distanceNm)||!Number.isSafeInteger(b.version)||
    !fields(s,[...ledger,"costs"])||!fields(s.costs,costs)||!fields(t,classes)||!fields(f,classes)||!fields(a,milestones))return null;
 const money=[...ledger.map(k=>s[k]),...costs.map(k=>s.costs[k]),...classes.map(k=>f[k])],pax=classes.map(k=>t[k]),times=milestones.map(k=>a[k]);
 if(!money.every(Number.isSafeInteger)||!times.every(Number.isSafeInteger)||!pax.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000))return null;
 return [model.id,since,b.version,b.modelId,b.mtowKg,b.distanceNm,...money,...pax,...times];
}
export function createSettlementValidationMemo(limit=10000){
 if(!Number.isSafeInteger(limit)||limit<1)throw Error("Invalid settlement memo limit");
 const verified=new Map();
 return function check(r,model,since,validate){
  const values=signature(r,model,since);
  if(!values)return validate();
  const key=r.routeId+":"+r.scheduled,old=verified.get(key);
  if(old&&values.every((v,i)=>Object.is(v,old[i])))return r.settlement;
  // Only successful full validation creates a reusable entry. The signature
  // contains all inputs to pinned-basis settlement math and validity checks.
  const result=validate();
  if(!verified.has(key)&&verified.size>=limit)verified.delete(verified.keys().next().value);
  verified.set(key,values);return result;
 };
}
