import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Puts a file in `folder` that git can't read, and gives its name. Windows keeps the name `nul` for itself, so it's one called that,
// which cmd makes and takes away: Bun writes to the system's own nul even when it's told the file. Elsewhere it's one nobody may open.
export function unreadable(t, folder) {
  if (process.platform !== "win32") {
    writeFileSync(join(folder, "locked.md"), "x", { mode: 0o000 });
    t.after(() => rmSync(join(folder, "locked.md"), { force: true }));
    return "locked.md";
  }
  const cmd = (line) => spawnSync("cmd", ["/d", "/c", line], { windowsVerbatimArguments: true, encoding: "utf8" });
  cmd(`echo x>"\\\\?\\${folder}\\nul"`);
  t.after(() => cmd(`del "\\\\?\\${folder}\\nul"`));
  assert.match(cmd(`dir /b "${folder}"`).stdout, /^nul\r?$/m, "the file is there");
  return "nul";
}
