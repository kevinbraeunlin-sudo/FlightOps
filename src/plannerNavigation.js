// Pure planner state transitions, independent of React and saved simulation state.
export function plannerCanAdvance(step,draft,rules=[],originalName,allowed=[]){
 if(step===3)return !!draft&&typeof draft.name==="string"&&!!draft.name.trim()&&draft.name.trim().length<=60&&!rules.some(r=>r.name===draft.name.trim()&&r.name!==originalName)&&allowed.includes(draft.runwayEnd);
 if(step===5)return !!draft&&draft.standIds.length<=2000;
 if(step===6)return !!draft&&draft.wayIds.length<=(draft.collectionWayId?11:12);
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
  if(draft.collectionWayId===id)return {...draft,collectionWayId:null};
  const rest=draft.wayIds.filter(x=>x!==id);
  return rest.length<=11?{...draft,collectionWayId:id,wayIds:rest}:draft;
 }
 if(draft.collectionWayId===id)return draft;
 if(draft.wayIds.includes(id))return {...draft,wayIds:draft.wayIds.filter(x=>x!==id)};
 return draft.wayIds.length<(draft.collectionWayId?11:12)?{...draft,wayIds:[...draft.wayIds,id]}:draft;
}
export function plannerNext(step,draft,rules,originalName,allowed){
 return step>=3&&step<7&&plannerCanAdvance(step,draft,rules,originalName,allowed)?step+1:step;
}
