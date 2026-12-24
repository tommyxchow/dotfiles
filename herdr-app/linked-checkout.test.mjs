import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Node resolves links in a module's own address but not in the path it was run by. A script that compares the two as
// they are does nothing and exits 0, which the installer takes for "nothing to change". macOS's temp folder is a link.
test("a script the installer or try.sh runs does its work from a checkout reached through a link", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "linked-")),
    link = join(dir, "herdr-app");
  symlinkSync(import.meta.dirname, link, "junction");
  t.after(() => {
    unlinkSync(link);
    rmSync(dir, { recursive: true });
  });
  // With nothing to work on each one fails, so exit 0 is one that never ran. One that can't be loaded fails too.
  for (const name of ["set-keys", "make-layout", "check-themes", "settle"]) {
    const ran = spawnSync(process.execPath, [join(link, `${name}.mjs`)], { encoding: "utf8" });
    assert.notEqual(ran.status, 0, name);
    assert.doesNotMatch(ran.stderr, /MODULE_NOT_FOUND/, name);
  }
});
