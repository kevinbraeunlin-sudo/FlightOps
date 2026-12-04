import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT_ICON_PATHS,aircraftIconPath,aircraftIconSize} from "../src/aircraftIcons.js";
test("all 14 Airbus types have unique icon paths",()=>{assert.equal(AIRCRAFT_ICON_PATHS.size,14);assert.equal(aircraftIconPath("A388"),"aircraft-icons/A388.png");assert.equal(aircraftIconPath("B738"),null);});
test("physical airport scale, readable minimum and heading",()=>{const a=aircraftIconSize("A388",.5,450);assert.equal(a.heightPx,145.14);assert.ok(Math.abs(a.widthPx-159.5)<1e-8);assert.equal(a.rotationDeg,90);assert.equal(aircraftIconSize("A318",1000,-90).heightPx,24);assert.equal(aircraftIconSize("A318",1000,-90).rotationDeg,270);assert.equal(aircraftIconSize("A318",0),null);});
