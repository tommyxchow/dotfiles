// A folder for a test to write in, gone once its file has run, also when a test in it failed.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const made = [];
export function tempFolder(name) {
  const dir = mkdtempSync(join(tmpdir(), name));
  made.push(dir);
  return dir;
}
process.on("exit", () => {
  // One a program still holds open on Windows is left, since failing here would hide what the tests said.
  for (const dir of made)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {}
});
