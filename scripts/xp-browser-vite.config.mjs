import base from "../vite.config.js";
import {resolve} from "node:path";
// The harness is a separate build entry only in this acceptance job.
// Assert the removed independent simulations are not shipped even in this
// build of the actual player entry. Unit fixtures remain outside the bundle.
const forbidden=/(?:^|\/)(?:MunichDayLab|DeveloperLiveMap|ProgressiveLifecyclePanel|MainMapGhostStress|munichDayWorker|xpEnduranceWorker|xpRotationLab)\.[jt]sx?$/;
const playerOnly={name:"verify-player-only-bundle",generateBundle(_options,bundle){
 for(const [name,chunk] of Object.entries(bundle)){
  if(/munichDayWorker|xpEnduranceWorker/.test(name))this.error("Isolated test worker in player build: "+name);
  if(chunk.type==="chunk")for(const id of Object.keys(chunk.modules))if(forbidden.test(id.replace(/\\/g,"/")))this.error("Isolated test module in player build: "+id);
 }
}};
export default {...base,plugins:[...base.plugins,playerOnly],build:{...base.build,rollupOptions:{...base.build?.rollupOptions,input:{main:resolve("index.html"),nativeBrowser:resolve("xp-browser-harness.html")}}}};
