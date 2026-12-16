import React,{createContext,useContext,useState,useRef,useMemo} from "react";
import type {Profile} from "./AirlineSetup";
import {previewAircraftCart,cartAction} from "./fleet.js";
import {getAircraft} from "./aircraft.js";
import {orderQuote} from "./aircraftOrder.js";
import {cabinStats} from "./cabin.js";
import {currency} from "./gameConfig.js";
type Order={modelId:string;maxTaxiSpeedKt?:number;registrations:string[];deliveryStandIds:string[];liveryId:string|null;cabin:Record<string,{count:number;style:string}>;options:Record<string,string>;makeAirlineStandard:boolean};
type State={owner:string;orders:Order[]};
const Context=createContext<{state:State;setState:React.Dispatch<React.SetStateAction<State>>}|null>(null);
export function AircraftCartProvider({children}:{children:React.ReactNode}){
 const [state,setState]=useState<State>({owner:"",orders:[]});
 return <Context.Provider value={{state,setState}}>{children}</Context.Provider>;
}
export function useAircraftCart(profile:Profile){
 const ctx=useContext(Context);
 if(!ctx)throw Error("Aircraft cart provider missing");
 const owner=profile.airlineIcao+":"+profile.createdAt+":"+profile.homebase?.id;
 const orders=useMemo(()=>ctx.state.owner===owner?ctx.state.orders:[],[ctx.state,owner]);
 const {preview,error}=useMemo(()=>{try{return {preview:previewAircraftCart(profile,orders),error:""};}catch(e){return {preview:null,error:e instanceof Error?e.message:String(e)};}},[profile,orders]);
 const add=(order:Order)=>{
  try{const next=[...orders,order];previewAircraftCart(profile,next);ctx.setState({owner,orders:next});return true;}catch{return false;}
 };
 const remove=(index:number)=>ctx.setState(old=>old.owner===owner?{owner,orders:old.orders.filter((_,i)=>i!==index)}:old);
 const clear=()=>ctx.setState(old=>old.owner===owner?{owner,orders:[]}:old);
 return {orders,preview,error,add,remove,clear};
}
export function AircraftCart({profile,busy,act,onComplete,checkoutDisabled=false}:{checkoutDisabled?:boolean;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;onComplete?:()=>void}){
 const cart=useAircraftCart(profile),[checking,setChecking]=useState(false),[error,setError]=useState(""),lock=useRef(false);
 if(!cart.orders.length)return null;
 const count=cart.orders.reduce((n,o)=>n+o.registrations.length,0);
 const total=cart.orders.reduce((n,o)=>n+orderQuote(getAircraft(o.modelId),o.cabin,o.options).total*o.registrations.length,0);
 return <section className="homebase-summary"><div className="compact-title"><h3>Aircraft cart</h3><strong>{count} aircraft</strong></div><small>Not yet purchased. Configure more aircraft or confirm the entire cart.</small>
 {cart.orders.map((o,i)=>{const model=getAircraft(o.modelId),price=orderQuote(model,o.cabin,o.options).total*o.registrations.length;return <div className="homebase-summary" key={o.registrations.join("|")}><div className="compact-title"><strong>{o.registrations.length} × {model.name}</strong><strong>{currency(price)}</strong></div><small>{cabinStats(model,o.cabin).total} seats · {o.maxTaxiSpeedKt!=null?o.maxTaxiSpeedKt+" kt taxi · ":""} {Object.entries(o.cabin).filter(([,v])=>v.count>0).map(([k,v])=>k+" "+v.count).join(" · ")}</small><details><summary>Registrations &amp; delivery</summary><small>{o.registrations.join(" · ")}</small><small>{o.deliveryStandIds.join(" · ")}</small></details><button disabled={busy||checking} onClick={()=>{cart.remove(i);setError("");}}>Remove configuration</button></div>;})}
 <div className="compact-title"><span>Total purchase price</span><strong>{currency(total)}</strong></div><div className="compact-title"><span>Balance after checkout</span><strong>{cart.preview?currency(cart.preview.profile.unlimitedTestFunds?null:cart.preview.profile.balance):"Check cart"}</strong></div>
 {cart.error&&<p role="alert" className="error">{cart.error}</p>}{error&&<p role="alert" className="error">{error}</p>}
 <button className="primary" disabled={busy||checking||checkoutDisabled||!cart.preview||!profile.homebase} onClick={async()=>{if(lock.current||!confirm("Purchase all "+count+" aircraft for "+currency(total)+"?"))return;lock.current=true;setChecking(true);setError("");try{const ok=await act(cartAction(cart.orders));if(ok){cart.clear();onComplete?.();}else setError("Checkout not completed. Your cart is retained; check the save message, budget and delivery stands.");}finally{lock.current=false;setChecking(false);}}}>Purchase all · {currency(total)}</button>
 <button disabled={busy||checking} onClick={()=>{if(confirm("Empty the aircraft cart? No aircraft have been purchased."))cart.clear();}}>Empty cart</button><small>All orders are checked again together. No partial purchase if any line fails. Cart drafts remain while navigating this session; reloading discards them.</small></section>;
}
