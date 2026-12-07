// Conservative simulation-only longitudinal projection of swept aircraft geometry.
export const LINEUP_BUFFER_M=25;
export function lineupEnvelope(g){
 if(!g||g.verified!==true||typeof g.resource!=="string"||!g.resource||!Number.isFinite(g.alignedM)||!Array.isArray(g.turnAxisM)||g.turnAxisM.length<2||g.turnAxisM.length>2000||g.turnAxisM.some(x=>!Number.isFinite(x))||Math.abs(g.turnAxisM.at(-1)-g.alignedM)>.01||![g.lengthM,g.spanM,g.remainingM,g.requiredM].every(x=>Number.isFinite(x)&&x>0))return null;
 if(g.remainingM<g.requiredM)return null;
 const radius=Math.hypot(g.lengthM,g.spanM)/2;
 return {min:Math.min(...g.turnAxisM)-radius,max:Math.max(...g.turnAxisM)+radius,alignedM:g.alignedM,resource:g.resource};
}
export function lineupPairEligibility(first,second){
 if(!first||!second||first.runway!==second.runway||first.entry===second.entry)return {allowed:false,reason:"Same entry or different runway"};
 const a=lineupEnvelope(first.lineupGeometry),b=lineupEnvelope(second.lineupGeometry);
 if(!a||!b)return {allowed:false,reason:"Unverified turn geometry or insufficient takeoff distance"};
 if(a.resource!==b.resource||Math.abs(a.alignedM-first.offsetM)>.01||Math.abs(b.alignedM-second.offsetM)>.01)return {allowed:false,reason:"Runway direction or alignment mismatch"};
 if(a.alignedM<=b.alignedM)return {allowed:false,reason:"Second aircraft is not behind"};
 const clearanceM=a.min-b.max;
 return clearanceM>=LINEUP_BUFFER_M?{allowed:true,clearanceM}:{allowed:false,clearanceM,reason:"Turn envelopes too close"};
}
