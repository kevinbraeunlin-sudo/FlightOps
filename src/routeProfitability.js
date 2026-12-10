// Read-only directional route performance from the actual arrival ledger.
export function routeProfitability(records,{from=-Infinity,to=Infinity}={}){
 const groups=new Map();
 for(const r of records){
  const x=r.settlement;if(!x||r.actual?.IN==null||x.at<from||x.at>=to)continue;
  const key=r.originId+":"+r.destinationId;
  let g=groups.get(key);
  if(!g){g={key,originId:r.originId,destinationId:r.destinationId,flights:0,passengers:0,seats:0,revenue:0,costs:0,net:0};groups.set(key,g);}
  g.flights++;g.passengers+=Object.values(r.booking.transported).reduce((a,b)=>a+b,0);g.seats+=r.demand.seats;
  g.revenue+=x.revenue;g.costs+=Object.values(x.costs).reduce((a,b)=>a+b,0);g.net+=x.net;
 }
 return [...groups.values()].map(g=>({...g,loadFactor:g.seats?g.passengers/g.seats:null,margin:g.revenue?g.net/g.revenue:null,averageNet:g.net/g.flights})).sort((a,b)=>b.net-a.net||a.key.localeCompare(b.key));
}
