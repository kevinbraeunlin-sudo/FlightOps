import React,{useEffect,useMemo,useRef,useState} from "react";
import {getAircraft} from "./aircraft.js";
import {aircraftIconPath,aircraftIconSize,resolveAircraftIcon} from "./aircraftIcons.js";
import {readLiveryImage} from "./liveryImages.js";
import {runwayWidthM} from "./runwayMapGeometry.js";
import {pinchMap} from "./labMapGestures.js";
const COLORS:Record<string,string>={EWG:"#d48ae4",DLH:"#edc555",AFR:"#7ca7ef",KLM:"#60d3ed",BAW:"#ed8588",IBE:"#ef9a59",SWR:"#f08383",AUA:"#e6a3b4",THY:"#ec846c",FIN:"#c0d8f6",UAE:"#70d3ab",QTR:"#d8a1e9"};
export default function MunichDayMap({airport,ground,markers,selected,onSelect,initialFootprints=false,runways=[]}:{airport:any;ground:any;runways?:any[];markers:any[];selected:number|null;onSelect:(id:number)=>void;initialFootprints?:boolean}){
 const ref=useRef<HTMLCanvasElement>(null),base=useRef<HTMLCanvasElement|null>(null),hits=useRef<any[]>([]),[width,setWidth]=useState(320),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[follow,setFollow]=useState(true),[showFootprints,setShowFootprints]=useState(initialFootprints),[iconRevision,setIconRevision]=useState(0);
 const icons=useRef(new Map<string,HTMLImageElement>());
 const height=340,dpr=Math.min(window.devicePixelRatio||1,2),project=(p:any)=>({x:(p.lng-airport.lng)*111195*Math.cos(airport.lat*Math.PI/180),y:-(p.lat-airport.lat)*111195});
 const geometry=useMemo(()=>ground.features.filter((f:any)=>["runway","taxiway","taxilane","parking_position","terminal"].includes(f.kind)).map((f:any)=>({...f,xy:f.geometry.map((p:any)=>project({lat:p.lat,lng:p.lon}))})),[ground,airport]);
 useEffect(()=>{const el=ref.current;if(!el)return;const obs=new ResizeObserver(()=>setWidth(Math.max(100,el.clientWidth)));obs.observe(el);return()=>obs.disconnect();},[]);
 const types=[...new Set(markers.map(m=>m.modelId).filter(Boolean))].sort().join(",");
 useEffect(()=>{let active=true,urls:string[]=[],generation=0;const load=()=>{const token=++generation;for(const url of urls)URL.revokeObjectURL(url);urls=[];icons.current.clear();setIconRevision(x=>x+1);
 for(const icao of types.split(",").filter(Boolean)){const path=aircraftIconPath(getAircraft(icao)?.icao,icao);if(!path)continue;resolveAircraftIcon(path,readLiveryImage,import.meta.env.BASE_URL).then(url=>{if(!active||token!==generation){if(url.startsWith("blob:"))URL.revokeObjectURL(url);return;}if(url.startsWith("blob:"))urls.push(url);const img=new Image();img.onload=()=>{if(active&&token===generation){icons.current.set(icao,img);setIconRevision(x=>x+1);}};img.src=url;}).catch(()=>{});}
 };load();window.addEventListener("flightops-liveries",load);return()=>{active=false;window.removeEventListener("flightops-liveries",load);for(const url of urls)URL.revokeObjectURL(url);};},[types]);
 const focused=follow?markers.find(m=>m.id===selected):null,center=focused?project(focused):pan,scale=Math.min(width/(airport.icao==="EDDS"?6500:11500),height/(airport.icao==="EDDS"?4000:7500))*zoom;
 useEffect(()=>{const el=document.createElement("canvas");el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);const ctx=el.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle="#101b28";ctx.fillRect(0,0,width,height);
 const point=(p:any)=>({x:width/2+(p.x-center.x)*scale,y:height/2+(p.y-center.y)*scale});
 for(const f of geometry){if(!f.xy.length||f.area&&f.kind!=="terminal")continue;const first=point(f.xy[0]);ctx.beginPath();ctx.moveTo(first.x,first.y);for(const p of f.xy.slice(1)){const q=point(p);ctx.lineTo(q.x,q.y);}
 if(f.kind==="terminal"){ctx.closePath();ctx.fillStyle="#2b4359";ctx.fill();continue;}
 ctx.strokeStyle=f.kind==="runway"?"#a8b1bc":f.kind==="parking_position"?"#607389":"#d6a957";ctx.lineWidth=f.kind==="runway"?Math.max(.7,runwayWidthM(f,runways)*scale):f.kind==="parking_position"?1:Math.max(.7,1.3*zoom/3);ctx.stroke();
 if(f.kind==="parking_position"&&zoom>=5&&f.ref){ctx.font="9px sans-serif";ctx.fillStyle="#a6b6c5";ctx.fillText(f.ref,first.x+2,first.y-2);}
 if(f.kind==="runway"&&f.ref){ctx.font="10px sans-serif";ctx.fillStyle="#f1f5f9";ctx.fillText(f.ref,first.x,first.y-6);}
 }base.current=el;
 },[geometry,width,dpr,zoom,center.x,center.y,runways]);
 useEffect(()=>{const el=ref.current,ctx=el?.getContext("2d");if(!el||!ctx||!base.current)return;const w=Math.round(width*dpr),h=Math.round(height*dpr);if(el.width!==w)el.width=w;if(el.height!==h)el.height=h;ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(base.current,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);hits.current=[];
 for(const m of markers){const p=project(m),x=width/2+(p.x-center.x)*scale,y=height/2+(p.y-center.y)*scale;if(x< -20||x>width+20||y< -20||y>height+20)continue;const model=getAircraft(m.modelId),size=model&&aircraftIconSize(model.icao,1/scale,m.heading,{modelId:m.modelId,ground:m.parked||m.airborne===false,aglFt:m.aglFt,wingtip:m.wingtip,minLengthPx:10}),l=(size?.heightPx??10)/2,span=(size?.widthPx??10)/2;
 ctx.save();ctx.translate(x,y);ctx.rotate((m.heading||0)*Math.PI/180);
 if(showFootprints&&(m.parked||m.airborne===false)&&Number.isFinite(model?.lengthM)&&Number.isFinite(model?.wingspanM)){
 const fl=(model.lengthM+10)*scale,fw=(model.wingspanM+10)*scale;ctx.fillStyle="rgba(233,185,87,.10)";ctx.strokeStyle="rgba(233,185,87,.8)";ctx.lineWidth=.8;ctx.fillRect(-fw/2,-fl/2,fw,fl);ctx.strokeRect(-fw/2,-fl/2,fw,fl);}
 const img=model&&icons.current.get(m.modelId);
 if(img&&size)ctx.drawImage(img,-span,-l,2*span,2*l);
 else{ctx.fillStyle=COLORS[m.carrier]||"#eac04e";ctx.beginPath();ctx.moveTo(0,-l);ctx.lineTo(span,l*.55);ctx.lineTo(0,l*.2);ctx.lineTo(-span,l*.55);ctx.closePath();ctx.fill();}
 ctx.restore();if(m.id===selected){ctx.strokeStyle="#fff";ctx.beginPath();ctx.arc(x,y,Math.max(l,span)+4,0,Math.PI*2);ctx.stroke();}
 if(m.id===selected||!m.parked&&zoom<=4){ctx.font="10px sans-serif";ctx.fillStyle="#e9f1fb";ctx.fillText(m.number,x+7,y-7);}
 hits.current.push({id:m.id,x,y});
 }},[markers,width,dpr,zoom,center.x,center.y,selected,geometry,showFootprints,iconRevision]);
 const pointers=useRef(new Map<number,{x:number,y:number}>()),gesture=useRef<any>(null);
 const baseScale=scale/zoom;
 const local=(e:React.PointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:e.clientX-r.left-width/2,y:e.clientY-r.top-height/2};};
 const pair=()=>{const [a,b]=[...pointers.current.values()];return {mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.hypot(a.x-b.x,a.y-b.y)};};
 function finish(e:React.PointerEvent<HTMLCanvasElement>,cancel=false){
  const g=gesture.current; if(!pointers.current.has(e.pointerId))return;pointers.current.delete(e.pointerId);
  if(pointers.current.size){const a=[...pointers.current.values()][0];gesture.current={kind:"drag",point:a,center:{...center},scale,moved:true};return;}
  gesture.current=null;if(cancel||!g||g.kind!=="drag"||g.moved)return;
  const q=local(e),x=q.x+width/2,y=q.y+height/2,hit=[...hits.current].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];if(hit&&Math.hypot(hit.x-x,hit.y-y)<20)onSelect(hit.id);
 }
 return <><div className="traffic-lab-controls"><label>Zoom {zoom.toFixed(1)}×<input type="range" min="1" max="18" step=".5" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label><button onClick={()=>{setPan({x:0,y:0});setZoom(1);setFollow(false);}}>Airport overview</button><button onClick={()=>setFollow(true)} disabled={selected==null}>Follow aircraft</button><label><input type="checkbox" checked={showFootprints} onChange={e=>setShowFootprints(e.target.checked)}/> Aircraft protection areas</label></div>
 <canvas ref={ref} aria-label={airport.icao+" test airport map"} style={{width:"100%",height,display:"block",touchAction:"none",borderRadius:8}} onPointerDown={e=>{if(pointers.current.size>=2)return;const q=local(e);pointers.current.set(e.pointerId,q);e.currentTarget.setPointerCapture(e.pointerId);if(pointers.current.size===2){gesture.current={kind:"pinch",...pair(),zoom,center:{...center}};setFollow(false);setPan({...center});}else gesture.current={kind:"drag",point:q,center:{...center},scale,moved:false};}}
 onPointerMove={e=>{if(!pointers.current.has(e.pointerId))return;const q=local(e);pointers.current.set(e.pointerId,q);const g=gesture.current;if(!g)return;if(g.kind==="pinch"&&pointers.current.size===2){const next=pinchMap(g,pair(),baseScale);setFollow(false);setZoom(next.zoom);setPan(next.pan);}else if(g.kind==="drag"){const dx=q.x-g.point.x,dy=q.y-g.point.y;if(Math.hypot(dx,dy)>5)g.moved=true;if(g.moved){setFollow(false);setPan({x:g.center.x-dx/g.scale,y:g.center.y-dy/g.scale});}}}}
 onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}/>
 <small>Actual mapped airport centre lines · original aircraft map icons (fallback while unavailable) · pinch to zoom, drag to pan, tap aircraft to select · protection areas at map scale, not icon display size · © OpenStreetMap contributors</small></>;
}
