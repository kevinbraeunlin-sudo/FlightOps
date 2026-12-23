// Shared game wake categories and independent departure/arrival policies.
// Classic ICAO Doc 4444 amendment 9 section 8.7.3.4; 3 NM game baseline.
export function wakeCategory(modelId){
 if(modelId==="a380-800")return "super";
 if(/^(a30|a31[0]|a33|a34|a35|747|767|777|787|707-320|dc-10|md-11)/.test(modelId))return "heavy";
 return "medium";
}
export function wakeSeconds(leader,follower){
 if(leader==="super")return follower==="super"?90:follower==="heavy"?120:180;
 if(leader==="heavy")return follower==="medium"?120:90;
 return 60;
}
const arrivalMatrix=Object.freeze({super:Object.freeze({super:3,heavy:5,medium:7,light:8}),heavy:Object.freeze({super:3,heavy:4,medium:5,light:6}),medium:Object.freeze({super:3,heavy:3,medium:3,light:5}),light:Object.freeze({super:3,heavy:3,medium:3,light:3})});
export function arrivalWakeGapNm(leader,follower){if(!Object.hasOwn(arrivalMatrix,leader)||!Object.hasOwn(arrivalMatrix[leader],follower))throw Error("Unknown wake category");return arrivalMatrix[leader][follower];}
export function finalWakeGapNm(leader,follower){return arrivalWakeGapNm(wakeCategory(leader),wakeCategory(follower));}
