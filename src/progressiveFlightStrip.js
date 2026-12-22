// Digital flight strip: one view of authoritative POE flight record.
// No new movement authority, frequency assignment or independent clearance queue.
const validAt=x=>Number.isSafeInteger(x);
export function recordDeliveryDecision(record,at){
 const plan=record?.flightPlan;
 if(!plan||!['Direct','Selected','Blocked'].includes(plan.status)||!validAt(at))throw Error('Missing selected flight plan');
 if(record.deliveryDecision){
  if(record.deliveryDecision.status!== (plan.status==='Blocked'?'blocked':'accepted')||record.deliveryDecision.flightKey!==plan.flightKey)throw Error('Delivery plan identity changed');
  return record.deliveryDecision;
 }
 return record.deliveryDecision={version:1,flightKey:plan.flightKey,status:plan.status==='Blocked'?'blocked':'accepted',at,variantId:plan.variant?.id??null,revision:plan.variant?.revision??null,reason:plan.reason??null};
}
export function stripController(r,t){
 if(!r)return null;
 const g=r.groundPreview,a=r.actual??{},stage=g?.stage;
 if(a.IN!=null||r.status==='complete')return 'Closed';
 if(g?.crossingContact?.controller==='Tower'||g?.crossing||stage==='Awaiting runway crossing')return 'Tower';
 if(a.ON!=null||g?.taxiIn){
  if(g?.taxiIn||['Runway clear','Vacated'].includes(g?.landing?.stage)||t?.phase==='Taxi-in')return 'Ground';
  return 'Tower';
 }
 if(g?.landing&&g.landing.stage!=='Missed approach pending')return 'Tower';
 if(g?.approach)return 'Approach';
 if(g?.center)return 'Center';
 if(g?.departure)return 'Departure';
 if(stage==='Awaiting Approach')return 'Center';
 if(stage==='Awaiting Center')return 'Departure';
 if(g?.tower||stage==='Holding point'||t?.phase==='Holding point')return 'Tower';
 if(a.OFF!=null)return 'Tower';
 if(a.OUT!=null||r.deliveryDecision?.status==='accepted'||g&&stage!=='Blocked')return 'Ground';
 if(r.aircraftId!=null)return 'Delivery';
 return null;
}
export function flightStrip(r,t,cursor){
 if(!r)return null;
 const g=r.groundPreview??{},a=r.actual??{},items=[];
 const add=(at,controller,type,action,detail=null)=>{if(validAt(at)&&at<=cursor)items.push({at,controller,type,action,detail});};
 const delivery=r.deliveryDecision;
 if(delivery){
  add(delivery.at,'Delivery',delivery.status==='accepted'?'accepted':'blocked','Flight plan',delivery.variantId??delivery.reason);
  if(delivery.status==='accepted')add(delivery.at,'Ground','handoff','Delivery → Ground');
 }
 const labels={pushback:'Pushback',taxiOut:'Taxi-out',taxiIn:'Taxi-in'};
 for(const c of r.groundClearances??[]){
  const label=labels[c.kind]??c.kind;
  add(c.requestedAt,'Ground','request',label+' requested',c.limitKind);
  add(c.grantedAt,'Ground',c.continuation?'continuation-clearance':'clearance',label+' cleared',c.limitKind);
  add(c.endedAt,'Ground',c.status==='cancelled'?'cancelled':'release',label+' segment ended',c.endReason);
 }
 // Earlier checkpoint movement timestamps are observations, not retroactive grants.
 for(const [k,label] of Object.entries(labels))add(r.atcGround?.[k],'Ground','actual',label+' movement');
 // Actual OOOI milestones are observations, not clearance grants.
 add(a.OUT,'Ground','actual','OUT');
 const crossings=g.crossingHistory??[];
 for(const h of g.crossingHandoffs??[])add(h.at,h.to,'handoff',h.from+' → '+h.to);
 for(const c of crossings){add(c.grantedAt,'Tower','clearance','Cross runway',c.runway);add(c.clearedAt,'Tower','release','Runway clear',c.runway);}
 if(g.crossing)add(g.crossing.grantedAt,'Tower','clearance','Cross runway',g.crossing.plan.key);
 add(r.towerContactAt,'Tower','handoff','Ground → Tower');
 add(g.tower?.grantedAt,'Tower','clearance','Line-up',g.tower?.plan?.ident);
 add(g.tower?.rollAt,'Tower','clearance','Takeoff',g.tower?.plan?.ident);
 add(a.OFF,'Tower','actual','OFF');
 add(g.departure?.startedAt,'Departure','handoff','Tower → Departure');
 add(g.center?.startedAt,'Center','handoff','Departure → Center');
 add(g.approach?.startedAt,'Approach','handoff','Center / rejoin → Approach');
 add(g.landing?.startedAt,'Tower','handoff','Approach → Tower');
 const landing=g.landing?.clearance;
 if(landing)add(landing.at,'Tower',landing.granted?'clearance':'withheld','Landing',landing.granted?g.landing.plan?.ident:landing.reason);
 add(a.ON,'Tower','actual','ON');
 add(g.landing?.vacatedAt,'Ground','handoff','Tower → Ground');
 add(a.IN,'Ground','actual','IN');
 items.sort((x,y)=>x.at-y.at);
 return {version:1,flightKey:delivery?.flightKey??r.flightPlan?.flightKey??String(r.routeId)+':'+String(r.scheduled),aircraftId:r.aircraftId,number:r.number??null,originId:r.originId??null,destinationId:r.destinationId??null,controller:stripController(r,t),stage:g.stage??t?.phase??r.status,wait:g.towerWait??(r.groundClearances?.at(-1)?.status==="requested"?r.groundClearances.at(-1).wait??"Awaiting Ground clearance":null)??g.reason??r.activationWait??null,groundClearance:r.groundClearances?.at(-1)??null,departureRunway:g.taxi?.runwayEnd??g.tower?.plan?.ident??null,arrivalRunway:g.landing?.plan?.ident??g.approach?.runway?.ident??null,clearances:items,simulated:true};
}
