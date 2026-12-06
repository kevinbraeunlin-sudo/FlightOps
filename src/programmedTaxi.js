// Persist the exact directed mapped edges, not entire selected taxiway features.
export function validateProgrammedSegment(raw){
 if(raw==null)return undefined;
 if(!Array.isArray(raw)||!raw.length||raw.length>500)throw Error("Invalid programmed taxi segment");
 const out=raw.map(e=>{if(!e||!Number.isSafeInteger(e.from)||e.from<=0||!Number.isSafeInteger(e.to)||e.to<=0||e.from===e.to||typeof e.wayId!=="string"||!/^way\/[1-9][0-9]{0,15}$/.test(e.wayId))throw Error("Invalid programmed taxi edge");return {from:e.from,to:e.to,wayId:e.wayId};});
 if(out.some((e,i)=>i>0&&out[i-1].to!==e.from)||new Set([out[0].from,...out.map(e=>e.to)]).size!==out.length+1)throw Error("Programmed segment must be continuous and loop-free");
 return out;
}
export function programmedSegmentNodes(segment){return segment?.length?[segment[0].from,...segment.map(e=>e.to)]:[];}

export const MAX_TAXI_VARIANTS=60;
export function programmedVariants(rule){return rule?.programmedSegments??(rule?.programmedSegment?.length?[rule.programmedSegment]:[]);}
export function programmedSegmentKey(segment){return segment.map(e=>e.from+":"+e.to+":"+e.wayId).join("|");}
export function validateProgrammedVariants(raw){
 if(raw==null)return undefined;
 if(!Array.isArray(raw)||!raw.length||raw.length>MAX_TAXI_VARIANTS)throw Error("Invalid programmed taxi variants");
 const variants=raw.map(s=>{const v=validateProgrammedSegment(s);if(!v)throw Error("Invalid taxi variant");return v;});
 if(new Set(variants.map(programmedSegmentKey)).size!==variants.length)throw Error("Duplicate taxi variant");
 return variants;
}
