import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {xpAirportTestPreview,xpStandTestRows} from '../src/xpAirportTestPreview.js';
const airport={id:43,icao:'MMMY',lat:25.778,lng:-100.107};
const source={icao:'MMMY',raw:fs.readFileSync('public/xplane-preview/MMMY/MMMY.dat','utf8'),format:1200,gitBlobSha:'a'.repeat(40),eligibleForProduction:false};
test('read-only source geometry retains exact stand identities and all actual runways',()=>{const p=xpAirportTestPreview(source,airport);assert.equal(p.stands.length,72);assert.equal(p.runways.length,2);assert.equal(p.stands.find(s=>s.id==='xp-stand/69').name,'207-208');assert.ok(p.edges.length>0&&p.viewBox.every(Number.isFinite));assert.equal(p.operational,false);assert.throws(()=>xpAirportTestPreview(source,{...airport,icao:'MMGL'}),/identity/);});
test('stand test preview cannot display results from a different source version and separates failures',()=>{const p=xpAirportTestPreview(source,airport);const record={icao:'MMMY',sourceSha:source.gitBlobSha,report:{rows:[{standId:'xp-stand/69',modelId:'777-300er',status:'passed'},{standId:'xp-stand/69',modelId:'a320neo',status:'blocked',reason:'No candidate'}],remoteAccess:[]}};assert.deepEqual(xpStandTestRows(p,{...record,sourceSha:'b'.repeat(40)}),[]);const s=xpStandTestRows(p,record).find(s=>s.id==='xp-stand/69');assert.equal(s.passed,1);assert.equal(s.blocked,1);assert.deepEqual(s.reasons,['No candidate']);assert.equal(xpStandTestRows(p,record,'777-300er').find(s=>s.id==='xp-stand/69').blocked,0);});

test('local taxiway correction is exact, source-bound, restorable and never changes raw source',async()=>{
 const {readXpTaxiwayCorrections,saveXpTaxiwayCorrection,applyXpTaxiwayCorrections}=await import('../src/xpTaxiwayCorrections.js');
 const {parseAirport}=await import('../src/xplanePreview.js');
 const {stageXpInfrastructure}=await import('../src/xplaneInfrastructureAdapter.js');
 const {surfaceEdgeAllowed}=await import('../src/airportSurfacePolicy.js');
 const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const p=xpAirportTestPreview(source,airport),edge=p.edges.find(e=>e.code==='C'||e.code==='D');assert.ok(edge);
 const raw=source.raw,records=saveXpTaxiwayCorrection(source,edge,'E',storage),corrected=xpAirportTestPreview(source,airport,records);
 assert.equal(corrected.edges.find(e=>e.id===edge.id).code,'E');
 assert.equal(corrected.edges.find(e=>e.id===edge.id).originalCode,edge.code);
 assert.equal(corrected.edges.filter(e=>e.modified).length,1);
 assert.deepEqual(readXpTaxiwayCorrections({...source,gitBlobSha:'b'.repeat(40)},storage),[]);
 const lines=source.raw.split(/\r?\n/),parsed=parseAirport(lines.slice(lines.findIndex(s=>/^1\s/.test(s)),lines.findIndex(s=>/^99\s*$/.test(s))),1200);
 const before=JSON.stringify(parsed),updated=applyXpTaxiwayCorrections(parsed,source,records);
 assert.equal(JSON.stringify(parsed),before);assert.equal(source.raw,raw);
 assert.throws(()=>applyXpTaxiwayCorrections(parsed,source,[{...records[0],from:99999999}]),/source changed/);
 const pack=stageXpInfrastructure(updated,airport,1),f=pack.features.find(f=>f.id===edge.id),graphEdge=pack.graph.edges.find(e=>e.wayId===edge.id);assert.ok(graphEdge);
 assert.equal(f.xpMaxCode,'E');assert.equal(f.xpSourceMaxCode,edge.code);assert.equal(pack.eligibleForProduction,false);
 assert.equal(surfaceEdgeAllowed(pack,graphEdge,'777-300er'),true);
 assert.equal(surfaceEdgeAllowed(pack,graphEdge,'a380-800'),false);
 assert.deepEqual(saveXpTaxiwayCorrection(source,edge,null,storage),[]);
 assert.deepEqual(xpAirportTestPreview(source,airport).edges,p.edges);
 const record={icao:'MMMY',sourceSha:source.gitBlobSha,report:{rows:[],remoteAccess:[]}};
 assert.deepEqual(xpStandTestRows(corrected,record),[]);
});

test('staged waypoint drafts use actual directed source nodes and respect size and source version',async()=>{
 const {previewXpWaypointDraft,saveXpWaypointDraft,readXpWaypointDrafts,removeXpWaypointDraft}=await import('../src/xpWaypointDraft.js');
 const p=xpAirportTestPreview(source,airport),edge=p.edges.find(e=>e.code==='E'&&p.waypointNodes.some(n=>n.id===e.sourceFrom&&!n.runway)&&p.waypointNodes.some(n=>n.id===e.sourceTo&&!n.runway));assert.ok(edge);
 const scope={standId:'xp-stand/69',modelId:'777-300er',direction:'departure',runwayEnd:'11'},anchors=[edge.sourceFrom,edge.sourceTo],path=previewXpWaypointDraft(p,anchors,scope);
 assert.deepEqual(path.sourceNodes,anchors);assert.equal(path.segments[0].wayId,edge.id);assert.equal(path.operational,false);
 assert.throws(()=>previewXpWaypointDraft({...p,edges:p.edges.map(e=>({...e,code:'C'}))},anchors,scope));
 assert.throws(()=>previewXpWaypointDraft(p,[anchors[0],anchors[0]],scope));
 const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 assert.equal(saveXpWaypointDraft(p,anchors,scope,storage).length,1);
 assert.deepEqual(readXpWaypointDrafts(p,storage)[0].anchors,anchors);
 assert.deepEqual(readXpWaypointDrafts({...p,sourceSha:'b'.repeat(40)},storage),[]);
 assert.deepEqual(removeXpWaypointDraft(p,scope,storage),[]);
});
