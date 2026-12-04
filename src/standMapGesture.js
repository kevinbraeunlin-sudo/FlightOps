// SVG default xMidYMid meet: keep the world point beneath the moving pinch midpoint.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function standGesture(points){
 const [p,q]=points;if(!p)return null;
 return q?{x:(p.x+q.x)/2,y:(p.y+q.y)/2,distance:Math.max(1,Math.hypot(p.x-q.x,p.y-q.y))}:{x:p.x,y:p.y,distance:0};
}
export function standGestureCamera(camera,from,to,rect,bounds){
 const zoom=clamp(camera.zoom*(from.distance&&to.distance?to.distance/from.distance:1),1,32);
 const scale=Math.max(bounds.w/rect.width,bounds.h/rect.height);
 const old=scale/camera.zoom,next=scale/zoom,ox=rect.left+rect.width/2,oy=rect.top+rect.height/2;
 return {zoom,center:[camera.center[0]+(from.x-ox)*old-(to.x-ox)*next,camera.center[1]+(from.y-oy)*old-(to.y-oy)*next]};
}
