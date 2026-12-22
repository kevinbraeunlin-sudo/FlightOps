import test from 'node:test';
import assert from 'node:assert/strict';
import {getAircraft} from '../src/aircraft.js';
import {auditXpContourPath,xpContourMovementBlocker} from '../src/xplaneFleetContourAudit.js';
import {buildXpObstacleProbe} from '../src/xplaneObstacleDiagnostics.js';
const model=getAircraft('747-8'),samples=[{coordinates:[0,0],heading:0,s:0},{coordinates:[0,4],heading:0,s:4}],xy=c=>({x:c[0],y:c[1]});
const surface={xy,paved:p=>Math.abs(p.x)<15,runway:()=>false,obstacles:buildXpObstacleProbe([],xy)};
test('wing/engine lateral overhang is information, not a pavement movement block',()=>{
 const contour=auditXpContourPath(model,samples,surface,true);
 assert.ok(contour.coupledOutside>0);
 assert.equal(contour.overhangOnly,contour.coupledOutside);
 assert.equal(contour.centerlineOutside,0);assert.equal(contour.tugOutside,0);
 assert.equal(xpContourMovementBlocker(contour),null);
 assert.equal(contour.obstacleClearance,'unverified');assert.equal(contour.operational,false);
});
test('same full wing shape still detects obstacle and runway intrusion outside pavement',()=>{
 const obstacle={id:'wing-obstacle',ring:[[19,-30],[35,-30],[35,15],[19,15]]};
 const c=auditXpContourPath(model,samples,{...surface,obstacles:buildXpObstacleProbe([obstacle],xy)},true);
 assert.ok(c.obstacleOverlap>0);assert.equal(xpContourMovementBlocker(c),'mapped-obstacle-overlap');
 const runway=auditXpContourPath(model,samples,{...surface,runway:p=>p.x>18},true);
 assert.ok(runway.runwayOverlap>0);assert.equal(xpContourMovementBlocker(runway),'runway-overlap');
});
test('nonlateral pavement problems and incomplete evidence remain blockers',()=>{
 const c=auditXpContourPath(model,samples,surface,true);
 for(const [patch,reason] of [[{centerlineOutside:1},'centerline-off-pavement'],[{tugOutside:1},'tug-envelope-overhang'],[{coupledOutside:c.overhangOnly+1},'other-envelope-overhang'],[{overhangOnly:undefined},'contour-evidence-missing']])assert.equal(xpContourMovementBlocker({...c,...patch}),reason);
 assert.equal(xpContourMovementBlocker({status:'missing-dimensions'}),'contour-evidence-missing');
 const off=auditXpContourPath(model,samples,{...surface,paved:()=>false},true);
 assert.equal(xpContourMovementBlocker(off),'centerline-off-pavement');
});
