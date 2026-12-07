// Immutable hold snapshot; version 1 stays readable byte-for-byte.
export const MAX_GROUND_HOLDS=6,MAX_GROUND_WAIT_MS=15*60000;
export function holdEntries(hold){
 if(hold==null)return [];
 if(hold.version===1)return [{partIndex:hold.partIndex,fraction:hold.fraction,waitMs:hold.waitMs,kind:hold.kind??"runway"}];
 if(hold.version!==2||!Array.isArray(hold.holds)||hold.holds.length<2||hold.holds.length>MAX_GROUND_HOLDS)throw Error("Invalid multiple ground holds");
 const rows=hold.holds.map(h=>({partIndex:h.partIndex,fraction:h.fraction,waitMs:h.waitMs,kind:h.kind}));
 if(rows.some((h,i)=>i>0&&(h.partIndex<rows[i-1].partIndex||h.partIndex===rows[i-1].partIndex&&h.fraction<=rows[i-1].fraction))||rows.reduce((s,h)=>s+h.waitMs,0)!==hold.waitMs||hold.waitMs>MAX_GROUND_WAIT_MS)throw Error("Invalid ground hold order or total");
 return rows;
}
export function normalizeHold(hold){
 const rows=holdEntries(hold);
 if(rows.some(h=>!Number.isInteger(h.partIndex)||h.partIndex<0||![.25,.5,.75].includes(h.fraction)||!Number.isSafeInteger(h.waitMs)||h.waitMs<1000||h.waitMs>MAX_GROUND_WAIT_MS||!["runway","junction"].includes(h.kind)))throw Error("Invalid ground hold");
 if(hold.version===1)return {version:1,partIndex:rows[0].partIndex,fraction:rows[0].fraction,waitMs:rows[0].waitMs,plannedMs:hold.plannedMs,...(rows[0].kind==="junction"?{kind:"junction"}:{})};
 return {version:2,holds:rows,waitMs:hold.waitMs,plannedMs:hold.plannedMs};
}
export function appendHold(hold,partIndex,fraction,waitMs,kind,plannedMs){
 if(!Number.isSafeInteger(waitMs)||waitMs<1000)throw Error("Invalid hold duration");
 const rows=holdEntries(hold),same=rows.find(h=>h.partIndex===partIndex&&h.fraction===fraction);
 if(same){if(same.kind!==kind)throw Error("Conflicting hold reasons at same position");same.waitMs+=waitMs;}
 else rows.push({partIndex,fraction,waitMs,kind});
 rows.sort((a,b)=>a.partIndex-b.partIndex||a.fraction-b.fraction);
 const total=rows.reduce((s,h)=>s+h.waitMs,0);
 if(rows.length>MAX_GROUND_HOLDS||total>MAX_GROUND_WAIT_MS)throw Error("Ground hold budget exceeded");
 return normalizeHold(rows.length===1?{version:1,...rows[0],plannedMs}:{version:2,holds:rows,waitMs:total,plannedMs});
}
