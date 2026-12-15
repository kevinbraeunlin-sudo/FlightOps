import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
// Isolated network diagnostic. A handoff is not a verified parking connection.
export function auditXpTaxiNetwork(pack,{standId,modelId,runwayId}){
 if(pack.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const access=pack.xpStandAccess.find(a=>a.standId===standId);
 const node=access?.networkEndNode;
 if(!node||!pack.graph.nodes[node]||modelId!=="a320-200")return {status:"unverified-handoff",operational:false,paths:[]};
 const data={...pack,graph:{...pack.graph,positions:pack.graph.positions.map(p=>p.featureId===standId?{...p,connectedNodeIds:[node]}:p)}};
 const paths=[];
 for(const runwayNodeId of runwayConnections(data,runwayId))for(const direction of ["departure","arrival"]){
  try{const path=computeTaxiRoute(data,{standId,modelId,runwayId,runwayNodeId,direction,routeMode:"network",wayIds:[],speedKt:22.5});paths.push({direction,runwayNodeId,path,scope:"network-only",operational:false});}
  catch(e){paths.push({direction,runwayNodeId,error:String(e.message),operational:false});}
 }
 return {status:"diagnostic",operational:false,paths};
}
