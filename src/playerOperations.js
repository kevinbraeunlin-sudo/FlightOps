// Production admission boundary. Historical legacy actions remain available
// only to the explicitly separate regression/compatibility callers.
export const archivedLegacySave=state=>!!state?.airlineProfile&&!state.poeMode;
export function playerAction(state,action){
 if(action.type==="foundAirline")return {...action,type:"foundPoeAirline"};
 if(["startDispatcher","resetDispatcher","assignParkedStand","startAirlineTrial","syncAirlineTrial"].includes(action.type)||action.type==="selectPoeEngine"&&action.enabled!==true)throw Error("Only POE operations are supported");
 if(archivedLegacySave(state)&&!["selectPoeEngine","discardAirlineTrial","newGame"].includes(action.type))throw Error("Legacy save is archived. Export a backup or switch an eligible airline to POE.");
 if(action.type==="syncDispatcher"&&!state?.poeOperations)throw Error("Start POE operations first");
 return action;
}
