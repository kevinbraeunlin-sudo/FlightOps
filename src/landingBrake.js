// Provisional game physics only, not aircraft landing performance data.
// Retain the existing threshold-as-touchdown approximation and 30 kt handoff.
const KT=.514444;
export const NOMINAL_LANDING_BRAKE=2.5;
export const LANDING_BRAKE_TOLERANCE=.1;
export function landingBrakePlan(distanceM,touchdownKt,exitKt=30){
 if(![distanceM,touchdownKt,exitKt].every(Number.isFinite)||distanceM<=0||exitKt<=0||touchdownKt<=exitKt)return null;
 const v0=touchdownKt*KT,v1=exitKt*KT,dv2=v0*v0-v1*v1;
 const min=NOMINAL_LANDING_BRAKE*(1-LANDING_BRAKE_TOLERANCE),max=NOMINAL_LANDING_BRAKE*(1+LANDING_BRAKE_TOLERANCE);
 const required=dv2/(2*distanceM);
 if(required>max+1e-9)return null;
 const deceleration=Math.max(min,Math.min(max,required));
 const brakeM=Math.min(distanceM,dv2/(2*deceleration)),coastM=Math.max(0,distanceM-brakeM);
 const brakeSeconds=(v0-v1)/deceleration,coastSeconds=coastM/v1;
 return {deceleration,brakeM,coastM,brakeSeconds,coastSeconds,seconds:brakeSeconds+coastSeconds};
}
export function arrivalCandidateBetter(candidate,best){
 return !best||candidate.fixedRank>best.fixedRank||candidate.fixedRank===best.fixedRank&&(candidate.corridorRank>best.corridorRank||candidate.corridorRank===best.corridorRank&&(candidate.score<best.score-1e-6||Math.abs(candidate.score-best.score)<=1e-6&&candidate.exitDistance<best.exitDistance));
}
