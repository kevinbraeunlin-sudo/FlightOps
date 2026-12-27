// Synthetic isolated batch-copy benchmark; not a flight or device test.
import assert from "node:assert/strict";
import {cpus} from "node:os";
import {createFlightHistoryArchive,FLIGHT_ARCHIVE_AGE_MS} from "../src/flightHistoryArchive.js";
import {createOwnedLifecycleCopy} from "../src/ownedLifecycleCopy.js";
const n=Number(process.argv[2]??5000),repeats=Number(process.argv[3]??100),DAY=FLIGHT_ARCHIVE_AGE_MS;
if(!Number.isSafeInteger(n)||n<1||n>10000||!Number.isSafeInteger(repeats)||repeats<1||repeats>10000)throw Error("Invalid benchmark size");
const records={};
for(let i=0;i<n;i++)records["old:"+i]={aircraftId:1,status:"complete",actual:{OUT:0,OFF:1000,ON:2000,IN:3000},groundPreview:{stage:"On-block",history:Array.from({length:20},(_,j)=>({j,pose:{lat:19,lng:-99}}))},arrivalStand:{status:"Released"},settlement:{net:100}};
for(let i=0;i<20;i++)records["future:"+i]={status:"planned",scheduled:4*DAY+i,actual:{},demand:{classes:[{requests:50}]}};
records.active={status:"active",actual:{OUT:3*DAY},groundPreview:{stage:"Taxi-out",points:[{lat:19,lng:-99}]}};
const state={cursor:3*DAY,records,tails:[{id:1,flightKey:"active",nextIndex:0,duties:[],tasks:[]}],queue:[]};
function run(enabled,count){const at=performance.now(),a=createFlightHistoryArchive(state,{enabled}),copy=createOwnedLifecycleCopy(a.liveState);let s=a.liveState;for(let i=0;i<count;i++)s=copy(s);const value=a.restore(s),ms=performance.now()-at;assert.deepEqual(value,state);return {ms,archived:a.archivedCount,live:Object.keys(a.liveState.records).length};}
run(false,5);run(true,5);const previous=run(false,repeats),next=run(true,repeats);
console.log(JSON.stringify({kind:"synthetic-private-archive-only",node:process.version,cpu:cpus()[0]?.model,records:n+21,repeats,previous,next},null,2));
