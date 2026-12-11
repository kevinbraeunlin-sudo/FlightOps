import {reviewedGseRoute} from "./gseInfrastructure.js";
import {liveGsePath,liveRunwayLimit,runwayBarriers,livePose} from "./liveAircraftGround.js";
// Read-only planning; does not authorize coupling or change lifecycle.
export function planGseApproach(data,origin,vehicleId,request){
 if(!data?.gse||!origin)return null;
 const route=reviewedGseRoute(data.gse,request);if(!route)return null;
 const barriers=runwayBarriers(data,origin);if(!barriers.length)return null;
 try{
  const path=liveGsePath(route.points,vehicleId);
  if(!path.parts.length||liveRunwayLimit(path,barriers,origin,null).distance<path.length-1e-6)return null;
  return {version:1,vehicleId,route,path,start:livePose(path,0),end:livePose(path,path.length),status:"Preview"};
 }catch{return null;}
}
