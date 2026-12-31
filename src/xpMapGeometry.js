import {compactPreviewStand} from "./xplaneStandAudit.js";
// Read-only rendering geometry. Never grants stand access or changes the dispatcher.
const fc=features=>({type:"FeatureCollection",features});
function feature(airportId,id,kind,geometry,extra={}){return {type:"Feature",properties:{airportId,id,source:"xplane",kind,...extra},geometry};}
const stand=(airportId,id,name,code,coordinates,heading)=>({airportId,id,label:compactPreviewStand(name,code),fullLabel:name+(code?" · "+code:""),standCode:code,heading,mapPosition:{lng:coordinates[0],lat:coordinates[1]},previewOnly:true});
function runway(airportId,r,i){
 const [a,b]=r.ends.map(e=>e.coordinates),c=Math.cos((a[1]+b[1])/2*Math.PI/180),dx=(b[0]-a[0])*c,dy=b[1]-a[1],d=Math.hypot(dx,dy),w=r.widthM;
 const ox=-dy/d*w/(2*111320*c),oy=dx/d*w/(2*111320),ring=[[a[0]+ox,a[1]+oy],[b[0]+ox,b[1]+oy],[b[0]-ox,b[1]-oy],[a[0]-ox,a[1]-oy],[a[0]+ox,a[1]+oy]];
 return feature(airportId,"xp-runway/"+i,"runway",{type:"Polygon",coordinates:[ring]},{widthM:w,ref:r.ends.map(e=>e.ident).join("/")});
}
export function xpMapFromPreview(airportId,parsed,preview,sourceSha){
 return {airportId,sourceSha,taxiways:fc([...preview.taxi.filter((_,i)=>parsed.edges[i].kind==="taxiway").map(f=>({...f,properties:{...f.properties,kind:"taxiway"}})),...preview.markings.map(f=>({...f,properties:{...f.properties,kind:"marking"}}))]),runways:fc(parsed.runways.map((r,i)=>runway(airportId,r,i))),pavement:fc(preview.pavement),stands:parsed.stands.map((s,i)=>stand(airportId,"xp-stand/"+i,s.name,s.maxCode,s.coordinates,s.headingTrue))};
}
export function xpMapFromNativePackage(item){
 const p=item?.candidate?.pack;if(p?.source!=="x-plane-apt.dat")return null;
 const airportId=p.airportId;
 return {airportId,sourceSha:item.candidate.sourceSha,taxiways:fc(p.features.filter(f=>f.kind==="taxiway"&&!f.area).map(f=>feature(airportId,f.id,"taxiway",{type:"LineString",coordinates:f.geometry.map(p=>[p.lon,p.lat])},{name:f.ref,oneway:f.oneway==="yes",maxCode:f.xpMaxCode}))),runways:fc(p.xpRunways.map((r,i)=>runway(airportId,r,i))),pavement:fc([]),stands:p.features.filter(f=>f.kind==="parking_position").map(f=>stand(airportId,f.id,f.ref,f.xpMaxCode,[f.geometry[0].lon,f.geometry[0].lat],f.xpHeading))};
}
// Prefer the verified raw display package, but never mix a changed publication
// with a source-pinned native operation. The fallback is the exact native pack.
export function chooseXpMap(raw,native){return native&&(!raw||raw.sourceSha!==native.sourceSha)?native:raw??native??null;}
export function combineXpMaps(packs){return {taxiways:fc(packs.flatMap(p=>p.taxiways.features)),runways:fc(packs.flatMap(p=>p.runways.features)),pavement:fc(packs.flatMap(p=>p.pavement.features)),stands:Object.fromEntries(packs.map(p=>[p.airportId,p.stands])),sources:Object.fromEntries(packs.map(p=>[p.airportId,p.sourceSha]))};}
