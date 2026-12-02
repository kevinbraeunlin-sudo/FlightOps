import CabinEditor from "./CabinEditor";
import {defaultCabin,cabinStats} from "./cabin.js";
import React,{useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {purchaseLiveries,normalizeRegistration,registrationKey,aircraftDataReady,MAX_FLEET} from "./fleet.js";
import {currency} from "./gameConfig.js";
export default function PurchaseAircraft({modelId,profile,busy,act,go,onPurchased}:{modelId:string;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;go:(id:string)=>void;onPurchased:()=>void}){
 const model=getAircraft(modelId)!;
 const options=purchaseLiveries(model,profile.airlineIcao);
 const [reg,setReg]=useState(""),[livery,setLivery]=useState(options.find(x=>x.airline===profile.airlineIcao)?.id||""),[review,setReview]=useState(false);
 const [cabin,setCabin]=useState(()=>defaultCabin(model));
 const stats=cabinStats(model,cabin);
 const fleet=profile.fleet||[],price=model.gamePriceUsd;
 let problem="";let registration="";
 try{registration=normalizeRegistration(reg);if(fleet.some(a=>registrationKey(a.registration)===registrationKey(registration)))problem="Registration already in use";}catch(e){problem=e instanceof Error?e.message:String(e);}
 const affordable=price!==null&&(profile.balance===null||profile.balance>=price),allowed=model.marketEligible&&!!profile.homebase&&affordable&&fleet.length<MAX_FLEET&&!problem&&stats.valid;
 const after=profile.balance===null?null:profile.balance-(price||0);
 return <section><p className="eyebrow">AIRCRAFT ACQUISITION</p><h3>{review?"Confirm purchase":"Purchase aircraft"}</h3><div className="split"><div><small>Purchase price</small><strong>{currency(price)}</strong></div><div><small>Available funds</small><strong>{currency(profile.balance)}</strong></div><div><small>Balance after purchase</small><strong>{affordable?currency(after):"Insufficient funds"}</strong></div><div><small>Delivery airport</small><strong>{profile.homebase?profile.homebase.icao||profile.homebase.ident:"Not selected"}</strong></div></div>
 {!profile.homebase&&<><p role="alert">Choose a homebase before purchasing.</p><button onClick={()=>go("Homebase")}>Choose homebase →</button></>}
 {!aircraftDataReady(model)&&<p className="hint">Provisional aircraft: operational performance data is incomplete. Ownership is supported, but dispatch readiness is not certified. No flight operations yet.</p>}
 <label>Aircraft registration<input value={reg} maxLength={12} autoCapitalize="characters" autoCorrect="off" disabled={busy||review} placeholder="D-ABCD" onChange={e=>setReg(e.target.value.toUpperCase())}/></label>
 {reg&&problem&&<p role="alert" className="error">{problem}</p>}
 <label>Livery<select value={livery} disabled={busy||review} onChange={e=>setLivery(e.target.value)}><option value="">Unassigned — verify later</option>{options.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
 <p className="hint">Only indexed liveries for your airline and verified generic entries are offered. Registration is checked for in-game format and uniqueness, not real-world registry availability.</p>
 <CabinEditor model={model} value={cabin} onChange={setCabin} disabled={busy||review}/>
 {review?<><p>Acquire {model.name} as <strong>{registration}</strong> with {stats.total} passenger seats for {currency(price)}? The aircraft will be delivered immediately to {profile.homebase?.name}.</p><button disabled={busy} onClick={()=>setReview(false)}>Edit</button><button className="primary" disabled={busy||!allowed} onClick={async()=>{if(await act({type:"purchaseAircraft",modelId,registration,liveryId:livery||null,cabin}))onPurchased();}}>Confirm purchase</button></>:<button className="primary" disabled={busy||!allowed} onClick={()=>setReview(true)}>Review purchase →</button>}
 </section>;
}
