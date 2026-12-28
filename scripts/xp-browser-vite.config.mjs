import base from "./player-only-vite.config.mjs";
import {resolve} from "node:path";
// Separate QA harness entry only; retain the exact player dependency guard.
export default {...base,build:{...base.build,rollupOptions:{...base.build?.rollupOptions,input:{main:resolve("index.html"),nativeBrowser:resolve("xp-browser-harness.html")}}}};
