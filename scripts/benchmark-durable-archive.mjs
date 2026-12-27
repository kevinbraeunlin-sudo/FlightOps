// Synthetic size proxy for warm primary writes, not IndexedDB timing.
import {splitStoredFlightArchive,hydrateStoredFlightArchive} from "../src/durableFlightArchive.js";
import assert from "node:assert/strict";
const DAY=86400000,records={};
for(let i=1;i<=5000;i++){const scheduled=i*1000;records[i+":"+scheduled]={routeId:i,scheduled,aircraftId:1,status:"complete",actual:{OUT:scheduled,OFF:scheduled+100,ON:scheduled+200,IN:scheduled+300},arrivalStand:{status:"Released"},groundPreview:{stage:"On-block",history:Array.from({length:20},(_,j)=>({j,pose:{lat:19,lng:-99}}))},settlement:{net:100}};}
for(let i=1;i<=20;i++){const scheduled=4*DAY+i;records[(5000+i)+":"+scheduled]={routeId:5000+i,scheduled,aircraftId:1,status:"planned",actual:{},demand:{classes:[{requests:50}]}};}
records["5021:500000000"]={routeId:5021,scheduled:500000000,aircraftId:1,status:"active",actual:{OUT:3*DAY}};
const state={revision:7,poeOperations:{lifecycle:{cursor:3*DAY,records,tails:[{id:1,flightKey:"5021:500000000",nextIndex:0,duties:[]}],queue:[]}},airlineProfile:{balance:500000,operatingNetUsd:500000}};
const bytes=v=>Buffer.byteLength(JSON.stringify(v)),old={schema:1,state,historySeparated:true},split=splitStoredFlightArchive(state),primary={...old,state:split.state,flightArchive:split.manifest};
const next=splitStoredFlightArchive({...state,revision:8},structuredClone(split.archive));
assert.equal(next.writeArchive,false);assert.deepEqual(hydrateStoredFlightArchive(primary,split.archive),state);
console.log(JSON.stringify({kind:"synthetic-durable-archive-write-size",node:process.version,total:Object.keys(records).length,archived:split.manifest.archivedKeys.length,live:Object.keys(split.state.poeOperations.lifecycle.records).length,oldPrimaryBytes:bytes(old),newPrimaryBytes:bytes(primary),archiveBytes:bytes(split.archive),warmArchiveWrite:next.writeArchive,reduction:1-bytes(primary)/bytes(old)}));
