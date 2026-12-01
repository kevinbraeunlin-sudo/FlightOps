import React,{useState} from "react";
import {AIRLINES,getAirline,searchAirlines,flagFor} from "./airlines.js";
export default function AirlineSetup({draft,busy,onContinue,onEdit}:{draft:{airlineIcao:string;step:string}|null;busy:boolean;onContinue:(icao:string)=>void;onEdit:()=>void}){
 const [query,setQuery]=useState(""),[selected,setSelected]=useState(draft?.airlineIcao||"");
 const airline=getAirline(selected),confirmed=getAirline(draft?.airlineIcao);
 const results=searchAirlines(query);
 return <div className="setup">
 <div className="steps" aria-label="Setup progress">{["Airline","Difficulty","Settings","Review"].map((label,i)=><div className={i===(confirmed?1:0)?"current":confirmed&&i===0?"complete":""} key={label}><span>{confirmed&&i===0?"✓":i+1}</span><small>{label}</small></div>)}</div>
 {confirmed?<section><p className="eyebrow">STEP 2 OF 4</p><h2>Airline selected</h2><div className="airline-summary"><span className="flag">{flagFor(confirmed.countryCode)}</span><div><h3>{confirmed.name}</h3><small>{confirmed.icao} · {confirmed.iata} · {confirmed.country}</small></div></div><p>Your selection is saved on this device. Difficulty and general game settings will become available in v0.0.2b. No airline has been founded and no starting capital has been assigned yet.</p><button disabled={busy} onClick={()=>{setSelected(confirmed.icao);onEdit();}}>← Change airline</button></section>:<>
 <section><p className="eyebrow">STEP 1 OF 4</p><h2>Select your airline</h2><p>Choose a real airline from our starter catalog of Infinite Flight liveries.</p><label>Search by airline, code or country<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Aeroméxico, AMX, Mexico…" autoComplete="off"/></label><small aria-live="polite">{results.length} of {AIRLINES.length} airlines</small></section>
 {airline&&<section className="selection-summary"><small>Selected airline</small><h3>{flagFor(airline.countryCode)} {airline.name} · {airline.icao}</h3></section>}
 <div className="airline-list" role="group" aria-label="Airlines">{results.map(a=><button type="button" className={"airline-row "+(selected===a.icao?"selected":"")} aria-pressed={selected===a.icao} key={a.icao} onClick={()=>setSelected(a.icao)}><span className="flag" aria-hidden="true">{flagFor(a.countryCode)}</span><span className="airline-text"><strong>{a.name}</strong><small>{a.icao} · {a.iata} · {a.country}</small></span><span aria-hidden="true" className="selection-mark">{selected===a.icao?"✓":"○"}</span></button>)}</div>
 {!results.length&&<section><p>No airlines match your search.</p><button onClick={()=>setQuery("")}>Clear search</button></section>}
 <div className="setup-action"><button className="primary" disabled={!airline||busy} onClick={()=>onContinue(selected)}>Continue to difficulty →</button><small>Starter catalog · additional airlines and fleet details in later builds.</small></div>
 </>}</div>;
}
