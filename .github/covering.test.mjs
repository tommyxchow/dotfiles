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
  // By a pattern given to Git, where an option is none, and by listing its own folder.
  put("app/tests/git.test.mjs", 'git(["ls-files", "-z", "*.svg"]);');
  put("app/draws/beside.test.mjs", "readdirSync(import.meta.dirname);");
  assert.deepEqual(covers("app/draws/a.svg").sort(), [
    "app/draws/beside.test.mjs",
    "app/tests/git.test.mjs",
    "app/tests/lists.test.mjs",
  ]);
  // A comment links nothing, and neither does a list of labels that says so. The code around each still does, and so does a
  // quoted name after slashes that aren't a comment.
  for (const name of ["said", "block", "after", "label", "tail", "url", "import", "hash", "sourced"])
    put(`run/${name}.sh`, "");
  put(
    "run/reads.mjs",
    `// Like "./said.sh".
/* As "./block.sh"
   does. */
const a = 1; // "./after.sh" too
// Only names, no links: they label a command.
// Two lines of it.
const labels = new Map([
  ["run/label.sh", "a; b"],
]);
start("./tail.sh"); // which "./after.sh" isn't
start("a // b", "./url.sh");
await import("./import.sh");
`,
  );
  put("run/starts.sh", `# Like "./hash.sh"\n. "./sourced.sh" # not "./hash.sh"\n`);
  put("app/tests/reads.test.mjs", 'import "../../run/reads.mjs"; start("../../run/starts.sh");');
  for (const name of ["tail", "url", "import", "sourced"])
    assert.deepEqual(covers(`run/${name}.sh`), ["app/tests/reads.test.mjs"], name);
  for (const name of ["said", "block", "after", "label", "hash"]) assert.deepEqual(covers(`run/${name}.sh`), [], name);
  for (const file of ["app/draws/deep/b.svg", "other/c.svg"])
    assert.deepEqual(covers(file), ["app/tests/git.test.mjs"], file);
});
