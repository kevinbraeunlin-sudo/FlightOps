import React,{useEffect,useRef,useState} from "react";
// One bounded canvas rather than hundreds of SVG elements and a tall backing surface.
// Stress scenarios display a selectable portion of the graph; detection still covers all aircraft.
export default function GroundTrafficLabCanvas({scene,snap,page}:{scene:any;snap:any;page:number}){
 const ref=useRef<HTMLCanvasElement>(null),[width,setWidth]=useState(320);
 const stress=scene.paths.length>2,first=page*5,lanes=stress?scene.lines.slice(first,first+5):scene.lines;
 const ymin=stress?(lanes[0]?.y1??0)-65:scene.bounds.y;
 const ymax=stress?(lanes.at(-1)?.y1??0)+65:scene.bounds.y+scene.bounds.height;
 const xmin=scene.bounds.x,xmax=xmin+scene.bounds.width,scale=Math.min(width/(xmax-xmin),280/(ymax-ymin)),height=Math.max(100,Math.ceil((ymax-ymin)*scale));
 useEffect(()=>{const el=ref.current;if(!el)return;const observer=new ResizeObserver(()=>setWidth(Math.max(100,el.clientWidth)));observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{
  const el=ref.current;if(!el)return;const dpr=Math.min(window.devicePixelRatio||1,2),w=Math.round(width*dpr),h=Math.round(height*dpr);
  if(el.width!==w)el.width=w;if(el.height!==h)el.height=h;
  const ctx=el.getContext("2d");if(!ctx)return;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle="#101b28";ctx.fillRect(0,0,width,height);
  const x=(v:number)=>(v-xmin)*scale+(width-(xmax-xmin)*scale)/2,y=(v:number)=>(ymax-v)*scale+(height-(ymax-ymin)*scale)/2;
  const occupied=new Set(snap.occupied.map((o:any)=>o.edge)),affected=new Set(snap.conflicts.flatMap((c:any)=>c.aircraftIds));
  ctx.lineWidth=1.5;
  if(snap.holdingControl&&scene.id==="junction"){ctx.strokeStyle="#66d5b3";ctx.setLineDash([4,3]);ctx.beginPath();ctx.arc(x(300),y(0),100*scale,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
  for(const l of lanes){ctx.strokeStyle=occupied.has(l.id)?"#e9b957":"#63748b";ctx.beginPath();ctx.moveTo(x(l.x1),y(l.y1));ctx.lineTo(x(l.x2),y(l.y2));ctx.stroke();}
  for(const m of snap.markers){if(m.y<ymin||m.y>ymax)continue;
   ctx.save();ctx.translate(x(m.x),y(m.y));ctx.rotate(m.heading*Math.PI/180);ctx.fillStyle=m.holding?"#f07f79":m.regulated?"#f59e42":affected.has(m.id)&&!snap.control&&!snap.holdingControl?"#f07f79":"#f3bf4d";ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(2,-2);ctx.lineTo(8,3);ctx.lineTo(8,5);ctx.lineTo(2,3);ctx.lineTo(2,7);ctx.lineTo(4,9);ctx.lineTo(-4,9);ctx.lineTo(-2,7);ctx.lineTo(-2,3);ctx.lineTo(-8,5);ctx.lineTo(-8,3);ctx.lineTo(-2,-2);ctx.closePath();ctx.fill();ctx.restore();
   ctx.fillStyle="#e1e8ef";ctx.font="10px sans-serif";ctx.textAlign="center";ctx.fillText(snap.control||snap.holdingControl?m.number+" "+m.groundSpeedKt.toFixed(1)+"kt":m.number,x(m.x),y(m.y)-12);
  }
 },[scene,snap,page,width,height]);
 return <canvas ref={ref} aria-label="Fictional taxiway conflict test" style={{width:"100%",height,display:"block"}}/>;
}
