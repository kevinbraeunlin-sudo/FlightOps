import test from 'node:test';
import assert from 'node:assert/strict';
import {offset} from '../src/runwayPlanning.js';
import {liveGroundPath,liveRunwayIntrusion,livePose,runwayBarriers} from '../src/liveAircraftGround.js';
import {verifyXpDepartureCrossings,xpDepartureBlockedRunwayNodes} from '../src/xpDepartureCrossingPreflight.js';
const o={id:1,lat:48.69,lng:9.22},p=(x,y)=>offset(offset(o,90,x/1852),0,y/1852);
const feature=(ref,y,i)=>({id:'xp-runway/'+i,kind:'runway',ref,nodeIds:[i*2+1,i*2+2],geometry:[p(-1800,y),p(1800,y)].map(q=>({lat:q.lat,lon:q.lng}))});
const data={features:[feature('09/27',0,0),feature('10/28',300,1),feature('11/29',1000,2)]},barriers=runwayBarriers(data,o),model='a320neo';
test('fallback keeps final runway blocked apart from entry; does not add edges',()=>{
 const before=JSON.stringify(data);
 assert.deepEqual(xpDepartureBlockedRunwayNodes(data,data.features[2],5),[1,2,3,4,6]);
 assert.deepEqual(xpDepartureBlockedRunwayNodes(data,data.features[2],5,true),[6]);
 assert.equal(JSON.stringify(data),before);
});
test('native preflight verifies two transverse crossings and retains final departure hold',()=>{
 const path=liveGroundPath([p(0,-200),p(0,600),p(0,1000),p(100,1000)],model,22.5),result=verifyXpDepartureCrossings(path,barriers,o,'11');
 assert.equal(result.status,'verified');assert.equal(result.first.kind,'runway crossing required');assert.equal(result.hold.kind,'holding point');
 assert.deepEqual(result.crossings.map(c=>c.key),['09/27','10/28']);
 for(const c of result.crossings)assert.deepEqual(liveRunwayIntrusion(livePose(path,c.clearM),model,o,barriers),[]);
 assert.ok(result.hold.distance>result.crossings[1].clearM);
});
test('direct route keeps original hold and rejected incomplete crossing cannot authorize taxi',()=>{
 const direct=liveGroundPath([p(0,600),p(0,1000),p(100,1000)],model,22.5),a=verifyXpDepartureCrossings(direct,barriers,o,'11');
 assert.equal(a.status,'verified');assert.deepEqual(a.crossings,[]);assert.deepEqual(a.first,a.hold);
 const bad=liveGroundPath([p(0,-200),p(0,0),p(100,0)],model,22.5);
 assert.equal(verifyXpDepartureCrossings(bad,barriers,o,'11').status,'blocked');
});
