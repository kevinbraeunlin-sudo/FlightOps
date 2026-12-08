// Display only. Physical dimensions are independent of zoom, aircraft icons,
// and the wider simulation runway protection area.
const R=40075016.686,metresPerDegree=R/360;
export function runwayWidthM(feature,catalogue=[]){
 const names=String(feature?.ref||"").toUpperCase().split(/[\s/;,]+/).filter(Boolean);
 const found=catalogue.filter(r=>names.includes(String(r.le).toUpperCase())||names.includes(String(r.he).toUpperCase()));
 const width=found.length===1?found[0].widthFt*.3048:NaN;
 return Number.isFinite(width)&&width>=8&&width<=150?width:45;
}
export function metersPerPixel(lat, zoom, tileSize = 512) {
  return R * Math.max(.01, Math.cos(lat * Math.PI / 180)) / (tileSize * 2 ** zoom);
}
export function metricRunwayPixels(widthM, lat, zoom) {
  return widthM / metersPerPixel(lat, zoom);
}
export function runwayWidthExpression(lat,widthM=45){
 // Interpolate exponentially in zoom, not linearly in pixels; no upper
 // clamp before the maximum supported map zoom. Overview minimum only.
 return ["interpolate",["exponential",2],["zoom"],0,1,14,Math.max(1,metricRunwayPixels(widthM,lat,14)),20,Math.max(1,metricRunwayPixels(widthM,lat,20))];
}
export function cachedRunwayGeometry(ground,catalogue={}){
 const features=[];
 for(const [airportId,data] of Object.entries(ground||{}))for(const f of data?.features||[]){
  if(f.kind!=="runway"||f.area||!Array.isArray(f.geometry)||f.geometry.length<2||f.geometry.some(p=>!Number.isFinite(p.lat)||!Number.isFinite(p.lon)))continue;
  const width=runwayWidthM(f,catalogue[airportId]||[]);
  for(let i=1;i<f.geometry.length;i++){
   const a=f.geometry[i-1],b=f.geometry[i],lat=(a.lat+b.lat)/2,c=Math.cos(lat*Math.PI/180),dx=(b.lon-a.lon)*c,dy=b.lat-a.lat,l=Math.hypot(dx,dy);
   if(l<1e-10||c<.01)continue;
   const ox=-dy/l*width/(2*metresPerDegree*c),oy=dx/l*width/(2*metresPerDegree);
   const coords=[[a.lon+ox,a.lat+oy],[b.lon+ox,b.lat+oy],[b.lon-ox,b.lat-oy],[a.lon-ox,a.lat-oy],[a.lon+ox,a.lat+oy]];
   features.push({type:"Feature",properties:{airportId:Number(airportId),id:f.id,widthM:width,ref:f.ref||""},geometry:{type:"Polygon",coordinates:[coords]}});
  }
 }
 return {type:"FeatureCollection",features};
}
