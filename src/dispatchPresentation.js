// A checkpoint processes departures through its cursor. No new minute may be
// animated before the dispatcher has processed it, even at accelerated rates.
export function dispatchPresentation(cursor,now){
 const rewound=now<cursor,limit=(Math.floor(cursor/60000)+1)*60000-1;
 return {rewound,catchingUp:!rewound&&now>limit,at:rewound?cursor:Math.min(now,limit),limit};
}
export function displayMotionClock(cursor,now,wall,rate=1,paused=false){
 if(cursor==null)return {at:now,wall,rate,running:false};
 const p=dispatchPresentation(cursor,now);
 return {...p,wall,rate,running:!paused&&!p.rewound&&!p.catchingUp};
}
export const REPLAY_PRIORITY_LAG_MS=5*60000;
export function replayPriority(cursor,now){return Number.isFinite(cursor)&&now-cursor>REPLAY_PRIORITY_LAG_MS;}
