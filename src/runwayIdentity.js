// Shared physical runway identity, independent of movement or reservations.
const END=/^(0[1-9]|[12][0-9]|3[0-6])([LRC]?)$/;
export function physicalRunway(ident){
 const m=String(ident||"").toUpperCase().match(END);if(!m)return null;
 const n=String((Number(m[1])+17)%36+1).padStart(2,"0"),side=m[2]==="L"?"R":m[2]==="R"?"L":m[2];
 return [m[0],n+side].sort().join("/");
}
