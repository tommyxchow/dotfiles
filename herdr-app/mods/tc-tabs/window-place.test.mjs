import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("Windows restores the actual rectangle, including a removed monitor and negative origins", () => {
  if (process.platform !== "win32") return;
  const script = fileURLToPath(new URL("../../test/window-place.ps1", import.meta.url));
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", script], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), [
    "0,0,1918,2159,0",
    "-1900,32,1200,760,0",
    "0,40,1366,728,1",
    "0,40,900,600,0",
  ]);
});
