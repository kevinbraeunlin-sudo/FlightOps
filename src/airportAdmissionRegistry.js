// Limited owner-approved rollout; exact canonical worker evidence only.
const evidence="https://github.com/kevinbraeunlin-sudo/FlightOps/actions/runs/52119518640/job/161160878263";
const entry=(airportId,icao,sourceSha,packageSha,standId,dep,arr)=>Object.freeze({status:"admitted",airportId,icao,sourceSha,packageSha,evidence,ownerAccepted:true,combinations:Object.freeze([
 Object.freeze({modelId:"777-300er",standId,runwayEnd:dep,direction:"departure"}),
 Object.freeze({modelId:"777-300er",standId,runwayEnd:arr,direction:"arrival"})
])});
export const AIRPORT_ADMISSION_REGISTRY=Object.freeze({schema:1,revision:"2026-12-27.1",airports:Object.freeze([
 entry(4731,"MMMX","9432ed6df74ff9c82b62c0c666503f4f485a3104","18eb4e10576dc06289fd9834fa83681f85f85b072093837f4454d233f3ffddc8","xp-stand/57","05R","23L"),
 entry(4732,"MMMY","c666d019572ca89babd8be18dd4890fae99209fe","eca5a2b7fa2e1690db6ebae73863c336afcd9497d58a696bff32f45e339c28b3","xp-stand/69","11","29")
])});
