export function pinchMap(start,current,baseScale,min=1,max=18){
 const zoom=Math.max(min,Math.min(max,start.zoom*current.distance/Math.max(1,start.distance))),old=baseScale*start.zoom,next=baseScale*zoom;
 return {zoom,pan:{x:start.center.x+start.mid.x/old-current.mid.x/next,y:start.center.y+start.mid.y/old-current.mid.y/next}};
}
