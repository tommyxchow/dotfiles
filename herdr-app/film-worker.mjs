// Looks at one film for film.mjs, on a processor of its own.
import { parentPort, workerData } from "node:worker_threads";
import { faultsIn } from "./jumps.mjs";

parentPort.postMessage(await faultsIn(workerData.file, workerData.how));
