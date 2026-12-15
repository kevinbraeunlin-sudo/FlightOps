import React,{useMemo,useState} from "react";
import {getAirline} from "./airlines.js";
import {fleetRows,summarizeFleet,filterFleet} from "./fleetPresentation.js";
import {FleetRecord,AircraftDetails} from "./FleetManagement";
import FleetPeakSummary from "./FleetPeakSummary";
import type {Profile} from "./AirlineSetup";
export default function FleetPage({profile,busy,act,go,openAirport,dispatch,forecast=[],now,poe=false,locked=false}:{forecast?:any[];now:number;dispatch?:any;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;go:(id:string)=>void;openAirport:(id:number)=>void;poe?:boolean;locked?:boolean}){
 const [query,setQuery]=useState(""),[selected,setSelected]=useState<number|null>(null),[type,setType]=useState("all");
 const rows=useMemo(()=>fleetRows(profile,dispatch,forecast,now,{poe}),[profile,dispatch,forecast,now,poe]),aircraft=rows.find(r=>r.aircraft.id===selected),groups=summarizeFleet(rows);
 const prefix=getAirline(profile.airlineIcao)?.iata||profile.airlineIcao;
 const filtered=filterFleet(rows,{query,type}),open=(id:number)=>{setSelected(id);window.scrollTo(0,0);};
 const total=(k:string)=>rows.filter(r=>r.category===k).length;
 if(aircraft)return <AircraftDetails key={aircraft.aircraft.id} row={aircraft} profile={profile} onBack={()=>setSelected(null)} openAirport={openAirport} go={go} busy={busy} act={act} poe={poe} locked={locked} dispatch={dispatch} forecast={forecast} now={now}/>;
 return <><section className="fleet-overview"><div className="compact-title"><h2>Fleet · {rows.length}</h2><button className="primary" disabled={busy} onClick={()=>go("Market")}>+ Buy aircraft</button></div><small>{total("parked")} parked · {total("airborne")} airborne · {total("ground")} on ground</small>{total("issue")+total("setup")+total("unknown")>0&&<small>{total("issue")} issues · {total("setup")} awaiting operations · {total("unknown")} unknown / undelivered</small>}{dispatch?.rewound||dispatch?.catchingUp?<small>Saved checkpoint · clock catching up / rewound</small>:null}{poe&&!dispatch?.active&&rows.length>0&&<button onClick={()=>go("Flights")}>Start operations →</button>}{poe&&<FleetPeakSummary profile={profile} view={dispatch} now={now} busy={busy} go={go}/>}{(rows.length>4||query)&&<input type="search" aria-label="Search fleet" value={query} placeholder="Registration, type or airport" onChange={e=>setQuery(e.target.value)}/>}
 {groups.length>1&&<label>Aircraft type<select value={type} onChange={e=>setType(e.target.value)}><option value="all">All aircraft</option>{groups.map(g=><option key={g.id} value={g.id}>{g.model?.model??g.id} ({g.rows.length})</option>)}</select></label>}</section>
 {!filtered.length?<section>{rows.length?"No matching aircraft.":"No aircraft yet. Buy an aircraft to begin."}</section>:<div className="compact-list">{filtered.map(r=><FleetRecord key={r.aircraft.id} row={r} prefix={prefix} onOpen={()=>open(r.aircraft.id)}/>)}</div>}</>;
}
