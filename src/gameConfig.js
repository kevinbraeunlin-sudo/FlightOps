export const OPTIONS=Object.freeze([
["dynamicDemand","Dynamic passenger demand","Demand varies by market and season."],["competition","Airline competition","Other airlines compete for passengers."],["crewLimits","Realistic crew limitations","Crew duty and rest limits."],["autoRecruit","Automatic crew recruitment","Recruit staff as fleet requirements grow."],["dynamicAssignment","Dynamic aircraft assignment","Dispatcher chooses compatible aircraft."],["maintenance","Realistic maintenance","Detailed aircraft maintenance requirements."],["disruptions","Random operational disruptions","Delays and technical disruptions."],["offlineCatchup","Offline catch-up simulation","Process elapsed operations when reopening."]
].map(([key,label,description])=>Object.freeze({key,label,description})));
const switches=(off=[])=>Object.freeze(Object.fromEntries(OPTIONS.map(o=>[o.key,!off.includes(o.key)])));
export const DIFFICULTIES=Object.freeze([
{id:"easy",label:"Easy",capital:100000000,reputation:85,description:"Generous resources and simplified operations.",settings:switches(["competition","crewLimits","maintenance","disruptions"])},
{id:"normal",label:"Normal",capital:50000000,reputation:70,description:"Balanced starting resources.",settings:switches(["crewLimits","disruptions"])},
{id:"realistic",label:"Realistic",capital:25000000,reputation:50,description:"Realistic resources and operating requirements.",settings:switches()},
{id:"hardcore",label:"Hardcore",capital:10000000,reputation:30,description:"Limited resources and challenging operations.",settings:switches()},
{id:"sandbox",label:"Sandbox",capital:null,reputation:100,description:"Unlimited funds and configurable reputation.",settings:switches(["competition","crewLimits","maintenance","disruptions"])}
].map(Object.freeze));
export function getDifficulty(id){return DIFFICULTIES.find(d=>d.id===id)||null;}
export function checkSettings(value){if(!value||typeof value!=="object"||Array.isArray(value)||OPTIONS.some(o=>typeof value[o.key]!=="boolean"))throw Error("Invalid game configuration");return Object.fromEntries(OPTIONS.map(o=>[o.key,value[o.key]]));}
export function configuration(id,settings,reputation){const d=getDifficulty(id);if(!d)throw Error("Unknown difficulty");if(!Number.isInteger(reputation)||reputation<0||reputation>100||(d.id!=="sandbox"&&reputation!==d.reputation))throw Error("Invalid starting reputation");return {difficulty:d.id,settings:checkSettings(settings),reputation};}
export function preset(id){const d=getDifficulty(id);if(!d)throw Error("Unknown difficulty");return configuration(id,d.settings,d.reputation);}
export function currency(value){return value===null?"Unlimited":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(value);}
