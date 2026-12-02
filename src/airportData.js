// Public-domain OurAirports records, packed for an offline browser catalog.
export const AIRPORT_SOURCE="https://davidmegginson.github.io/ourairports-data/airports.csv";
export const AIRPORT_TYPES=["large_airport","medium_airport","small_airport"];
export const TYPE_LABELS={large_airport:"Large airport",medium_airport:"Medium airport",small_airport:"Small airport"};
export function parseCSV(input){
 const rows=[];let row=[],cell="",quoted=false;
 const s=input.replace(/^\uFEFF/,"");
 for(let i=0;i<s.length;i++){const c=s[i];if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}else if(c==='"'&&cell===""){quoted=true;}else if(c===","){row.push(cell);cell="";}else if(c==="\n"||c==="\r"){if(c==="\r"&&s[i+1]==="\n")i++;row.push(cell);if(row.some(x=>x!==""))rows.push(row);row=[];cell="";}else cell+=c;}
 if(quoted)throw Error("Unterminated quoted CSV field");
 if(cell!==""||row.length){row.push(cell);rows.push(row);}return rows;
}
const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const countryNames=new Map();
export function countryName(code,locale="en"){const k=locale+":"+code;if(!countryNames.has(k)){let n=code;try{n=new Intl.DisplayNames([locale],{type:"region"}).of(code)||code;}catch{}countryNames.set(k,n);}return countryNames.get(k);}
export function buildAirportData(csv,generatedAt){
 const [header,...rows]=parseCSV(csv);if(!header)throw Error("Empty airport CSV");
 const col=Object.fromEntries(header.map((h,i)=>[h,i]));
 for(const k of ["id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","iso_country","municipality","scheduled_service","gps_code","iata_code","local_code"])if(!(k in col))throw Error("Missing airport field "+k);
 const airports=[],seen=new Set();
 for(const r of rows){const g=k=>r[col[k]]??"",type=g("type");if(!AIRPORT_TYPES.includes(type))continue;const id=Number(g("id")),lat=Number(g("latitude_deg")),lng=Number(g("longitude_deg")),elev=Number(g("elevation_ft"));if(!Number.isSafeInteger(id)||id<=0||seen.has(id)||!g("ident")||!g("name")||!g("latitude_deg").trim()||!g("longitude_deg").trim()||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)continue;
 seen.add(id);
 airports.push([id,g("ident"),g("icao_code"),g("iata_code"),g("gps_code"),g("local_code"),g("name"),g("municipality"),g("iso_country"),type,lat,lng,g("elevation_ft").trim()&&Number.isFinite(elev)?elev:null,g("scheduled_service")==="yes"?1:0,g("iso_region"),g("keywords")]);}
 airports.sort((a,b)=>a[0]-b[0]);return {schema:1,source:AIRPORT_SOURCE,generatedAt,airports};
}
export function unpackAirport(row){const [id,ident,icao,iata,gps,local,name,city,country,type,lat,lng,elevationFt,scheduled,region,keywords]=row;return {id,ident,icao,iata,gps,local,name,city,country,type,lat,lng,elevationFt,scheduled:scheduled===1,region,keywords};}
export function makeAirportIndex(data){
 if(data?.schema!==1||!Array.isArray(data.airports))throw Error("Unsupported airport database");
 const entries=data.airports.map(unpackAirport).map(a=>{const codes=[a.icao,a.iata,a.ident,a.gps,a.local].filter(Boolean).map(normalize),name=normalize(a.name),city=normalize(a.city);return {a,codes,name,city,hay:[...codes,name,city,normalize(a.country),normalize(countryName(a.country)),normalize(countryName(a.country,"de")),normalize(countryName(a.country,"es")),normalize(a.region),normalize(a.keywords)].join(" ")};});
 const priority=a=>(a.scheduled?3:0)+(a.type==="large_airport"?2:a.type==="medium_airport"?1:0);
 const collator=new Intl.Collator("en");entries.sort((a,b)=>priority(b.a)-priority(a.a)||collator.compare(a.a.name,b.a.name)||a.a.id-b.a.id);
 const byId=new Map(entries.map(e=>[e.a.id,e.a]));return {entries,byId,generatedAt:data.generatedAt};
}
export function airportSearch(index,query="",filters={},limit=60){
 const q=normalize(query),tokens=q.split(" ").filter(Boolean),type=filters.type||"all",scheduled=!!filters.scheduled;
 const cap=Math.max(1,Math.min(250,limit)),ranks=[100,80,70,55,30,0],buckets=new Map(ranks.map(r=>[r,[]]));let total=0;
 for(const e of index.entries){const a=e.a;if(type!=="all"&&a.type!==type||scheduled&&!a.scheduled)continue;let rank=0;if(q){if(e.codes.includes(q))rank=100;else if(e.codes.some(c=>c.startsWith(q)))rank=80;else if(e.name===q||e.city===q)rank=70;else if(e.name.startsWith(q)||e.city.startsWith(q))rank=55;else if(tokens.every(t=>e.hay.includes(t)))rank=30;else continue;}total++;const b=buckets.get(rank);if(b.length<cap)b.push(a);}
 return {total,airports:ranks.flatMap(r=>buckets.get(r)).slice(0,cap)};
}
export function airportView(a){if(!a||!Number.isFinite(a.lng)||!Number.isFinite(a.lat))return null;return {lng:a.lng,lat:a.lat,zoom:15};}
