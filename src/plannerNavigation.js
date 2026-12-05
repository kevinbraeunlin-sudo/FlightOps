// Pure planner state transitions, independent of React and saved simulation state.
import {collectionWayIds,MAX_COLLECTORS} from "./airportOperatingProfiles.js";
export function setCollectors(draft,ids){return {...draft,collectionWayId:ids[0]||null,collectionWayIds:ids};}
export function plannerCanAdvance(step,draft,rules=[],originalName,allowed=[]){
 if(step===3)return !!draft&&typeof draft.name==="string"&&!!draft.name.trim()&&draft.name.trim().length<=60&&!rules.some(r=>r.name===draft.name.trim()&&r.name!==originalName)&&allowed.includes(draft.runwayEnd);
 if(step===5)return !!draft&&draft.standIds.length<=2000;
 if(step===6)return !!draft&&collectionWayIds(draft).length<=MAX_COLLECTORS&&draft.wayIds.length<=(collectionWayIds(draft).length?11:12);
 return true;
}
export function plannerMapPick(draft,step,mode,id,{standIds=[],wayIds=[]}={}){
 if(!draft)return draft;
 if(step===5&&standIds.includes(id)){
  if(draft.standIds.includes(id))return {...draft,standIds:draft.standIds.filter(x=>x!==id)};
  return draft.standIds.length<2000?{...draft,standIds:[...draft.standIds,id]}:draft;
 }
 if(step!==6||!wayIds.includes(id))return draft;
 if(mode==="collection"){
  const ids=collectionWayIds(draft);
  if(ids.includes(id))return setCollectors(draft,ids.filter(x=>x!==id));
  const rest=draft.wayIds.filter(x=>x!==id);
  return ids.length<MAX_COLLECTORS&&rest.length<=11?{...setCollectors(draft,[...ids,id]),wayIds:rest}:draft;
 }
 if(collectionWayIds(draft).includes(id))return draft;
 if(draft.wayIds.includes(id))return {...draft,wayIds:draft.wayIds.filter(x=>x!==id)};
 return draft.wayIds.length<(collectionWayIds(draft).length?11:12)?{...draft,wayIds:[...draft.wayIds,id]}:draft;
}
export function plannerNext(step,draft,rules,originalName,allowed){
 return step>=3&&step<7&&plannerCanAdvance(step,draft,rules,originalName,allowed)?step+1:step;
}
