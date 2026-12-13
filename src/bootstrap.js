// Keep the initial shell visible if a versioned module cannot load.
const status=document.getElementById("startup-status");
const failed=e=>{if(status&&status.isConnected)status.textContent="Application module failed: "+String(e?.message??e);console.error("FlightOps bootstrap",e);};
if(status)status.textContent="Loading FlightOps modules…";
import("./main.tsx").catch(failed);
