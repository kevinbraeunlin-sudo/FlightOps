import test from "node:test";
import assert from "node:assert/strict";
import {PRIMARY_NAV,FLIGHT_TABS,FLEET_TABS,MORE_GROUPS,SETUP_TABS,canonicalPage,permittedPage,mainWorkspace,workspaceTabs,airportReturnPage,pageTitle} from "../src/workspaceNavigation.js";
test("primary workspaces expose one canonical entry for each active management area",()=>{
 assert.deepEqual(PRIMARY_NAV.map(t=>t.id),["Map","Flights","Fleet","More"]);
 assert.equal(canonicalPage("Operations"),"Flights");
 assert.equal(canonicalPage("Schedule"),"Routes");assert.equal(canonicalPage("Ground operations"),"Aircraft types");assert.equal(permittedPage("Ground operations",{founded:true}),"Aircraft types");assert.equal(permittedPage("Schedule",{founded:true}),"Routes");assert.ok(!FLIGHT_TABS.some(t=>t.id==="Schedule"));
 for(const t of FLIGHT_TABS){assert.equal(mainWorkspace(t.id),"Flights");assert.equal(workspaceTabs(t.id),FLIGHT_TABS);assert.equal(permittedPage(t.id,{founded:true}),t.id);}
 for(const t of FLEET_TABS){assert.equal(mainWorkspace(t.id),"Fleet");assert.equal(workspaceTabs(t.id),FLEET_TABS);}
 const ids=MORE_GROUPS.flatMap(g=>g.ids);assert.equal(new Set(ids).size,ids.length);
 for(const id of ids){assert.equal(mainWorkspace(id),"More");assert.equal(permittedPage(id,{founded:true}),id);}
 assert.equal(pageTitle("Operations"),"Flight operations");assert.equal(mainWorkspace("Search"),"Map");
});
test("setup navigation and unknown destinations cannot open invalid management pages",()=>{
 for(const t of SETUP_TABS)assert.equal(permittedPage(t.id),t.id);
 for(const page of ["Market","Fleet","Finance","Schedule","Network","Map","Airport","invalid"])assert.equal(permittedPage(page),"Airline");
 assert.equal(permittedPage("Map",{choosingHub:true}),"Map");assert.equal(permittedPage("Airport",{choosingHub:true}),"Airport");
 assert.equal(permittedPage("invalid",{founded:true}),"More");
});
test("airport and taxi detail retain originating workspace with safe fallbacks",()=>{
 assert.equal(airportReturnPage("Fleet",{founded:true}),"Fleet");
 assert.equal(mainWorkspace("Airport",{airportBack:"Fleet"}),"Fleet");
 assert.equal(mainWorkspace("Airport",{airportBack:"Network"}),"Flights");
 assert.equal(canonicalPage("Taxi planner"),"Network");assert.equal(permittedPage("Taxi planner",{founded:true}),"Network");assert.equal(mainWorkspace("Taxi planner",{taxiBack:"Flights"}),"Flights");
 assert.equal(mainWorkspace("Airport",{airportBack:"Airport"}),"Map");
 assert.equal(mainWorkspace("Taxi planner",{taxiBack:"Taxi planner"}),"Flights");
 assert.equal(airportReturnPage("Fleet",{choosingHub:true}),"Airline");
 assert.equal(airportReturnPage("Map",{choosingHub:true}),"Map");
});

test("management shortcuts and search resolve active pages without inventing features",async()=>{
 const {MANAGEMENT_SHORTCUTS,menuMatches}=await import("../src/workspaceNavigation.js");
 assert.deepEqual(MANAGEMENT_SHORTCUTS.map(p=>p.id),["Routes","Fleet","Network"]);
 for(const p of MANAGEMENT_SHORTCUTS)assert.equal(permittedPage(p.id,{founded:true}),p.id);
 assert.equal(menuMatches({id:"Finance",description:"Financial results"},"FINANCE"),true);
 assert.equal(menuMatches({id:"Ground Movements",description:"Aircraft towing"},"tow"),true);
 assert.equal(menuMatches({id:"Ground Movements",description:"Aircraft towing"},"Finance"),false);
 assert.equal(menuMatches({id:"Routes",description:"Open routes"},"  "),true);
});

test("legacy overview opens canonical finance only after founding",()=>{
 assert.equal(permittedPage("Overview",{founded:true}),"Finance");
 assert.equal(permittedPage("Overview",{founded:false}),"Overview");
 assert.ok(!MORE_GROUPS.some(g=>g.ids.includes("Overview")));
});

test("retired previews do not appear in the management menu or resolve to placeholder pages",()=>{
 for(const id of ["Fly","Crew","Maintenance","Service","Statistics"])assert.equal(permittedPage(id,{founded:true}),"More");
 assert.equal(permittedPage("Developer",{founded:true}),"Developer");
 assert.ok(!MORE_GROUPS.some(g=>g.ids.includes("Developer")));
 assert.deepEqual(MORE_GROUPS.flatMap(g=>g.ids),["Finance","Airline","Homebase","Ground Movements","Settings","Airport data"]);
});
