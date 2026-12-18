import {AIRCRAFT_ICON_PATHS,aircraftIconFilenamePath} from "./aircraftIcons.js";
import {IMAGE_PATHS} from "./liveryCatalog.js";
import {GROUND_VEHICLE_ICON_PATHS} from "./groundVehicles.js";
export function resolveImportImagePath(name,kind="livery"){
 if(typeof name!=="string")return null;
 const clean=name.replaceAll("\\","/"),parts=clean.split("/");
 if(parts.some(p=>p===".."||p==="."||p==="__MACOSX")||clean.startsWith("/"))return null;
 if(kind==="aircraft"){
  const file=parts.at(-1),m=file?.match(/^([A-Za-z0-9]{3,4})\.png$/i),crj=file?.match(/^CRJ[-_ ]?(200|700|900|1000)\.png$/i),dash=file?.match(/^DASH[-_ ]?8[-_ ]?(100|200|300|Q?400)\.png$/i);
  const direct=aircraftIconFilenamePath(file);if(direct)return direct;
  if(!m&&!crj&&!dash)return null;
  const icao=crj?({"200":"CRJ2","700":"CRJ7","900":"CRJ9","1000":"CRJX"})[crj[1]]:dash?({"100":"DH8A","200":"DH8B","300":"DH8C","400":"DH8D","Q400":"DH8D"})[dash[1].toUpperCase()]:m[1].toUpperCase();
  const path="aircraft-icons/"+icao+".png";
  return AIRCRAFT_ICON_PATHS.has(path)?path:null;
 }
 if(kind==="ground"){
  const path="ground-vehicle-icons/"+parts.at(-1)?.toLowerCase();
  return GROUND_VEHICLE_ICON_PATHS.has(path)?path:null;
 }
 if(kind!=="livery")return null;
 const index=parts.indexOf("images"),tail=index>=0?parts.slice(index+1):parts.slice(-2);
 if(tail.length!==2)return null;
 const path="images/"+tail[0].toUpperCase()+"/"+tail[1].toLowerCase();
 return IMAGE_PATHS.has(path)?path:null;
}
export function imageEntryLimit(kind){return kind==="aircraft"||kind==="ground"?2*1024*1024:500000;}
