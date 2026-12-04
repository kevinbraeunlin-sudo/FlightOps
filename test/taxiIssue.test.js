import test from "node:test";import assert from "node:assert/strict";
import {hasTaxiOutIssue} from "../src/operationsOverview.js";
test("taxi fallback is a distinct actionable operations issue",()=>{assert.equal(hasTaxiOutIssue({reason:"Taxi-out estimated: no usable assigned stand / runway path"}),true);assert.equal(hasTaxiOutIssue({reason:"Taxi-out estimated: departure airport data not loaded"}),true);assert.equal(hasTaxiOutIssue({reason:""}),false);assert.equal(hasTaxiOutIssue(null),false);});
