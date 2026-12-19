import {AIRCRAFT_PROFILES} from "./aircraftProfiles.js";
import {BOEING_ICON_TYPES} from "./boeingProfiles.js";
const types={BCS3:"a220-300",A318:"a318-100",A319:"a319-100",A320:"a320-200",A20N:"a320neo",A321:"a321-200",A21N:"a321neo",A332:"a330-200",A333:"a330-300",A338:"a330-800neo",A339:"a330-900neo",A359:"a350-900",A35K:"a350-1000",A388:"a380-800",CRJ2:"crj-200",CRJ7:"crj-700",CRJ9:"crj-900",CRJX:"crj-1000",DH8A:"dash-8-100",DH8B:"dash-8-200",DH8C:"dash-8-300",DH8D:"dash-8-q400",...BOEING_ICON_TYPES};
// Display-only reference dimensions: MHI CRJ family product page.
// https://www.mhi.com/business/products-services/aviation/aircraft-aftermarket-service/crj
// CRJ900 already has an operational profile; keep that same geometry.
// No operational profile is implied by these display dimensions.
const displayGeometry=Object.freeze({"crj-200":{lengthM:26.77,wingspanM:21.21},"crj-700":{lengthM:32.3,wingspanM:23.2},"crj-1000":{lengthM:39.1,wingspanM:26.2},
 // Dash 8 reference geometry, display only; DH8A/B share silhouette.
 "dash-8-100":{lengthM:22.25,wingspanM:25.89},"dash-8-200":{lengthM:22.25,wingspanM:25.89},"dash-8-300":{lengthM:25.68,wingspanM:27.43},"dash-8-q400":{lengthM:32.83,wingspanM:28.42}});
// Distinct variants, existing ICAO storage keys preserved.
const variantRows=[["a220-100","BCS1"],["a319neo","A19N"],["a321lr",null],["a321xlr",null],["a340-200","A342"],["a340-300","A343"],["a340-500","A345"],["a340-600","A346"],["a300b2",null],["a300b4",null],["a300-600",null],["a300-600r",null],["a310-200",null],["a310-300",null],["a320-100",null],["a350-900ulr",null],["e170","E170"],["e175","E75L"],["e190","E190"],["e195","E195"],["e190-e2","E290"],["e195-e2","E295"],["erj-135","E135"],["erj-140","E140"],["erj-145","E145"],["emb-120","E120"],["717-200","B712"],["737-900er",null],["737-max-8-200",null],["707-120b","B701"],["707-320",null],["707-320b",null],["727-100","B721"],["727-200",null],["727-200-advanced",null]];
const variantIds=new Set(variantRows.map(([id])=>id));
const variantCodes=Object.fromEntries(variantRows.filter(([,icao])=>icao).map(([id,icao])=>[icao,id]));
const legacyByModel=Object.fromEntries(Object.entries(types).map(([icao,id])=>[id,icao]));
const normalizeName=s=>String(s||"").toLowerCase().replace(/^(airbus|embraer|boeing)[-_ ]*/,"").replace(/[-_ ]/g,"");
const aliases=new Map();
for(const id of [...Object.keys(legacyByModel).filter(id=>id.startsWith("a")), ...variantIds])aliases.set(normalizeName(id),id);
for(const [alias,id] of [["a300b4600","a300-600"],["a300b4600r","a300-600r"],["a330800","a330-800neo"],["a330900","a330-900neo"],["emb120brasilia","emb-120"],["7378200","737-max-8-200"],["7378max200","737-max-8-200"],["727200adv","727-200-advanced"],["707100","707-120b"]])aliases.set(alias,id);
export const AIRCRAFT_ICON_PATHS=new Set([...Object.keys(types).map(icao=>"aircraft-icons/"+icao+".png"),...variantRows.map(([id])=>"aircraft-icons/"+id+".png")]);
export function aircraftIconFilenamePath(file){
 if(typeof file!=="string"||!/^[-_ a-z0-9]+\.png$/i.test(file))return null;
 const stem=file.slice(0,-4),code=stem.toUpperCase();
 if(Object.hasOwn(types,code))return "aircraft-icons/"+code+".png";
 const id=aliases.get(normalizeName(stem))??variantCodes[code];
 return id?aircraftIconPath(id):null;
}
// Bundled assets are fallbacks; imported icons always take precedence.
export function bundledAircraftIcon(path){return path==="aircraft-icons/A388.png"?"aircraft-icons/A388-v2.svg":null;}
// CRJ900's imported PNG has substantial transparent padding. Measure the
// visible silhouette, not the canvas aspect ratio. Keep all other types on
// the original rendering path and keep the original IndexedDB blob intact.
export function opaqueIconBounds(rgba,width,height){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||rgba.length!==width*height*4)return null;
 let left=width,top=height,right=-1,bottom=-1;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(rgba[(y*width+x)*4+3]>0){
  if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;
 }
 return right<left?null:{x:left,y:top,width:right-left+1,height:bottom-top+1};
}
export async function trimTransparentIcon(blob){
 if(typeof document==="undefined"||typeof Image==="undefined")return blob;
 const source=URL.createObjectURL(blob);
 try{
  const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=source;});
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>8*1024*1024)return blob;
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return blob;
  ctx.drawImage(image,0,0);
  const bounds=opaqueIconBounds(ctx.getImageData(0,0,w,h).data,w,h);
  if(!bounds||bounds.width===w&&bounds.height===h)return blob;
  const cropped=document.createElement("canvas");cropped.width=bounds.width;cropped.height=bounds.height;
  const out=cropped.getContext("2d");if(!out)return blob;
  out.drawImage(canvas,bounds.x,bounds.y,bounds.width,bounds.height,0,0,bounds.width,bounds.height);
  return await new Promise(resolve=>cropped.toBlob(b=>resolve(b||blob),"image/png"));
 }catch{return blob;}finally{URL.revokeObjectURL(source);}
}
// Keep a single source-selection policy across online, offline and preview renderers.
export async function resolveAircraftIcon(path,readImage,baseUrl,createObjectURL=blob=>URL.createObjectURL(blob)){
 if(!path)return "";
 const blob=await Promise.resolve().then(()=>readImage(path)).catch(()=>null);
 if(!blob)return baseUrl+(bundledAircraftIcon(path)||path);
 return createObjectURL(/^(?:aircraft-icons\/)(?:CRJ9|DH8[ABCD])\.png$/.test(path)?await trimTransparentIcon(blob):blob);
}
export function aircraftIconPath(icao,modelId=null){const id=String(modelId??icao??"").toLowerCase();if(variantIds.has(id))return "aircraft-icons/"+id+".png";const code=legacyByModel[id]??String(icao||"").toUpperCase();if(variantCodes[code])return "aircraft-icons/"+variantCodes[code]+".png";const p="aircraft-icons/"+code+".png";return AIRCRAFT_ICON_PATHS.has(p)?p:null;}
// metersPerPixel is supplied by the active map at the aircraft location.
// At wide zoom retain the readable minimum; optional airport detail magnification
// smoothly increases to 1.5x at 0.5 m/px, returning to true scale at 0.125 m/px.
// A common multiplier preserves the relative dimensions of aircraft types.
export function airportDetailMagnification(mpp){
 if(!Number.isFinite(mpp)||mpp<=0)return 1;
 return 1+0.5*Math.max(0,1-Math.abs(Math.log2(mpp/0.5))/2);
}
export function aircraftIconSize(icao,metersPerPixel,heading=0,{minLengthPx=24,wingtip,detailZoom=false,ground=false,aglFt,modelId=null}={}){
 const key=String(modelId??icao??"").toLowerCase(),code=String(icao||"").toUpperCase(),id=Object.hasOwn(AIRCRAFT_PROFILES,key)||Object.hasOwn(displayGeometry,key)?key:types[code]??variantCodes[code],a=AIRCRAFT_PROFILES[id]??displayGeometry[id];if(!a||!Number.isFinite(metersPerPixel)||metersPerPixel<=0)return null;
 const span=a.geometryNote&&wingtip==="sharklet"?35.8:a.wingspanM;
 // Ground symbols share a scale floor referenced to the A321, rather than a per-type length floor.
 // Ground aircraft must match airport geometry at detail zoom; magnification would create artificial wing overlaps.
 const groundLength=a.lengthM*Math.max(minLengthPx/AIRCRAFT_PROFILES["a321-200"].lengthM,1/metersPerPixel);
 const airLength=Math.max(minLengthPx,a.lengthM*(detailZoom?airportDetailMagnification(metersPerPixel):1)/metersPerPixel);
 // Blend to the ground scale during the last 1000 ft AGL, rather than snapping
 // at the airborne flag change. Never apply artificial magnification on the ground.
 const t=ground?0:Number.isFinite(aglFt)?Math.max(0,Math.min(1,aglFt/1000)):1;
 const blend=t*t*(3-2*t);
 const lengthPx=groundLength+(airLength-groundLength)*blend;
 return {widthPx:lengthPx*span/a.lengthM,heightPx:lengthPx,rotationDeg:Number.isFinite(heading)?((heading%360)+360)%360:0};
}
