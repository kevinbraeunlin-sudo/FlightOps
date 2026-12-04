import {parseCSV} from "./airportData.js";
export const RUNWAY_SOURCE="https://davidmegginson.github.io/ourairports-data/runways.csv";
const numeric=s=>typeof s==="string"&&s.trim()!==""&&Number.isFinite(Number(s))?Number(s):null;
const positive=s=>{const n=numeric(s);return n!==null&&n>0?n:null;};
const coordinate=(lat,lng)=>{const p={lat:numeric(lat),lng:numeric(lng)};return p.lat!==null&&p.lng!==null&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180?p:null;};
const heading=s=>{const n=numeric(s);return n!==null&&n>=0&&n<=360?n:null;};
export function buildAirportDetails(data,runwayCSV,lookupZone){
 const [header,...rows]=parseCSV(runwayCSV);if(!header)throw Error("Empty runway CSV");
 const col=Object.fromEntries(header.map((h,i)=>[h,i]));
 for(const k of ["id","airport_ref","length_ft","width_ft","surface","lighted","closed","le_ident","he_ident","le_heading_degT","he_heading_degT"])if(!(k in col))throw Error("Missing runway field "+k);
 const ids=new Set(data.airports.map(a=>a[0])),runways={},zones={},seen=new Set();let count=0;
 for(const r of rows){const g=k=>r[col[k]]??"",id=Number(g("id")),airportId=Number(g("airport_ref"));if(!ids.has(airportId)||!Number.isSafeInteger(id)||id<=0||seen.has(id))continue;seen.add(id);
  (runways[airportId]??=[]).push({id,lengthFt:positive(g("length_ft")),widthFt:positive(g("width_ft")),surface:g("surface"),lighted:g("lighted")==="1",closed:g("closed")==="1",le:g("le_ident"),he:g("he_ident"),leHeading:heading(g("le_heading_degT")),heHeading:heading(g("he_heading_degT")),lePoint:coordinate(g("le_latitude_deg"),g("le_longitude_deg")),hePoint:coordinate(g("he_latitude_deg"),g("he_longitude_deg"))});count++;}
 const zoneCache=new Map();let unknown=0;
 for(const a of data.airports){let zone=null;try{const candidates=lookupZone(a[10],a[11]);const candidate=Array.isArray(candidates)&&candidates.length===1?candidates[0]:null;if(candidate){if(!zoneCache.has(candidate)){try{new Intl.DateTimeFormat("en",{timeZone:candidate}).format(0);zoneCache.set(candidate,true);}catch{zoneCache.set(candidate,false);}}if(zoneCache.get(candidate))zone=candidate;}}catch{}
  zones[a[0]]=zone;if(!zone)unknown++;}
 return {schema:1,runways,zones,count,unknown};
}
export function detailsFor(index,details,id){const airport=index.byId.get(id);return airport?{airport,zone:details.zones[id]??null,runways:details.runways[id]??[]}:null;}

// Helipad records remain available in the source catalogue, but not fixed-wing runway counts.
export function isHelipadRecord(r){return /^H(?:$|[0-9]|[-_ ])/i.test(String(r.le||""))||/^H(?:$|[0-9]|[-_ ])/i.test(String(r.he||""));}
