// Run: node --test .github/covering.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

test("a test covers what it imports, and what it finds by listing a folder", () => {
  const cwd = tempFolder("covering"),
    put = (file, text) => {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), text);
    },
    covers = (file) =>
      execFileSync(process.execPath, [fileURLToPath(new URL("covering.mjs", import.meta.url))], {
        cwd,
        input: file,
        encoding: "utf8",
      })
        .split("\n")
        .filter(Boolean);
  execFileSync("git", ["init", "-q"], { cwd });
  for (const file of [
    "app/draws/a.svg",
    "app/draws/deep/b.svg",
    "app/mods/x/main.js",
    "app/shared/tip.js",
    "other/c.svg",
  ])
    put(file, "");
  put("app/tests/lists.test.mjs", 'readdirSync(new URL("../draws/", import.meta.url));');
  put("app/tests/named.test.mjs", 'readFileSync("../draws/"); import "../shared/tip.js";');
  put("app/globs.test.mjs", 'globSync(["mods/*/*.js", "shared/*.js"], { cwd });');
  put("app/glob.test.mjs", 'globSync("{mods,shared}/**/*.js");');
  assert.deepEqual(covers("app/draws/a.svg"), ["app/tests/lists.test.mjs"]);
  assert.deepEqual(covers("app/mods/x/main.js").sort(), ["app/glob.test.mjs", "app/globs.test.mjs"]);
  assert.deepEqual(covers("app/shared/tip.js").sort(), [
    "app/glob.test.mjs",
    "app/globs.test.mjs",
    "app/tests/named.test.mjs",
  ]);
  // As test/fake-host.mjs names each stand-in, which a red CI showed was missed (2026-12-30).
  put("app/fakes/disk.mjs", "");
  put("app/fakes.mjs", "const map = { disk: `${fakes}disk.mjs` };");
  put("app/tests/fakes.test.mjs", 'import "../fakes.mjs";');
  assert.deepEqual(covers("app/fakes/disk.mjs"), ["app/tests/fakes.test.mjs"]);
  for (const file of ["app/draws/deep/b.svg", "other/c.svg"]) assert.deepEqual(covers(file), [], file);
});
