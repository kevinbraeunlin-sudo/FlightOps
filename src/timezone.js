// Fixed offsets are stored separately from IANA airport time zones.
export const OFFSET_MINUTES=Object.freeze(Array.from(new Set([...Array.from({length:27},(_,i)=>(i-12)*60),-570,-210,-150,210,270,330,345,390,525,570,630,765,825])).sort((a,b)=>a-b));
export function offsetLabel(minutes){if(minutes===0)return "UTC";return "UTC"+(minutes<0?"-":"+")+String(Math.floor(Math.abs(minutes)/60)).padStart(2,"0")+":"+String(Math.abs(minutes)%60).padStart(2,"0");}
export const FIXED_ZONES=Object.freeze(OFFSET_MINUTES.map(offsetLabel));
export function fixedMinutes(zone){if(zone==="UTC")return 0;if(typeof zone!=="string"||!FIXED_ZONES.includes(zone))return null;const m=/^UTC([+-])(\d{2}):(\d{2})$/.exec(zone);return (m[1]==="-"?-1:1)*(Number(m[2])*60+Number(m[3]));}
export function validateZone(zone){if(typeof zone!=="string"||zone.length>80||!zone)throw Error("Invalid time zone");if(fixedMinutes(zone)!==null)return zone;if(/^UTC[+-]/i.test(zone))throw Error("Unsupported UTC offset");new Intl.DateTimeFormat("en",{timeZone:zone}).format(0);return zone;}
// Use explicit date fields rather than dateStyle/timeStyle to avoid WebKit formatting differences.
const pad=n=>String(n).padStart(2,"0");
const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function localParts(ms,zone){
 const fixed=fixedMinutes(zone);
 if(fixed!==null){const d=new Date(ms+fixed*60000);return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),hour:d.getUTCHours(),minute:d.getUTCMinutes(),second:d.getUTCSeconds()};}
 const formatter=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
 const p={};for(const item of formatter.formatToParts(ms)){if(item.type!=="literal")p[item.type]=Number(item.value);}
 if(p.hour===24)p.hour=0;
 if(!["year","month","day","hour","minute","second"].every(k=>Number.isFinite(p[k])))throw Error("Unable to format time zone "+zone);
 return p;
}
export function formatZone(ms,zone,style="both"){const p=localParts(ms,zone);const date=p.day+" "+months[p.month-1]+" "+p.year,time=pad(p.hour)+":"+pad(p.minute)+":"+pad(p.second);return style==="date"?date:style==="time"?time:date+" · "+time;}
export function zoneOffset(ms,zone){const fixed=fixedMinutes(zone);if(fixed!==null)return offsetLabel(fixed);const p=localParts(ms,zone);const local=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);return offsetLabel(Math.round((local-Math.floor(ms/1000)*1000)/60000));}
