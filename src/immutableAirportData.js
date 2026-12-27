// Read-only plain airport package data; reject exotic shapes before freezing.
export function freezePlainAirportData(parts){
 const seen=new Set(),pending=[...parts];
 while(pending.length){
  const value=pending.pop();
  if(value===null||typeof value!=="object"){
   if(["function","symbol","bigint"].includes(typeof value))return false;
   continue;
  }
  if(seen.has(value))continue;
  const array=Array.isArray(value),proto=Object.getPrototypeOf(value);
  if(array?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)return false;
  seen.add(value);
  for(const key of Reflect.ownKeys(value)){
   if(array&&key==="length")continue;
   const d=Object.getOwnPropertyDescriptor(value,key);
   if(typeof key!=="string"||key==="toJSON"||!d.enumerable||!Object.hasOwn(d,"value"))return false;
   pending.push(d.value);
  }
 }
 // Verify the whole tree before freezing any part.
 for(const value of seen)Object.freeze(value);
 return true;
}
