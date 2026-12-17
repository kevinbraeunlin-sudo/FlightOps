import {createXpEnduranceScenario} from "./xpEnduranceScenario.js";
import {advanceLiveProgressiveDay,liveLabReport} from "./progressiveLiveLab.js";
const MIN=60000,keys=["OUT","OFF","ON","IN"],finite=Number.isFinite;
self.onmessage=({data})=>{
 let result={status:"running",scope:"MMMX/MMMY · B777-300ER · fixed test fixtures",minutes:0,expected:8,completed:0,replay:false,productionReady:false,legs:[]};
 const send=()=>self.postMessage(result);
 try{
  const lab=createXpEnduranceScenario(data.mexRaw,data.mtyRaw),{start,scenario,ctx}=lab;
  let state=lab.initial,checkpoint,previous=new Map(),peakIntrusions=0;
  if(Object.values(state.records).length!==8||Object.values(state.records).some(r=>r.aircraftId!==1))throw Error("Expected eight assigned flights");
  for(let m=5;m<=2880;m+=5){
   state=advanceLiveProgressiveDay(state,start+m*MIN,ctx);
   const report=liveLabReport(state,scenario),rows=Object.values(state.records).sort((a,b)=>a.scheduled-b.scheduled);
   result={...result,minutes:m,completed:rows.filter(r=>finite(r.actual.IN)).length,blocked:report.blocked,runwayIntrusions:peakIntrusions=Math.max(peakIntrusions,report.runwayIntrusions),preflight:lab.preflight,legs:rows.map(r=>({number:r.number,scheduled:r.scheduled,actual:r.actual,originId:r.originId,destinationId:r.destinationId,stand:r.arrivalStand?.stand?.label??r.groundPreview?.stand?.label,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason??r.groundPreview?.towerWait??r.activationWait}))};
   if(state.cursor!==start+m*MIN||state.tails.length!==1||report.runwayIntrusions)throw Error("Clock, tail or sampled runway protection invariant");
   for(const [i,r] of rows.entries()){
    const k=r.routeId+":"+r.scheduled,old=previous.get(k)||{};
    for(const [j,key] of keys.entries()){
     if(finite(old[key])&&r.actual[key]!==old[key])throw Error("Actual milestone changed");
     if(finite(r.actual[key])&&!(j===0?r.actual[key]>=r.scheduled:finite(r.actual[keys[j-1]])&&r.actual[key]>r.actual[keys[j-1]]))throw Error("Invalid OOOI sequence");
    }
    if(i&&finite(r.actual.OUT)&&!(finite(rows[i-1].actual.IN)&&r.actual.OUT>rows[i-1].actual.IN))throw Error("Departure before prior on-block");
    previous.set(k,{...r.actual});
   }
   if(m===1440)checkpoint=JSON.parse(JSON.stringify(state));
   if(m===1500){let restored=checkpoint;for(let n=1445;n<=1500;n+=5)restored=advanceLiveProgressiveDay(restored,start+n*MIN,ctx);if(JSON.stringify(restored)!==JSON.stringify(state))throw Error("Checkpoint replay diverged");result.replay=true;}
   if(m===5||m%60===0)send();
  }
  if(result.completed!==8||!result.replay||state.tails[0].airportId!==42||state.parkedStands?.[1]?.id!==lab.homeStandId)throw Error("Not all flights completed at the verified stand");
  for(const [i,r] of Object.values(state.records).sort((a,b)=>a.scheduled-b.scheduled).entries()){
   const g=r.groundPreview;if(r.arrivalStand?.stand?.id!==(i%2?lab.homeStandId:lab.destStandId)||!(g?.landing?.vacatedAt>r.actual.ON&&g.landing.vacatedAt<r.actual.IN)||g.taxiIn?.maxTaxiSpeedKt!==22)throw Error("Arrival or runway vacate evidence missing");
  }
  result.status="completed";send();
 }catch(e){result.status="failed";result.error=String(e?.message??e);send();}
};
