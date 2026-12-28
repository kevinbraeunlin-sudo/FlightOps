// Shared workspace navigation. Navigation is transient UI state, never save data.
export const PRIMARY_NAV=Object.freeze([{id:"Map",icon:"◉",label:"Map"},{id:"Flights",icon:"⇄",label:"Flights"},{id:"Fleet",icon:"✈",label:"Fleet"},{id:"More",icon:"☰",label:"More"}]);
export const FLIGHT_TABS=Object.freeze([{id:"Flights",label:"Today"},{id:"Routes",label:"Routes"},{id:"Network",label:"Airports"}]);
export const FLEET_TABS=Object.freeze([{id:"Fleet",label:"My fleet"},{id:"Market",label:"Aircraft market"},{id:"Aircraft types",label:"Aircraft types"}]);
export const SETUP_TABS=Object.freeze([{id:"Airline",icon:"✈",label:"Airline"},{id:"Overview",icon:"▦",label:"Overview"},{id:"Developer",icon:"⌘",label:"Simulation"},{id:"Settings",icon:"⚙",label:"Settings"}]);
const setupPages=SETUP_TABS.map(t=>t.id);
export const MORE_GROUPS=Object.freeze([
 {title:"Airline",ids:["Finance","Airline","Homebase"],collapsed:false},
 {title:"Operations",ids:["Ground Movements"],collapsed:false},
 {title:"Settings",ids:["Settings"],collapsed:false},
 {title:"Airport data",ids:["Airport data"],collapsed:true}
]);
// Developer is deliberately reached through Settings rather than duplicated in More.
const internalPages=["Developer"];
export const canonicalPage=id=>id==="Operations"?"Flights":id==="Schedule"?"Routes":id==="Ground operations"?"Aircraft types":id==="Taxi planner"?"Network":id;
export function permittedPage(id,{founded=false,choosingHub=false}={}){
 const page=founded&&id==="Overview"?"Finance":canonicalPage(id);
 if(!founded)return setupPages.includes(page)||choosingHub&&["Map","Search","Airport"].includes(page)?page:"Airline";
 return [...PRIMARY_NAV.map(t=>t.id),...FLIGHT_TABS.map(t=>t.id),...FLEET_TABS.map(t=>t.id),...MORE_GROUPS.flatMap(g=>g.ids),...internalPages,"Search","Airport"].includes(page)?page:"More";
}
export function mainWorkspace(id,{airportBack="Map",taxiBack="Network"}={}){
 const page=canonicalPage(id);
 if(page==="Airport")return mainWorkspace(["Airport","Taxi planner"].includes(airportBack)?"Map":airportBack);
 if(page==="Taxi planner")return mainWorkspace(["Airport","Taxi planner"].includes(taxiBack)?"Network":taxiBack);
 if(["Map","Search"].includes(page))return "Map";
 if(FLIGHT_TABS.some(t=>t.id===page))return "Flights";
 if(FLEET_TABS.some(t=>t.id===page))return "Fleet";
 return "More";
}
export function workspaceTabs(id){
 const page=canonicalPage(id);
 return FLIGHT_TABS.some(t=>t.id===page)?FLIGHT_TABS:FLEET_TABS.some(t=>t.id===page)?FLEET_TABS:[];
}
export function pageTitle(id){
 return ({More:"Airline management",Developer:"Simulation & diagnostics",Airport:"Airport details",Search:"Airport search",Flights:"Flight operations",Routes:"Routes",Schedule:"Weekly schedule",Market:"Aircraft market",Fleet:"Fleet",Network:"Airports"})[canonicalPage(id)]??canonicalPage(id);
}
export function airportReturnPage(source,{founded=false,choosingHub=false}={}){
 const page=canonicalPage(source);
 return permittedPage(["Airport","Taxi planner"].includes(page)?"Map":page,{founded,choosingHub});
}

// Shortcuts are UI navigation only and reuse existing page IDs.
export const MANAGEMENT_SHORTCUTS=Object.freeze([
 {id:"Routes",label:"Routes",icon:"⇄",description:"Open routes and plan flights"},
 {id:"Fleet",label:"My fleet",icon:"✈",description:"Aircraft and calendars"},
 {id:"Network",label:"Airports",icon:"◎",description:"Airport and network configuration"}
]);
export function menuMatches(page,query){
 const q=String(query??"").trim().toLowerCase();
 return !q||[page.id,page.description,page.label].filter(Boolean).join(" ").toLowerCase().includes(q);
}
