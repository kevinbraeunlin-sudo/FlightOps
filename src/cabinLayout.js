import {CABIN_CLASSES,cabinSliderMax,updateCabin} from "./cabin.js";
// Illustrative standard arrangements, not airline-certified seat maps.
export function cabinLayout(model,id,style){const i=CABIN_CLASSES.findIndex(c=>c.id===id);let a=[[3,3],[2,2],[2,2],[1,1]];
 if(model.id.startsWith("a220-"))a=[[2,3],[2,3],[2,2],[2,2]];
 else if(model.role==="regional")a=[[2,2],[2,2],[1,2],[1,1]];
 else if(/^a(300|310|330)/.test(model.id))a=[[2,4,2],[2,3,2],[2,2,2],[1,2,1]];
 else if(model.id.startsWith("a350")||model.id.startsWith("787"))a=[[3,3,3],[2,4,2],[1,2,1],[1,2,1]];
 else if(model.id.startsWith("767"))a=[[2,3,2],[2,2,2],[2,2,2],[1,2,1]];
 else if(model.id.startsWith("777")||model.id.startsWith("747")||model.id==="a380-800")a=[[3,4,3],[2,4,2],[1,2,1],[1,2,1]];
 else if(model.role==="wide")a=[[2,5,2],[2,3,2],[2,2,2],[1,2,1]];
 if(id==="business"&&style==="lieflat"&&model.role!=="wide")return [1,1];return a[i]||[3,3];}
export const seatsPerRow=(model,id,style)=>cabinLayout(model,id,style).reduce((a,b)=>a+b,0);
export const rowLimit=(model,value,id,style=value[id].style)=>Math.floor(cabinSliderMax(model,value,id,style)/seatsPerRow(model,id,style));
export function updateCabinRows(model,value,id,rows,style=value[id].style){if(id==="economy")throw Error("Economy fills remaining space");return updateCabin(model,value,id,{count:Math.max(0,Math.min(rowLimit(model,value,id,style),Math.floor(rows)))*seatsPerRow(model,id,style),style});}
export function cabinSeatRows(model,value){const rows=[];for(const c of [...CABIN_CLASSES].reverse()){const layout=cabinLayout(model,c.id,value[c.id].style),n=seatsPerRow(model,c.id,value[c.id].style);for(let r=value[c.id].count;r>0;r-=n)rows.push({id:c.id,layout,count:Math.min(n,r),number:rows.length+1});}return rows;}
