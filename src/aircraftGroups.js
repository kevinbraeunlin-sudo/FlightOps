export function aircraftFamily(a){
 const id=a.id;
 if(/^a31[89]-|^a32[01]-/.test(id))return "A320 Family";
 if(/^(a32[01]neo|a319neo|a321lr|a321xlr)/.test(id))return "A320neo Family";
 if(/^a330.*neo/.test(id))return "A330neo Family";
 if(id.startsWith("737-max-"))return "737 MAX Family";
 if(/^e(190|195)-e2$/.test(id))return "E-Jets E2 Family";
 if(/^e(170|175|190|195)$/.test(id))return "E-Jet Family";
 if(/^erj-/.test(id))return "ERJ Family";
 if(/^crj-/.test(id))return "CRJ Family";
 if(/^dash-8/.test(id))return "Dash 8 Family";
 if(/^777/.test(id))return "777 Family";
 const m=id.match(/^(a\d{3}|7\d{2}|dc-10|md-11|c-130)/);
 return m?m[1].toUpperCase()+" Family":a.model;
}
export function groupAircraft(records){
 const groups=new Map();
 for(const a of records){const family=aircraftFamily(a);if(!groups.has(family))groups.set(family,[]);groups.get(family).push(a);}
 return [...groups].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true})).map(([family,models])=>({family,models}));
}
