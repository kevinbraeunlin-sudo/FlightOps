// Server-side catalogue selection. No operational admission is implied.
export const FIRST_AIRPORT_BATCH=Object.freeze(["MMMX","MMMY","MMGL","EDDM","EDDF","EDDS","EDDK"]);
const validCode=c=>typeof c==="string"&&/^[A-Z][A-Z0-9]{3}$/.test(c);
export const auditAirportCode=a=>[a?.icao,a?.ident,a?.gps].find(validCode)??null;
export function planXpAuditBatch(airports,index,{codes=null,offset=0,limit=7}={}){
 if(!Array.isArray(airports)||!(index instanceof Map)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error("Invalid airport audit batch");
 const byCode=new Map();
 for(const a of airports){const c=auditAirportCode(a);if(!c)continue;const list=byCode.get(c)??[];list.push(a);byCode.set(c,list);}
 const priority=a=>(a.scheduled?4:0)+(a.type==="large_airport"?2:a.type==="medium_airport"?1:0);
 const ordered=[...byCode.entries()].filter(([,list])=>list.some(a=>["large_airport","medium_airport"].includes(a.type))).map(([c,list])=>({c,priority:Math.max(...list.map(priority))})).sort((a,b)=>b.priority-a.priority||a.c.localeCompare(b.c)).map(a=>a.c);
 if(codes!==null&&(!Array.isArray(codes)||!codes.length||codes.length>20||codes.some(c=>!validCode(c))||new Set(codes).size!==codes.length))throw Error("Invalid explicit ICAO list");
 const selected=codes??ordered.slice(offset,offset+limit);
 const entries=selected.map(icao=>{
  const matches=byCode.get(icao)??[],source=index.get(icao);
  if(matches.length!==1)return {icao,status:"blocked",reason:matches.length?"Ambiguous airport catalogue identity":"Airport catalogue identity missing"};
  const airport=matches[0];
  return {icao,airport,status:source?"ready-for-audit":"source-unavailable",...(source?{source}:{reason:"No published source package"})};
 });
 return {schema:1,totalLargeMedium:ordered.length,offset,limit,nextOffset:codes===null&&offset+selected.length<ordered.length?offset+selected.length:null,entries};
}
