import test from "node:test";
import assert from "node:assert/strict";
import {runwayBarriers,liveShape,liveShapesConflict} from "../src/liveAircraftGround.js";
const origin={id:4731,icao:"MMMX",lat:19.435822,lng:-99.07033};
const threshold={lat:19.427600860595703,lng:-99.09049987792969,heading:59.4};
const way={id:"way/515699222",kind:"runway",ref:"05L/23R",geometry:[{lat:19.4276253,lon:-99.0904019},{lat:19.4296909,lon:-99.0866973}]};
test("reviewed MMMX endpoint extends existing runway protection without changing runway centreline or width",()=>{
 const data={icao:"MMMX",features:[way]},before=JSON.stringify(data);
 const [fixed]=runwayBarriers(data,origin),[normal]=runwayBarriers({...data,icao:"EDDM"},origin);
 const q={...liveShape(threshold,"a321neo",origin),halfLength:.1,halfWidth:.1};
 assert.equal(fixed.key,"05L/23R");
 assert.equal(fixed.shape.halfLength,normal.shape.halfLength+2);
 assert.deepEqual({...fixed.shape,halfLength:normal.shape.halfLength},normal.shape);
 assert.equal(liveShapesConflict([q],[fixed.shape]),true);
 assert.equal(liveShapesConflict([q],[normal.shape]),false);
 assert.equal(JSON.stringify(data),before);
 const shifted={...way,geometry:[{lat:19.4277,lon:-99.0904},way.geometry[1]]};
 assert.deepEqual(runwayBarriers({icao:"MMMX",features:[shifted]},origin),runwayBarriers({icao:"EDDM",features:[shifted]},origin));
});
