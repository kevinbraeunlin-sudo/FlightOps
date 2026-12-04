import test from "node:test";import assert from "node:assert/strict";
import {automaticTaxiPath,draggedTaxiVias,nearestSegment} from "../src/automaticTaxiPlanner.js";
const nodes={1:{lat:48.001,lon:10},2:{lat:48,lon:10},3:{lat:48.001,lon:10.04},4:{lat:48,lon:10.04},5:{lat:48.002,lon:10.02}};
const e=(from,to,id,lengthM)=>({from,to,wayId:"way/"+id,lengthM,kind:"taxiway"});
const data={features:[{id:"node/1",kind:"parking_position"},{id:"way/1",kind:"runway",ref:"09/27",geometry:[nodes[2],nodes[4]],nodeIds:[2,4]},...[2,3,4,5].map(i=>({id:"way/"+i,kind:"taxiway"}))],graph:{nodes,edges:[e(1,2,2,100),e(1,5,3,1500),e(5,3,4,1500),e(3,4,5,100)],positions:[{featureId:"node/1",connectedNodeIds:[1]}]}};
const req={standId:"node/1",runwayId:"way/1",runwayEnd:"09",direction:"departure",wayIds:[],speedKt:22.5};
test("direction-specific automatic runway entry",()=>{assert.equal(automaticTaxiPath(data,req).runwayNodeId,2);assert.equal(automaticTaxiPath(data,{...req,runwayEnd:"27"}).runwayNodeId,4);assert.throws(()=>automaticTaxiPath(data,{...req,runwayEnd:"18"}));});
test("drag via ordering and nearest mapped segment",()=>{assert.deepEqual(draggedTaxiVias(["way/4"],[{wayId:"way/2"},{wayId:"way/4"}],0,"way/3"),["way/3","way/4"]);assert.deepEqual(draggedTaxiVias(["way/4"],[{wayId:"way/4"}],0,"way/3"),["way/3"]);assert.equal(nearestSegment([4,1],[{a:[0,0],b:[10,0],wayId:"a"}],2).wayId,"a");assert.equal(nearestSegment([4,4],[{a:[0,0],b:[10,0]}],2),null);});
