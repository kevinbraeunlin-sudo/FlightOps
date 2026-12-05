import {DEFAULT_CAMERA,WORLD_W,WORLD_H,MIN_ZOOM,MAX_ZOOM} from "./mapCamera.js";
import {DEFAULT_OSM_VIEW,normalizeOSMView} from "./osmMap.js";

const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const wrap=lng=>((lng+180)%360+360)%360-180;
const mercator=lat=>Math.log(Math.tan(Math.PI/4+clamp(lat,-85,85)*Math.PI/360))/(2*Math.PI);
const inverseMercator=y=>Math.atan(Math.sinh(2*Math.PI*y))*180/Math.PI;

// A regional view, not an airport surface view. Accepts a hub array so future
// secondary bases can use the same fitting algorithm without changing saves.
export function startupMapView(hubs,width=390,height=650){
 const valid=(hubs||[]).filter(a=>a&&Number.isFinite(a.lat)&&Math.abs(a.lat)<=90&&Number.isFinite(a.lng)&&Math.abs(a.lng)<=180);
 if(!valid.length)return {online:{...DEFAULT_OSM_VIEW},offline:{...DEFAULT_CAMERA}};
 const w=Number.isFinite(width)&&width>0?width:390,h=Number.isFinite(height)&&height>0?height:650;
 const lngs=valid.map(a=>wrap(a.lng)).sort((a,b)=>a-b),lats=valid.map(a=>a.lat);
 // Remove the largest longitude gap; the remaining arc is the shortest
 // covering interval, including hubs on opposite sides of the date line.
 let gap=-1,start=lngs[0];
 for(let i=0;i<lngs.length;i++){
  const next=i+1<lngs.length?lngs[i+1]:lngs[0]+360;
  if(next-lngs[i]>gap){gap=next-lngs[i];start=next;}
 }
 const span=360-gap,lng=wrap(start+span/2),south=Math.min(...lats),north=Math.max(...lats);
 const lo=mercator(south),hi=mercator(north),lat=inverseMercator((lo+hi)/2);
 const fit=Math.log2(Math.min(w/(512*1.6*(span/360)),h/(512*1.6*(hi-lo))));
 const online=normalizeOSMView({lng,lat,zoom:clamp(Math.floor(fit),0,9)});
 // Natural Earth is coarse and its camera cannot wrap at the date line.
 // Keep both hubs visible even there; use its existing zoom limits.
 const seam=lngs.at(-1)-lngs[0]>span+1e-8;
 const xSpan=(lngs.at(-1)-lngs[0])*WORLD_W/360,ySpan=(north-south)*WORLD_H/180;
 const scale=Math.max(WORLD_W/w,WORLD_H/h);
 const offline={x:((seam?(lngs[0]+lngs.at(-1))/2:lng)+180)*WORLD_W/360,y:(90-(south+north)/2)*WORLD_H/180,zoom:clamp(Math.min(w*scale/(1.6*xSpan),h*scale/(1.6*ySpan)),MIN_ZOOM,MAX_ZOOM)};
 return {online,offline};
}

// A stable profile identity prevents routine save/dispatcher updates from moving the map.
export function startupProfileKey(profile){
 if(!profile)return null;
 const h=profile.homebase;
 return JSON.stringify([profile.createdAt??null,h?.id??null,h?.lat??null,h?.lng??null]);
}
