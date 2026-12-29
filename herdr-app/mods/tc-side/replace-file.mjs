import fs from "node:fs";

// Windows can refuse a rename while a reader has the old file open. Keep it in
// place and retry just the rename, still inside any lock the writer holds.
export function replaceFile(next, file, current) {
  const until = performance.now() + 1000;
  for (;;) {
    if (current && !current()) return false; // Another writer finished while we waited.
    try {
      fs.renameSync(next, file);
      return true;
    } catch (error) {
      if (!["EPERM", "EACCES", "EBUSY"].includes(error.code) || performance.now() >= until) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 + Math.random() * 10);
    }
  }
}
