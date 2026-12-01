import {getAirline} from "./airlines.js";
import {validateZone} from "./timezone.js";
export const VERSION = "0.0.1";
export const MAX_LOG = 50;
export const validTime = n => Number.isSafeInteger(n) && n >= Date.UTC(2000,0,1) && n <= Date.UTC(2100,0,1);
export function createState(now) { return {version:VERSION, revision:0, mode:"real", paused:false, anchorGame:now, anchorReal:now, airportZone:"America/Mexico_City", airlineName:"My Airline", logs:[]}; }
export function gameTime(s, now) { return s.mode==="real"?now:s.paused?s.anchorGame:s.anchorGame+Math.max(0,now-s.anchorReal); }
export function transition(s, action, now) {
  let n={...s}, detail="";
  const t=gameTime(s,now);
  switch(action.type){
    case "developer": if(s.mode==="developer") throw Error("Already in developer mode"); n={...n,mode:"developer",paused:true,anchorGame:t,anchorReal:now}; break;
    case "real": n={...n,mode:"real",paused:false,anchorGame:now,anchorReal:now}; break;
    case "pause": case "resume": case "advance": case "setTime":
      if(s.mode!=="developer") throw Error("Developer mode required");
      n.anchorGame=t;n.anchorReal=now;
      if(action.type==="pause")n.paused=true;
      if(action.type==="resume")n.paused=false;
      if(action.type==="advance"){if(!Number.isSafeInteger(action.minutes)||Math.abs(action.minutes)>10080)throw Error("Invalid time step"); n.anchorGame+=action.minutes*60000; detail=String(action.minutes)+" min";}
      if(action.type==="setTime"){if(!validTime(action.time))throw Error("Invalid UTC date");n.anchorGame=action.time;detail=new Date(action.time).toISOString();}
      if(!validTime(n.anchorGame))throw Error("Time outside supported range");
      break;
    case "selectAirline": {const airline=getAirline(action.airlineIcao);if(!airline)throw Error("Unknown airline");n.airlineDraft={airlineIcao:airline.icao,step:"difficulty"};detail=airline.icao;break;}
    case "clearAirline": n.airlineDraft=null;break;
    case "settings":
      if(typeof action.airlineName!=="string"||!action.airlineName.trim()||action.airlineName.length>80)throw Error("Invalid airline name");
      if(typeof action.airportZone!=="string"||action.airportZone.length>80)throw Error("Invalid time zone");
      validateZone(action.airportZone);
      n.airlineName=action.airlineName.trim();n.airportZone=action.airportZone;break;
    case "restore":
      {const b=action.backup;if(!b||b.version!==VERSION||!validTime(b.gameTime)||!["real","developer"].includes(b.mode)||typeof b.paused!=="boolean")throw Error("Invalid backup");
      if(typeof b.airlineName!=="string"||!b.airlineName.trim()||b.airlineName.length>80||typeof b.airportZone!=="string"||b.airportZone.length>80)throw Error("Invalid backup settings");
      validateZone(b.airportZone);
      n={...n,mode:b.mode,paused:b.mode==="developer"&&b.paused,anchorGame:b.mode==="real"?now:b.gameTime,anchorReal:now,airlineName:b.airlineName.trim(),airportZone:b.airportZone};break;}
    default: throw Error("Unknown action");
  }
  n.revision=s.revision+1;
  n.logs=[{at:now,gameAt:gameTime(n,now),type:action.type,detail},...s.logs].slice(0,MAX_LOG);
  return n;
}
export function backup(s,now){return {version:VERSION,mode:s.mode,paused:s.paused,gameTime:gameTime(s,now),airportZone:s.airportZone,airlineName:s.airlineName};}
