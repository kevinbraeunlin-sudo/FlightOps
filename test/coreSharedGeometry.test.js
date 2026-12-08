import test from "node:test";
import assert from "node:assert/strict";
import {physicalRunway} from "../src/runwayIdentity.js";
import {physicalRunway as legacyIdentity} from "../src/runwayReservations.js";
import {metersPerPixel, metricRunwayPixels} from "../src/runwayMapGeometry.js";
import {metersPerPixel as legacyScale} from "../src/dispatcher.js";
test("physical runway identity is shared with the legacy public export", () => {
  assert.equal(physicalRunway, legacyIdentity);
  for (const [end, expected] of [["07","07/25"],["25","07/25"],["08L","08L/26R"],["26R","08L/26R"],["18","18/36"],["36","18/36"],["invalid",null]]) assert.equal(physicalRunway(end), expected);
});
test("metric map scale is shared and independent of dispatch", () => {
  assert.equal(metersPerPixel, legacyScale);
  for (const lat of [0,48.69,80]) for (const z of [0,14,20]) {
    assert.ok(Math.abs(metricRunwayPixels(45,lat,z)*metersPerPixel(lat,z)-45)<1e-8);
    assert.equal(metersPerPixel(lat,z,256),2*metersPerPixel(lat,z,512));
  }
});
