import {AIRCRAFT_ICON_PATHS} from "./aircraftIcons.js";
import {IMAGE_PATHS} from "./liveryCatalog.js";
export function resolveImportImagePath(name,kind="livery"){
 if(typeof name!=="string")return null;
 const clean=name.replaceAll("\\","/"),parts=clean.split("/");
 if(parts.some(p=>p===".."||p==="."||p==="__MACOSX")||clean.startsWith("/"))return null;
 if(kind==="aircraft"){
  const file=parts.at(-1),m=file?.match(/^([A-Za-z0-9]{3,4})\.png$/i);
  if(!m)return null;
  const path="aircraft-icons/"+m[1].toUpperCase()+".png";
  return AIRCRAFT_ICON_PATHS.has(path)?path:null;
 }
 if(kind!=="livery")return null;
 const index=parts.indexOf("images"),tail=index>=0?parts.slice(index+1):parts.slice(-2);
 if(tail.length!==2)return null;
 const path="images/"+tail[0].toUpperCase()+"/"+tail[1].toLowerCase();
 return IMAGE_PATHS.has(path)?path:null;
}
export function imageEntryLimit(kind){return kind==="aircraft"?2*1024*1024:500000;}
