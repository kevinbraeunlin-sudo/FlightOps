// Source-specific local authoring and explicit contour audit. No live authority.
import {parseAirport,previewXpAirport} from './xplanePreview.js';
import {xpContourSurface,auditXpContourPath,xpContourMovementBlocker} from './xplaneFleetContourAudit.js';
import {planManualPushback} from './manualPushback.js';
import {getAircraft} from './aircraft.js';
export function manualXpPushbackSurface(source,airport){
 if(!source||source.eligibleForProduction!==false||!/^[a-f0-9]{40}$/.test(source.gitBlobSha||''))throw Error('Verified source required');
 const lines=source.raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
 if(first<0||last<=first)throw Error('Incomplete airport source');
 const parsed=parseAirport(lines.slice(first,last),source.format),ref={...airport,icao:source.icao};
 const geometry=previewXpAirport(parsed,ref.id,ref);
 const origin={lat:ref.lat,lng:ref.lng},surface=xpContourSurface(geometry,origin);
 return {surface,sourceSha:source.gitBlobSha,icao:source.icao,pavement:geometry.pavement.map(f=>f.geometry.coordinates.map(r=>r.map(c=>{const p=surface.xy(c);return [p.x,-p.y];})))};
}
export function buildXpManualPushbackDraft(preview,standId,modelId,waypoints){
 if(preview?.operational!==false)throw Error('Staging preview required');
 const stand=preview.stands.find(s=>s.id===standId);
 if(!stand||!Number.isFinite(stand.heading))throw Error('Select mapped stand with known heading');
 const plan=planManualPushback({x:stand.point[0],y:stand.point[1],heading:stand.heading},waypoints,modelId);
 return {...plan,icao:preview.icao,sourceSha:preview.sourceSha,correctionKey:preview.correctionKey,standId,modelId,waypoints:plan.poses.slice(1),status:'draft',operational:false};
}
export function auditXpManualPushback(draft,geometry){
 if(draft?.icao!==geometry?.icao||draft.sourceSha!==geometry.sourceSha||draft.operational!==false)throw Error('Pushback source mismatch');
 const model=getAircraft(draft.modelId);
 const samples=draft.samples.map(p=>({coordinates:geometry.surface.ll({x:p.x,y:-p.y}),heading:p.heading,s:p.s}));
 const contour=auditXpContourPath(model,samples,geometry.surface,true);
 const blocker=xpContourMovementBlocker(contour);
 return {status:blocker?'blocked':'contour-sampled',...(blocker?{reason:blocker}:{}),contour,nativeControllerVerified:false,forwardTaxiVerified:false,operational:false};
}
function key(preview){if(!/^[A-Z][A-Z0-9]{3}$/.test(preview?.icao||'')||!/^[a-f0-9]{40}$/.test(preview?.sourceSha||''))throw Error('Invalid source identity');return 'flightops-xp-manual-pushback:'+preview.icao+':'+preview.sourceSha;}
export function readManualPushbackDrafts(preview,storage=globalThis.localStorage){
 if(!storage)return [];
 const rows=JSON.parse(storage.getItem(key(preview))??'[]');
 if(!Array.isArray(rows)||rows.length>100)throw Error('Invalid pushback drafts');
 return rows;
}
export function saveManualPushbackDraft(preview,standId,modelId,waypoints,storage=globalThis.localStorage){
 if(!storage)throw Error('Local storage unavailable');
 const draft=buildXpManualPushbackDraft(preview,standId,modelId,waypoints),rows=readManualPushbackDrafts(preview,storage).filter(r=>r.standId!==standId||r.modelId!==modelId);
 if(rows.length>=100)throw Error('Pushback draft limit reached');
 rows.push({standId,modelId,waypoints:draft.waypoints,correctionKey:preview.correctionKey,sourceSha:preview.sourceSha,status:'draft',operational:false});
 storage.setItem(key(preview),JSON.stringify(rows));return rows;
}
export function removeManualPushbackDraft(preview,standId,modelId,storage=globalThis.localStorage){
 if(!storage)throw Error('Local storage unavailable');
 const rows=readManualPushbackDrafts(preview,storage).filter(r=>r.standId!==standId||r.modelId!==modelId);
 storage.setItem(key(preview),JSON.stringify(rows));return rows;
}
