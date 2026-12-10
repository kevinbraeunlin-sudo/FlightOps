// Shared deterministic bipartite matching for remaining compatible departures.
export function remainingDepartureCoverage(options,excluded){
 const matched=new Map();
 function augment(i,seen){
  for(const id of options[i]){
   if(id===excluded||seen.has(id))continue;
   seen.add(id);
   if(!matched.has(id)||augment(matched.get(id),seen)){matched.set(id,i);return true;}
  }
  return false;
 }
 let count=0;
 for(let i=0;i<options.length;i++)if(augment(i,new Set()))count++;
 return count;
}
