import {normalizeRegistration,registrationKey} from "./fleet.js";
// Editable simulation defaults, based on the airline's country, not its hub.
// These are nationality prefixes, not a live civil aircraft register.
export const REGISTRATION_PREFIXES=Object.freeze({DE:"D-",MX:"XA-",AR:"LV-",CN:"B-",ES:"EC-",IN:"VT-",US:"N",JP:"JA",TT:"9Y-",PA:"HP-",EG:"SU-",IL:"4X-",AE:"A6-",ID:"PK-",BR:"PR-",GB:"G-",KE:"5Y-",PL:"SP-",MY:"9M-",NO:"LN-",TR:"TC-",AU:"VH-",MA:"CN-",IE:"EI-",SE:"SE-",SG:"9V-",ZA:"ZS-",NL:"PH-",CA:"C-",FR:"F-",KR:"HL",QA:"A7-",TH:"HS-",GR:"SX-",RU:"RA-"});
export const defaultRegistrationPrefix=country=>REGISTRATION_PREFIXES[country]||"";
export function nextRegistrationSuffix(suffix){
 if(!/^[A-Z0-9]+$/.test(suffix))return null;
 const chars=[...suffix];
 for(let i=chars.length-1;i>=0;i--){
  const digit=/[0-9]/.test(chars[i]),last=digit?"9":"Z",first=digit?"0":"A";
  if(chars[i]!==last){chars[i]=String.fromCharCode(chars[i].charCodeAt(0)+1);return chars.join("");}
  chars[i]=first;
 }
 return null;
}
export function generateRegistrations(prefix,suffix,quantity,existing=[]){
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>50)throw Error("Choose 1–50 aircraft");
 prefix=String(prefix).trim().toUpperCase();suffix=String(suffix).trim().toUpperCase();
 if(prefix&&!/^[A-Z0-9]+-?$/.test(prefix)||!/^[A-Z0-9]+$/.test(suffix))throw Error("Enter a registration suffix using letters or numbers");
 const used=new Set(existing.map(registrationKey)),out=[];
 let next=suffix;
 while(out.length<quantity){
  if(next===null)throw Error("Registration series exhausted. Choose another starting registration.");
  const reg=normalizeRegistration(prefix+next),key=registrationKey(reg);
  if(!out.length&&used.has(key))throw Error("First registration already in use");
  if(!used.has(key)){out.push(reg);used.add(key);}
  next=nextRegistrationSuffix(next);
 }
 return out;
}
export function manualRegistrations(text,quantity,existing=[]){
 const regs=String(text).split(/[\n,]+/).filter(s=>s.trim()).map(normalizeRegistration);
 if(regs.length!==quantity)throw Error("Enter "+quantity+" unique registration"+(quantity===1?"":"s"));
 const keys=regs.map(registrationKey),used=new Set(existing.map(registrationKey));
 if(new Set(keys).size!==keys.length||keys.some(k=>used.has(k)))throw Error("Registration already in use");
 return regs;
}
export function resizeDeliverySelection(selected,quantity){return Array.from({length:quantity},(_,i)=>selected[i]||"");}
export function selectDeliveryStand(selected,quantity,index,id){
 if(!Number.isInteger(index)||index<0||index>=quantity||!id||selected.some((s,i)=>i!==index&&s===id))return null;
 const next=resizeDeliverySelection(selected,quantity);next[index]=id;
 const missing=next.findIndex((s,i)=>!s&&i>index),first=next.findIndex(s=>!s);
 return {selected:next,index:missing>=0?missing:first>=0?first:index};
}
