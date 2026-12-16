// Owner-approved simulation-only exception. Never widen the original source or automatic taxi routing.
export function xpGate26TowException(data,edge,modelId,movement,context){
 if(data?.source!=="x-plane-apt.dat"||data.eligibleForProduction!==false||data.code!=="MMMX"||modelId!=="747-8"||movement!=="tow"||context?.standId!=="xp-stand/25"||context.direction!=="departure"||context.purpose!=="pushback")return false;
 const stand=data.features.find(f=>f.id===context.standId),f=data.features.find(f=>f.id===edge.wayId);
 return !!(stand?.kind==="parking_position"&&stand.ref==="T1 Gate 26"&&stand.xpHeading===291.5&&stand.geometry?.[0]?.lat===19.43641589&&stand.geometry[0].lon===-99.07904244&&
 f?.id==="xp-edge/92"&&f.kind==="taxiway"&&f.ref==="B"&&f.xpMaxCode==="E"&&f.oneway==="no"&&!f.xpZones?.length&&JSON.stringify(f.xpSourceNodes)==="[67,68]"&&JSON.stringify(f.geometry)==='[{"lat":19.4358096,"lon":-99.0782113},{"lat":19.43419165,"lon":-99.08109057}]'&&edge.from===f.nodeIds[0]&&edge.to===f.nodeIds[1]);
}
