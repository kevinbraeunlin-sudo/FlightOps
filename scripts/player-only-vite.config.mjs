import base from "../vite.config.js";
import {playerRuntimeGuard} from "./player-runtime-guard.mjs";
// Independent QA build of the exact production entry; does not add a
// separate deployment prerequisite or alter player behaviour.
export default {...base,plugins:[...base.plugins,playerRuntimeGuard()],worker:{...base.worker,plugins:()=>[...(base.worker?.plugins?.()??[]),playerRuntimeGuard()]}};
