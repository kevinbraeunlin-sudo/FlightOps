export const WORLD_W=1000,WORLD_H=500,MIN_ZOOM=1,MAX_ZOOM=16;
export const DEFAULT_CAMERA=Object.freeze({x:500,y:250,zoom:1});
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function viewport(camera,width,height){
 const w=Math.max(1,width),h=Math.max(1,height),scale=Math.max(WORLD_W/w,WORLD_H/h)/camera.zoom;
 return {width:w*scale,height:h*scale,scale};
}
export function normalizeCamera(camera,width,height){
 const zoom=clamp(Number.isFinite(camera.zoom)?camera.zoom:1,MIN_ZOOM,MAX_ZOOM),v=viewport({zoom},width,height);
 const bound=(n,total,size)=>size>=total?total/2:clamp(Number.isFinite(n)?n:total/2,size/2,total-size/2);
 return {zoom,x:bound(camera.x,WORLD_W,v.width),y:bound(camera.y,WORLD_H,v.height)};
}
export function panCamera(camera,dx,dy,width,height){
 const v=viewport(camera,width,height);return normalizeCamera({...camera,x:camera.x-dx*v.scale,y:camera.y-dy*v.scale},width,height);
}
export function zoomCamera(camera,zoom,oldPoint,newPoint,width,height){
 const z=clamp(zoom,MIN_ZOOM,MAX_ZOOM),a=viewport(camera,width,height),b=viewport({zoom:z},width,height);
 const wx=camera.x+(oldPoint.x-width/2)*a.scale,wy=camera.y+(oldPoint.y-height/2)*a.scale;
 return normalizeCamera({zoom:z,x:wx-(newPoint.x-width/2)*b.scale,y:wy-(newPoint.y-height/2)*b.scale},width,height);
}
export function gesture(points){if(!points.length)return null;const p=points[0],q=points[1];return q?{x:(p.x+q.x)/2,y:(p.y+q.y)/2,distance:Math.max(1,Math.hypot(p.x-q.x,p.y-q.y))}:{x:p.x,y:p.y,distance:0};}
