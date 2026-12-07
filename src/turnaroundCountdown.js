// Remaining simulated service time, not a wall-clock duration.
export function turnaroundCountdown(tail,at){
 if(tail?.status!=="Turnaround"||!Number.isFinite(tail.readyAt)||!Number.isFinite(at)||tail.last?.groundArrival?.blocked)return null;
 const start=tail.last?.arrival;if(!Number.isFinite(start)||tail.readyAt<=start||at<start||at>=tail.readyAt)return null;
 const remaining=Math.max(0,Math.ceil((tail.readyAt-at)/1000)),hours=Math.floor(remaining/3600),minutes=Math.floor(remaining%3600/60),seconds=remaining%60;
 const pad=x=>String(x).padStart(2,"0");
 return {kind:tail.service?.mode==="arrival"?"Arrival service":"Turnaround",remainingSeconds:remaining,label:hours?pad(hours)+":"+pad(minutes)+":"+pad(seconds):pad(minutes)+":"+pad(seconds),progress:Math.max(0,Math.min(1,(at-start)/(tail.readyAt-start))),readyAt:tail.readyAt};
}

export const DEPARTURE_PREPARATION_MS=30*60000;
export function departureCountdown(flight,at,airlineIcao="",provisional=false){
 if(!flight||flight.aircraftId==null||!Number.isFinite(at)||!Number.isFinite(flight.departure))return null;
 const left=flight.departure-at;if(left<=0||left>DEPARTURE_PREPARATION_MS)return null;
 const remainingSeconds=Math.ceil(left/1000),pad=x=>String(x).padStart(2,"0");
 return {kind:"Departure prep",routeId:flight.routeId,scheduled:flight.scheduled,remainingSeconds,label:pad(Math.floor(remainingSeconds/60))+":"+pad(remainingSeconds%60),progress:1-left/DEPARTURE_PREPARATION_MS,readyAt:flight.departure,number:airlineIcao+flight.number,route:(flight.origin.iata||flight.origin.ident)+"–"+(flight.destination.iata||flight.destination.ident),provisional};
}
