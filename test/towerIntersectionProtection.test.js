import test from 'node:test';
import assert from 'node:assert/strict';
import {departureIntersectionKeys,intersectionOwnerConflict,departureIntersectionOwners} from '../src/towerIntersectionProtection.js';
const box=(x,y,w=10,h=10)=>({x,y,w,h});
const conflict=(a,b)=>a.some(p=>b.some(q=>Math.abs(p.x-q.x)<=p.w+q.w&&Math.abs(p.y-q.y)<=p.h+q.h));
const corridor=[box(0,0,100,10)];
const a='11/29',b='16/34',c='09/27';
test('Crossing is a physical runway identity, deduplicated across segments',()=>{
 assert.deepEqual(departureIntersectionKeys(a,[{key:a,shape:box(0,0)},{key:b,shape:box(20,0)},{key:b,shape:box(20,5)},{key:c,shape:box(0,500)}],corridor,conflict),[b]);
});
test('No crossing means no extra reservation',()=>assert.deepEqual(departureIntersectionKeys(a,[{key:c,shape:box(0,500)}],corridor,conflict),[]));
test('Unknown intersecting runway identity fails closed',()=>assert.equal(departureIntersectionKeys(a,[{key:null,shape:box(20,0)}],corridor,conflict),null));
test('A foreign runway owner blocks crossing even with no geometry (go-around)',()=>assert.equal(intersectionOwnerConflict({key:a,crossedRunwayKeys:[b]},{key:b,shapes:[]}),true));
test('Mutual and shared crossing intents cannot line up into a deadlock',()=>{
 assert.equal(intersectionOwnerConflict({key:b},{key:a,crossedRunwayKeys:[b]}),true);
 assert.equal(intersectionOwnerConflict({key:a,crossedRunwayKeys:[c]},{key:b,crossedRunwayKeys:[c]}),true);
});
test('Independent runway and same runway follower preserve existing logic',()=>{
 assert.equal(intersectionOwnerConflict({key:a,crossedRunwayKeys:[b]},{key:c}),false);
 assert.equal(intersectionOwnerConflict({key:a,crossedRunwayKeys:[b]},{key:a,crossedRunwayKeys:[b]}),false);
 assert.equal(intersectionOwnerConflict({key:a},{key:b}),false);
});
const primary={id:1,airportId:43,key:a,ident:'11',crossedRunwayKeys:[b,b,a],shapes:corridor,fullShapes:corridor,grantedAt:5000};
test('No foreign runway ownership while merely lined up',()=>{
 for(const stage of ['Line-up','Line-up ready','Handoff']) assert.deepEqual(departureIntersectionOwners({...primary,stage}),[]);
});
test('Takeoff and initial climb reserve crossing until handoff, including replay',()=>{
 for(const stage of ['Takeoff','Initial climb']){
 const o=departureIntersectionOwners(JSON.parse(JSON.stringify({...primary,stage})));
 assert.equal(o.length,1);assert.equal(o[0].key,b);assert.equal(o[0].airportId,43);assert.equal(o[0].id,1);assert.equal(o[0].stage,'Runway crossing');assert.deepEqual(o[0].shapes,corridor);
 }
 assert.deepEqual(departureIntersectionOwners({...primary,stage:'Handoff'}),[]);
});
test('Legacy saved plans without crossing metadata remain supported',()=>assert.deepEqual(departureIntersectionOwners({stage:'Takeoff',key:a}),[]));
