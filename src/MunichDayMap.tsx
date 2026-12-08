import React,{useEffect,useMemo,useRef,useState} from "react";
import {getAircraft} from "./aircraft.js";
const COLORS:Record<string,string>={EWG:"#d48ae4",DLH:"#edc555",AFR:"#7ca7ef",KLM:"#60d3ed",BAW:"#ed8588",IBE:"#ef9a59",SWR:"#f08383",AUA:"#e6a3b4",THY:"#ec846c",FIN:"#c0d8f6",UAE:"#70d3ab",QTR:"#d8a1e9"};
export default function MunichDayMap({airport,ground,markers,selected,onSelect}:{airport:any;ground:any;markers:any[];selected:number|null;onSelect:(id:number)=>void}){
 const ref=useRef<HTMLCanvasElement>(null),base=useRef<HTMLCanvasElement|null>(null),hits=useRef<any[]>([]),[width,setWidth]=useState(320),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[follow,setFollow]=useState(true);
 const height=340,dpr=Math.min(window.devicePixelRatio||1,2),project=(p:any)=>({x:(p.lng-airport.lng)*111195*Math.cos(airport.lat*Math.PI/180),y:-(p.lat-airport.lat)*111195});
 const geometry=useMemo(()=>ground.features.filter((f:any)=>["runway","taxiway","taxilane","parking_position","terminal"].includes(f.kind)).map((f:any)=>({...f,xy:f.geometry.map((p:any)=>project({lat:p.lat,lng:p.lon}))})),[ground,airport]);
 useEffect(()=>{const el=ref.current;if(!el)return;const obs=new ResizeObserver(()=>setWidth(Math.max(100,el.clientWidth)));obs.observe(el);return()=>obs.disconnect();},[]);
 const focused=follow?markers.find(m=>m.id===selected):null,center=focused?project(focused):pan,scale=Math.min(width/(airport.icao==="EDDS"?6500:11500),height/(airport.icao==="EDDS"?4000:7500))*zoom;
 useEffect(()=>{const el=document.createElement("canvas");el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);const ctx=el.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle="#101b28";ctx.fillRect(0,0,width,height);
 const point=(p:any)=>({x:width/2+(p.x-center.x)*scale,y:height/2+(p.y-center.y)*scale});
 for(const f of geometry){if(!f.xy.length||f.area&&f.kind!=="terminal")continue;const first=point(f.xy[0]);ctx.beginPath();ctx.moveTo(first.x,first.y);for(const p of f.xy.slice(1)){const q=point(p);ctx.lineTo(q.x,q.y);}
 if(f.kind==="terminal"){ctx.closePath();ctx.fillStyle="#2b4359";ctx.fill();continue;}
 ctx.strokeStyle=f.kind==="runway"?"#a8b1bc":f.kind==="parking_position"?"#607389":"#d6a957";ctx.lineWidth=f.kind==="runway"?Math.max(3,60*scale):f.kind==="parking_position"?1:Math.max(.7,1.3*zoom/3);ctx.stroke();
 if(f.kind==="parking_position"&&zoom>=5&&f.ref){ctx.font="9px sans-serif";ctx.fillStyle="#a6b6c5";ctx.fillText(f.ref,first.x+2,first.y-2);}
 if(f.kind==="runway"&&f.ref){ctx.font="10px sans-serif";ctx.fillStyle="#f1f5f9";ctx.fillText(f.ref,first.x,first.y-6);}
 }base.current=el;
 },[geometry,width,dpr,zoom,center.x,center.y]);
 useEffect(()=>{const el=ref.current,ctx=el?.getContext("2d");if(!el||!ctx||!base.current)return;const w=Math.round(width*dpr),h=Math.round(height*dpr);if(el.width!==w)el.width=w;if(el.height!==h)el.height=h;ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(base.current,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);hits.current=[];
 for(const m of markers){const p=project(m),x=width/2+(p.x-center.x)*scale,y=height/2+(p.y-center.y)*scale;if(x< -20||x>width+20||y< -20||y>height+20)continue;const model=getAircraft(m.modelId),l=Math.max(5,(model?.lengthM??40)*scale/2),span=Math.max(5,(model?.wingspanM??36)*scale/2);ctx.save();ctx.translate(x,y);ctx.rotate((m.heading||0)*Math.PI/180);ctx.fillStyle=COLORS[m.carrier]||"#eac04e";ctx.beginPath();ctx.moveTo(0,-l);ctx.lineTo(l*.14,-l*.15);ctx.lineTo(span,l*.25);ctx.lineTo(span,l*.43);ctx.lineTo(l*.15,l*.20);ctx.lineTo(l*.13,l*.68);ctx.lineTo(span*.35,l*.9);ctx.lineTo(-span*.35,l*.9);ctx.lineTo(-l*.13,l*.68);ctx.lineTo(-l*.15,l*.20);ctx.lineTo(-span,l*.43);ctx.lineTo(-span,l*.25);ctx.lineTo(-l*.14,-l*.15);ctx.closePath();ctx.fill();ctx.restore();if(m.id===selected){ctx.strokeStyle="#fff";ctx.beginPath();ctx.arc(x,y,Math.max(l,span)+4,0,Math.PI*2);ctx.stroke();}
 if(m.id===selected||!m.parked&&zoom<=4){ctx.font="10px sans-serif";ctx.fillStyle="#e9f1fb";ctx.fillText(m.number,x+7,y-7);}
 hits.current.push({id:m.id,x,y});
 }},[markers,width,dpr,zoom,center.x,center.y,selected,geometry]);
 const drag=useRef<any>(null);
 return <><div className="traffic-lab-controls"><label>Zoom {zoom.toFixed(1)}×<input type="range" min="1" max="18" step=".5" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label><button onClick={()=>{setPan({x:0,y:0});setZoom(1);setFollow(false);}}>Airport overview</button><button onClick={()=>setFollow(true)} disabled={selected==null}>Follow aircraft</button></div>
 <canvas ref={ref} aria-label={airport.icao+" test airport map"} style={{width:"100%",height,display:"block",touchAction:"none",borderRadius:8}} onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,center:{...center},moved:false};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.hypot(dx,dy)>5)d.moved=true;if(d.moved){setFollow(false);setPan({x:d.center.x-dx/scale,y:d.center.y-dy/scale});}}} onPointerUp={e=>{const d=drag.current;drag.current=null;if(!d||d.moved)return;const rect=e.currentTarget.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top,hit=[...hits.current].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];if(hit&&Math.hypot(hit.x-x,hit.y-y)<20)onSelect(hit.id);}} onPointerCancel={()=>{drag.current=null;}}/>
 <small>Actual mapped airport centre lines · simulated aircraft · drag to pan, select aircraft to follow · © OpenStreetMap contributors</small></>;
}
