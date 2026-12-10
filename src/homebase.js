import {validateZone} from "./timezone.js";
export function validateHomebase(value){
 if(value==null)return null;
 if(typeof value!=="object"||!Number.isSafeInteger(value.id)||value.id<=0)throw Error("Invalid homebase ID");
 for(const k of ["ident","name","icao","iata"]){if(typeof value[k]!=="string"||value[k].length>300||((k==="ident"||k==="name")&&!value[k].trim()))throw Error("Invalid homebase "+k);}
 if(!Number.isFinite(value.lat)||Math.abs(value.lat)>90||!Number.isFinite(value.lng)||Math.abs(value.lng)>180)throw Error("Invalid homebase position");
 const zone=value.zone==null?null:validateZone(value.zone);
 return {id:value.id,...(Number.isFinite(value.elevationFt)&&value.elevationFt>=-2000&&value.elevationFt<=30000?{elevationFt:value.elevationFt}:{}),ident:value.ident,name:value.name,icao:value.icao,iata:value.iata,lat:value.lat,lng:value.lng,zone,...(["large_airport","medium_airport","small_airport"].includes(value.type)?{type:value.type}:{}),...(typeof value.scheduled==="boolean"?{scheduled:value.scheduled}:{}),...(typeof value.country==="string"&&/^[A-Z]{2}$/.test(value.country)?{country:value.country}:{})};
}
export function homebaseSnapshot(airport,zone){return validateHomebase({...airport,zone});}
