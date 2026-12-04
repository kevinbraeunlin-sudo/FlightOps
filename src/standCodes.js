// Static simulation-only enrichment. No external API or database.
export const CODE_LIMITS=Object.freeze({A:15,B:24,C:36,D:52,E:65,F:80});
export function aircraftCode(span){return Number.isFinite(span)&&span>0?Object.keys(CODE_LIMITS).find(c=>span<CODE_LIMITS[c])||null:null;}
export function normalizeStandRef(ref){const s=String(ref||"").toUpperCase().replace(/\s+/g,"");const m=s.match(/^([A-Z]*)(\d+)([A-Z]*)$/);return m?m[1]+Number(m[2])+m[3]:null;}
const fromGroups=groups=>Object.fromEntries(Object.entries(groups).flatMap(([code,refs])=>refs.split(" ").filter(Boolean).map(ref=>[normalizeStandRef(ref),code])));
// IFATC simulator classifications checked 2026-12-04. Only explicit, unambiguous stand IDs.
// EDDS remote exceptions 24A, 26A, 28A and overflow 71A,74A: VATSIM Germany simulation guidance.
const EDDS=fromGroups({C:"10 12 13 14 16 17 18 19 25 26 27 28 31 32 33 34 35 36 40 41 42 43 44 45 46 50 51 52 53 54 55 56 60 61 62 63 64 71 72 73 74 75",D:"9 11 15 15A 16A 24 29 30",E:"9A 24A 26A 28A",F:"71A 74A"});
const EDDF=fromGroups({C:"G1 G3 G5 H2 J2 J10 J12 J15 K2 K4 K6 V106 V107 V112 V117 V118 V134 V136 V143 V144 V155 V157 V158 V160 V162 V171A V171B V173A V173B V176 V177 V178 V266 V267 V268 V269 V270 F221 F223 F225",D:"H4 H8 J4 J8 V108 V109 V110 V111 V113 V114 V115 V116 V119 V121 V123 V125 V126 V128 V130 V163 V171 V172 V173 V174 V175 F232A F233A",E:"G2 G4 G6 G7 G8 G9 G10 G11 G12 G13 G14 G15 H6 H12 J6 J13 J17 V120 V122 V124 V127 V129 V156 V159 V161 V164 V166 V167 V168 V169 V170 F211 F212 F213 F214 F215 F216 F224 F235",F:"G16 V135 F231 F232 F233 F234"});
const data={EDDS,EDDF};
export const STAND_CODE_SOURCES=Object.freeze({EDDS:"https://www.ifatc.org/gates?code=EDDS",EDDF:"https://www.ifatc.org/gates?code=EDDF",EDDS_WIDEBODY:"https://knowledgebase.vatsim-germany.org/books/airports-langen-fir-edgg/page/general-4ph"});
export function standCapacity(airport,ref,span){
 const ident=String(airport||"").toUpperCase(),key=normalizeStandRef(ref),code=key&&Object.hasOwn(data[ident]||{},key)?data[ident][key]:null;
 const exact=Number.isFinite(span)&&span>0?span:null;
 return {maxWingspanM:exact,...(code?{standCode:code,capacitySource:ident==="EDDS"&&["24A","26A","28A","71A","74A"].includes(key)?"vatsim-simulation":"ifatc-simulation"}:{}),...(Object.hasOwn(data,ident)?{capacityCatalog:true}:{})};
}
export function capacityLabel(s){return [s.standCode?"Code "+s.standCode:null,s.maxWingspanM!=null?s.maxWingspanM+" m":null,s.capacitySource?"Simulator reference":null].filter(Boolean).join(" · ")||"Capacity unverified";}
