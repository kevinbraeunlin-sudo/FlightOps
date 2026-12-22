// Source diagram with local staged taxiway corrections. Not a ground pack.
import {parseAirport} from './xplanePreview.js';
import {applyXpTaxiwayCorrections,xpTaxiwayCorrectionKey} from './xpTaxiwayCorrections.js';
export function xpAirportTestPreview(source,airport,corrections=[]){
 if(source?.eligibleForProduction!==false||source.icao!==[airport.icao,airport.ident,airport.gps].find(c=>typeof c==='string'&&/^[A-Z][A-Z0-9]{3}$/.test(c)))throw Error('Airport source identity mismatch');
 const lines=source.raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
 if(first<0||last<=first)throw Error('Incomplete airport source');
 const parsed=applyXpTaxiwayCorrections(parseAirport(lines.slice(first,last),source.format),source,corrections);
 if((parsed.metadata?.icao_id||parsed.metadata?.icao_code||parsed.ident)!==source.icao)throw Error('Airport source identity mismatch');
 const project=([lng,lat])=>[(lng-airport.lng)*111195*Math.cos(airport.lat*Math.PI/180),(airport.lat-lat)*111195];
 const nodes=new Map(parsed.nodes.map(n=>[n.id,project(n.coordinates)])),runwayNodes=new Set(parsed.edges.filter(e=>e.kind==='runway').flatMap(e=>[e.from,e.to]));
 const edges=parsed.edges.flatMap((e,i)=>nodes.has(e.from)&&nodes.has(e.to)&&e.kind==='taxiway'?[{id:'xp-edge/'+i,sourceFrom:e.from,sourceTo:e.to,from:nodes.get(e.from),to:nodes.get(e.to),name:e.name||'',originalCode:Object.hasOwn(e,'sourceMaxCode')?e.sourceMaxCode:e.maxCode??null,code:e.maxCode??null,oneway:e.oneway,zones:e.zones||[],modified:Object.hasOwn(e,'sourceMaxCode')}]:[]);
 const runways=parsed.runways.map(r=>({from:project(r.ends[0].coordinates),to:project(r.ends[1].coordinates),width:r.widthM,name:r.ends.map(e=>e.ident).join('/')}));
 const taxiNodes=new Set(edges.flatMap(e=>[e.sourceFrom,e.sourceTo])),waypointNodes=parsed.nodes.flatMap((n,i)=>taxiNodes.has(n.id)?[{id:n.id,nativeId:i+1,point:nodes.get(n.id),lat:n.coordinates[1],lng:n.coordinates[0],runway:runwayNodes.has(n.id)}]:[]);
 const stands=parsed.stands.map((s,i)=>({id:'xp-stand/'+i,name:s.name,code:s.maxCode,kind:s.kind,heading:s.headingTrue,point:project(s.coordinates)}));
 const points=[...runways.flatMap(r=>[r.from,r.to]),...edges.flatMap(e=>[e.from,e.to]),...stands.map(s=>s.point)];
 if(!points.length||points.some(p=>!p.every(Number.isFinite)))throw Error('No usable source geometry');
 let x=Infinity,y=Infinity,x2=-Infinity,y2=-Infinity;for(const p of points){x=Math.min(x,p[0]);y=Math.min(y,p[1]);x2=Math.max(x2,p[0]);y2=Math.max(y2,p[1]);}
 const pad=Math.max(50,Math.max(x2-x,y2-y)*.04);
 return {icao:source.icao,sourceSha:source.gitBlobSha,origin:{lat:airport.lat,lng:airport.lng},correctionKey:xpTaxiwayCorrectionKey(corrections),viewBox:[x-pad,y-pad,Math.max(1,x2-x)+2*pad,Math.max(1,y2-y)+2*pad],runways,edges,stands,waypointNodes,issues:parsed.issues.length,operational:false};
}
export function xpStandTestRows(preview,record,modelId=''){
 if(!record||record.icao!==preview.icao||record.sourceSha!==preview.sourceSha||(record.correctionKey??'[]')!==(preview.correctionKey??'[]'))return [];
 const rows=record.report.rows.filter(r=>!modelId||r.modelId===modelId),remote=record.report.remoteAccess.filter(r=>!modelId||r.modelId===modelId),byStand=new Map();
 for(const row of rows){const a=byStand.get(row.standId)||{passed:0,blocked:0,excluded:0,untested:0,remoteArrival:0,remoteDeparture:0,reasons:new Set()};if(row.status==='passed')a.passed++;else if(row.status==='excluded')a.excluded++;else if(row.status==='blocked'){a.blocked++;if(row.reason)a.reasons.add(row.reason);for(const t of row.attempts||[])if(t.reason)a.reasons.add(t.reason);}else a.untested++;byStand.set(row.standId,a);}
 for(const row of remote){const a=byStand.get(row.standId);if(!a)continue;if(row.arrival?.status==='sampled')a.remoteArrival++;if(row.departure?.status==='sampled')a.remoteDeparture++;for(const reason of [row.reason,row.arrival?.reason,row.departure?.reason])if(reason)a.reasons.add(reason);}
 return preview.stands.map(s=>{const a=byStand.get(s.id);return {...s,...(a?{...a,reasons:[...a.reasons]}:{passed:0,blocked:0,excluded:0,untested:0,remoteArrival:0,remoteDeparture:0,reasons:[]})};});
}
