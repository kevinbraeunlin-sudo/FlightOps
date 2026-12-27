import base from "../vite.config.js";
import {resolve} from "node:path";
// The harness is a separate build entry only in this acceptance job.
export default {...base,build:{...base.build,rollupOptions:{...base.build?.rollupOptions,input:{main:resolve("index.html"),nativeBrowser:resolve("xp-browser-harness.html")}}}};
