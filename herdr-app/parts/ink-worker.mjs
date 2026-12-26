// Reads one sheet's five photos while ../kitchen-sink.mjs takes the next ones, since each set takes about a second. It's given { files, width,
// leaves }, and gives back { leaves, pairs } as read() in ink.mjs leaves them.
import { readFileSync } from "node:fs";
import { parentPort } from "node:worker_threads";
import { decodePng, plainSize } from "../settle.mjs";
import { read } from "./ink.mjs";

parentPort.on("message", ({ files, width, leaves }) => {
  const pairs = read(
    files.map((file) => plainSize(decodePng(readFileSync(file)), width)),
    leaves,
  );
  parentPort.postMessage({ leaves, pairs });
});
