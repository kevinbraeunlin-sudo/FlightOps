import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseAirport,previewXpAirport} from '../src/xplanePreview.js';
import {stageXpInfrastructure} from '../src/xplaneInfrastructureAdapter.js';
import {xpAirportTestPreview} from '../src/xpAirportTestPreview.js';
import {stageXpDepartureProcedure,resolveDepartureWaypoints} from '../src/xpDepartureProcedure.js';
import {xpSourceNodeIndex} from '../src/xplaneMandatoryTaxi.js';
import {createHash} from 'node:crypto';
const raw=readFileSync('public/xplane-preview/MMMX.dat','utf8'),lines=raw.split(/\r?\n/),first=lines.findIndex(l=>/^1\s/.test(l)),last=lines.findIndex(l=>/^99\s*$/.test(l)),format=Number(lines.find(l=>/^(1130|1200)\s/.test(l)).trim().split(/\s+/)[0]);
const airport={id:42,icao:'MMMX',lat:19.436,lng:-99.072},source=parseAirport(lines.slice(first,last),format),pack=stageXpInfrastructure(source,airport,1),preview=previewXpAirport(source,airport.id,airport);
const map=xpAirportTestPreview({raw,format,icao:'MMMX',gitBlobSha:createHash('sha1').update(raw).digest('hex'),eligibleForProduction:false},airport);
const scope={standId:'xp-stand/57',modelId:'777-300er',runwayEnd:'05R',direction:'departure'};
const run=(extra={})=>stageXpDepartureProcedure({pack,source,preview,map,...scope,...extra});
test('Gate 67 native automatic departure stays exact and an actual mapped waypoint is mandatory',()=>{
 assert.equal(source.stands[57].name,'T2 Gate 67');
 const automatic=run();assert.equal(automatic.status,'staged-departure-ready',JSON.stringify(automatic).slice(0,1200));assert.equal(automatic.departure.stand.id,scope.standId);
 assert.ok(automatic.departure.taxi.mappedNodes.length>=2);
 assert.equal(automatic.departure.taxi.routingMode,'direct-without-crossing');
 assert.deepEqual(automatic.departure.taxi.crossingPreflight,[]);
 const index=xpSourceNodeIndex(pack),byNative=new Map([...index].map(([s,n])=>[n,s]));
 // A baseline with no constraints does not expose graph nodes; request a
 // known native runway connection on the selected exact automatic route.
 const sourceNode=byNative.get(automatic.departure.taxi.runwayNodeId);assert.ok(Number.isSafeInteger(sourceNode));
 const draft={scope,sourceSha:map.sourceSha,correctionKey:map.correctionKey,anchors:[sourceNode],status:'draft',operational:false};
 assert.deepEqual(resolveDepartureWaypoints(pack,map,draft,scope),[automatic.departure.taxi.runwayNodeId]);
 const required=run({waypointDraft:draft});assert.equal(required.status,'staged-departure-ready',JSON.stringify(required).slice(0,1200));assert.equal(required.departure.taxi.runwayNodeId,automatic.departure.taxi.runwayNodeId);assert.equal(required.operational,false);
 assert.equal(run({waypointDraft:{...draft,anchors:[999999999]}}).status,'blocked');
 assert.equal(run({waypointDraft:{...draft,correctionKey:'stale'}}).status,'blocked');
 assert.equal(run({waypointDraft:{...draft,scope:{...scope,standId:'xp-stand/25'}}}).status,'blocked');
});
test('Gate 26 B748 remains explicit blocked case; no substitute stand or Code E self taxi waiver',()=>{
 assert.equal(source.stands[25].name,'T1 Gate 26');
 const result=run({standId:'xp-stand/25',modelId:'747-8'});
 assert.equal(result.status,'blocked');assert.equal(result.operational,false);
 assert.equal(pack.xpGate26Sequence.forwardAllowed,false);
 console.log('GATE26 DIAGNOSTIC',JSON.stringify({status:result.status,reason:result.reason,towAllowed:pack.xpGate26Sequence.towAllowed,forwardAllowed:pack.xpGate26Sequence.forwardAllowed,crossings:pack.xpGate26Sequence.crossings,contour:pack.xpGate26Sequence.contour,envelope:pack.xpGate26Sequence.envelope}));
});
