// Read-only activation preparation. Candidate readiness is not admission.
export const NATIVE_ACTIVATION_SCOPE=Object.freeze({
 MMMX:Object.freeze([
  Object.freeze({modelId:"777-300er",standId:"xp-stand/57",label:"T2 Gate 67",departure:"05R",arrival:"23L"}),
  Object.freeze({modelId:"787-9",standId:"xp-stand/46",label:"T2 Gate 57A",departure:"05R",arrival:"23L"}),
  Object.freeze({modelId:"a320-200",standId:"xp-stand/10",label:"T1 Gate 10",departure:"05L",arrival:"23R"})
 ]),
 MMMY:Object.freeze([
  Object.freeze({modelId:"777-300er",standId:"xp-stand/69",label:"207-208",departure:"11",arrival:"29"}),
  Object.freeze({modelId:"787-9",standId:"xp-stand/13",label:"F03",departure:"11",arrival:"29"}),
  Object.freeze({modelId:"a320-200",standId:"xp-stand/10",label:"F11",departure:"11",arrival:"29"})
 ])
});
// Exact next integration slice, never included in the published activation
// registry or its package digests until operational acceptance.
export const NATIVE_MUNICH_VERIFICATION_SCOPE=Object.freeze({
 MMMX:Object.freeze(NATIVE_ACTIVATION_SCOPE.MMMX.slice(0,2)),
 EDDM:Object.freeze([
  Object.freeze({modelId:"777-300er",standId:"xp-stand/102",label:"Terminal 2 224X",departure:"08L",arrival:"08L"}),
  Object.freeze({modelId:"787-9",standId:"xp-stand/115",label:"Apron 2 Satellite 250",departure:"08L",arrival:"08L"})
 ])
});
export const NATIVE_MUNICH_VERIFICATION_SOURCES=Object.freeze({
 MMMX:Object.freeze({airportId:4731,sourceSha:"9432ed6df74ff9c82b62c0c666503f4f485a3104"}),
 EDDM:Object.freeze({airportId:2218,sourceSha:"51c2cf2e61bf02ece70d603e4f0cf3872a8ae984"})
});
const airportCode=a=>String(a?.icao||a?.ident||a?.gps||"").toUpperCase();
const point=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p?.lng)&&Math.abs(p.lng)<=180;
const near=(a,b)=>point(a)&&point(b)&&Math.hypot((a.lat-b.lat)*111195,(a.lng-b.lng)*111195*Math.cos(a.lat*Math.PI/180))<=.1;
const heading=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs((a-b+540)%360-180)<=5;
export function nativeCatalogueAirport(rows,icao){
 const matches=rows.filter(a=>airportCode(a)===icao);
 if(matches.length!==1||!Number.isSafeInteger(matches[0].id)||matches[0].id<=0||!point(matches[0])||!Number.isFinite(matches[0].elevationFt)||matches[0].scheduled!==true)throw Error("Missing unique scheduled catalogue identity for "+icao);
 return matches[0];
}
export function nativeActivationCandidate(airport,sourceSha,pack,procedures,scope=NATIVE_ACTIVATION_SCOPE[airportCode(airport)]??NATIVE_MUNICH_VERIFICATION_SCOPE[airportCode(airport)]){
 if(!scope?.length||!/^[a-f0-9]{40}$/.test(sourceSha)||pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false||pack.airportId!==airport.id||pack.code!==airportCode(airport)||pack.lat!==airport.lat||pack.lng!==airport.lng||!Array.isArray(procedures))throw Error("Native activation source/airport mismatch");
 const allowed=[],blocked=[];
 for(const p of scope){
  const feature=pack.features.find(f=>f.id===p.standId&&f.kind==="parking_position"),matches=procedures.filter(r=>r.modelId===p.modelId&&r.standId===p.standId);
  const row=matches.length===1?matches[0]:null,d=row?.departure,a=row?.arrival,s=a?.stands?.find(x=>x.id===p.standId),connections=a?.connections?.find(x=>x.standId===p.standId)?.connections;
  const validPointList=x=>Array.isArray(x)&&x.length>=2&&x.every(point);
  const common=r=>r?.status==="ready"&&r.operational===false&&r.productionReady===false&&r.airportId===airport.id&&r.fetchedAt===pack.fetchedAt&&r.modelId===p.modelId;
  const identity=feature?.ref===p.label&&d?.stand?.id===p.standId&&d.stand.label===p.label&&s?.label===p.label&&s.xpArrivalOnly===true&&near(s.position,d.stand.position)&&heading(s.heading,d.stand.heading);
  const ready=identity&&common(d)&&common(a)&&d.code===pack.code&&a.icao===pack.code&&d.towerTrial===true&&d.runwayEnd===p.departure&&d.taxi?.runwayEnd===p.departure&&validPointList(d.reverse)&&validPointList(d.taxi?.points)&&near(d.reverse[0],s.position)&&near(d.reverse.at(-1),d.taxi.points[0])&&validPointList(s.accessPath)&&near(s.accessPath[0],s.position)&&connections?.some(c=>c.runwayEnd===p.arrival&&Array.isArray(c.nodes)&&c.nodes.length>=2&&c.nodes.at(-1)===s.nodeId&&c.nodes.every(n=>Object.hasOwn(pack.graph.nodes,n)));
  if(!ready){blocked.push({...p,reason:row?.reason??"Exact native departure and independent arrival preflight incomplete"});continue;}
  allowed.push({modelId:p.modelId,standId:p.standId,runwayEnd:p.departure,direction:"departure"},{modelId:p.modelId,standId:p.standId,runwayEnd:p.arrival,direction:"arrival"});
 }
 return {schema:1,airportId:airport.id,icao:pack.code,sourceSha,pack,procedures,combinations:allowed,blocked,status:blocked.length?"incomplete":"candidate-ready",operational:false,productionReady:false};
}
// Caller must verify bytes first. Registry match alone is not movement authority.
export function matchNativeActivation(candidate,verifiedPackageSha,airport,admission){
 const e=admission.entryFor(airport);
 if(!e||!/^[a-f0-9]{64}$/.test(verifiedPackageSha)||e.packageSha!==verifiedPackageSha||e.sourceSha!==candidate?.sourceSha||candidate?.airportId!==airport.id||candidate?.icao!==airportCode(airport)||candidate?.status!=="candidate-ready"||candidate?.blocked?.length!==0||candidate?.operational!==false||candidate?.productionReady!==false||candidate.pack?.source!=="x-plane-apt.dat"||candidate.pack?.airportId!==airport.id||candidate.pack?.code!==candidate.icao)return null;
 const key=x=>JSON.stringify([x.modelId,x.standId,x.runwayEnd,x.direction]);
 const available=new Set(candidate.combinations.map(key));
 if(!e.combinations.every(x=>available.has(key(x))))return null;
 return {airportId:airport.id,sourceSha:e.sourceSha,packageSha:e.packageSha,combinations:e.combinations.map(x=>({...x})),status:"registry-matched",movementAuthority:false};
}
