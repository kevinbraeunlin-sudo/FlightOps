// Explicit simulated Ground clearance transaction, subordinate to the
// existing AFC proposal and braking/swept-envelope checks. Never reserves
// a runway or authorizes movement outside the verified current segment.
const EPS=1e-6;
export function groundClearanceKind(g){
 if(!g?.motion||g.motion.complete||g.crossingContact?.controller==='Tower'||g.crossing||['runway crossing','line-up','exit ground'].includes(g.motion.kind))return null;
 if(g.stage==='Pushback')return 'pushback';
 if(g.stage==='Taxi-in'&&g.taxiIn)return 'taxiIn';
 if(['Taxi route ready','Taxi-out'].includes(g.stage)&&g.taxi)return 'taxiOut';
 return null;
}
export function currentGroundClearance(r){return r?.groundClearances?.at(-1)??null;}
export function endGroundClearance(r,at,reason){
 const c=currentGroundClearance(r);if(!c||!['requested','granted'].includes(c.status))return;
 c.status=c.status==='granted'?'ended':'cancelled';c.endedAt=at;c.endReason=reason;
}
export function prepareGroundClearance(r,g,airportId,at){
 const kind=groundClearanceKind(g);if(!kind)return null;
 const old=currentGroundClearance(r),m=g.motion;
 if(!Number.isSafeInteger(at)||airportId==null||![m.s,m.v,m.end].every(Number.isFinite)||m.s<0||m.v<0||m.end<m.s||!m.kind)throw Error('Invalid Ground clearance request');
 if(old&&['requested','granted'].includes(old.status)&&old.kind===kind&&old.airportId===airportId&&old.limit===m.end&&old.limitKind===m.kind)return old;
 endGroundClearance(r,at,'New verified movement segment');
 const c={version:1,sequence:(old?.sequence??0)+1,kind,airportId,requestedAt:at,from:m.s,limit:m.end,limitKind:m.kind,status:'requested',continuation:(m.s>EPS||m.v>EPS)&&!(kind==='taxiIn'&&g.taxiIn.assignedAt===at)};
 (r.groundClearances??=[]).push(c);return c;
}
// Called ONLY with the accepted output of stepLiveGround, before OUT or
// pose/motion commit. A clearance alone never bypasses subsequent AFC checks.
export function authorizeGroundProposal(r,g,airportId,at,choice){
 const kind=groundClearanceKind(g);if(!kind)return null;
 const c=prepareGroundClearance(r,g,airportId,at);
 if(!choice?.path||!Number.isFinite(choice.movedM)||choice.movedM<0||!Number.isFinite(choice.s)||choice.s<g.motion.s-EPS||choice.s>c.limit+EPS)throw Error('Invalid AFC proposal for Ground clearance');
 if(choice.movedM<=EPS){
  if(c.status==='requested')c.wait=choice.reason??'Awaiting safe movement';
  return c;
 }
 if(c.status==='requested'){c.status='granted';c.grantedAt=at;delete c.wait;}
 if(c.status!=='granted'||c.grantedAt>at)throw Error('Ground movement without clearance');
 return c;
}
