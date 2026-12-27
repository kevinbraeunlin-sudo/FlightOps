import {parentPort} from "node:worker_threads";
// Node adapter only: execute the same browser simulationWorker module.
globalThis.self={postMessage:m=>parentPort.postMessage(m)};
await import("../src/simulationWorker.js");
parentPort.on("message",data=>self.onmessage({data}));
