// A process-local hint for expensive pre-basis historic settlements only.
// A remembered weight is never authority: matches() recomputes and compares
// the complete current settlement before the hint can be accepted.
export function createLegacySettlementWeightMemo(limit=10000){
 if(!Number.isSafeInteger(limit)||limit<1)throw Error("Invalid settlement memo limit");
 const hints=new Map();
 return function find(key,start,end,matches){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||end-start>228)return false;
  const hint=hints.get(key),eligible=Number.isSafeInteger(hint)&&hint>=start&&hint<=end;
  if(eligible&&matches(hint))return true;
  for(let weight=start;weight<=end;weight++){
   if(eligible&&weight===hint)continue;
   if(matches(weight)){
    if(!hints.has(key)&&hints.size>=limit)hints.delete(hints.keys().next().value);
    hints.set(key,weight);return true;
   }
  }
  hints.delete(key);return false;
 };
}
