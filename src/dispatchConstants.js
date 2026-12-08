// Shared compatibility limits for the existing saved dispatcher format.
export const MIN=60000,DAY=86400000,MAX_DAYS=7,HISTORY=500,DELAY=45*MIN;
export const flightKey=f=>f.routeId+":"+f.scheduled;
