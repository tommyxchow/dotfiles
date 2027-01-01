import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "./test/temp-folder.mjs";

// Node resolves links in a module's own address but not in the path it was run by. A script that compares the two as
// they are does nothing and exits 0, which the installer takes for "nothing to change". macOS's temp folder is a link.
test("a script the installer or try.sh runs does its work from a checkout reached through a link", (t) => {
  const dir = tempFolder("linked-"),
    link = join(dir, "herdr-app");
  symlinkSync(import.meta.dirname, link, "junction");
  t.after(() => {
    unlinkSync(link);
    rmSync(dir, { recursive: true });
  });
  // With nothing to work on these fail, so exit 0 is one that never ran. One that can't be loaded fails too.
  for (const name of ["set-keys.mjs", "make-layout.mjs", "settle.mjs"]) {
    const ran = spawnSync(process.execPath, [join(link, name)], { encoding: "utf8" });
    assert.notEqual(ran.status, 0, name);
    assert.doesNotMatch(ran.stderr, /MODULE_NOT_FOUND/, name);
  }
  // The theme check runs without arguments. An empty app home makes it say what it couldn't read.
  const themes = spawnSync(process.execPath, [join(link, "check-themes.mjs")], {
    encoding: "utf8",
    env: { ...process.env, HERDR_APP_HOME: dir },
  });
  assert.equal(themes.status, 0, themes.stderr);
  assert.match(themes.stdout, /WARN +herdr-app themes not checked: .*herdr\.d\.ts/);
});
