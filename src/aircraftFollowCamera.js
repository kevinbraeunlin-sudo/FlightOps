import {normalizeCamera,viewport,WORLD_W,WORLD_H} from "./mapCamera.js";
// Pixel offset is positive when the aircraft should appear above center.
// Use the actual popup top, not its height alone (bottom dock also takes space).
export function aircraftFollowOffset(height,popupTop,topObstruction=0){
 if(!Number.isFinite(height)||height<=0||!Number.isFinite(popupTop))return 0;
 const top=Math.max(0,Math.min(height,Number.isFinite(topObstruction)?topObstruction:0));
 const bottom=Math.max(0,Math.min(height,popupTop));
 // Aim in the middle of the visible corridor; even in a short viewport
 // prefer a point above the popup over an obstructed central marker.
 const upper=Math.min(bottom,top+24),lower=Math.max(upper,bottom-44);
 const target=bottom>top+24?(upper+lower)/2:Math.max(0,bottom-12);
 return Math.max(0,height/2-Math.min(height/2,target));
}
export function offlineFollowCamera(camera,pose,offsetY,width,height){
 const base=normalizeCamera(camera,width,height),v=viewport(base,width,height);
 return normalizeCamera({...base,x:(pose.lng+180)/360*WORLD_W,y:(90-pose.lat)/180*WORLD_H+offsetY*v.scale},width,height);
}

// A manual zoom must finish before the follow camera may change center again.
// Keep pinch ownership until ALL fingers are lifted; the last finger is not
// a new pan. Use an injectable clock for deterministic tests.
export function createFollowInteraction(clock=Date.now){
 let count=0,pinch=false,until=0,zooming=false,revision=0;
 const hold=(ms=180)=>{until=Math.max(until,clock()+ms);};
 return {
  touch(n){const was=count;count=Math.max(0,n);if(count>=2&&!pinch){pinch=true;revision++;}if(was&&count===0){if(pinch)hold();pinch=false;}},
  manualZoom(ms=400){revision++;hold(ms);},
  zoomStart(){if(!zooming)revision++;zooming=true;},
  zoomEnd(){zooming=false;hold(100);},
  revision(){return revision;},
  canCenter(){return count===0&&!zooming&&clock()>=until;},
  canPan(){return !pinch&&count<2;},
  reset(){count=0;pinch=false;zooming=false;until=0;revision++;}
 };
}
