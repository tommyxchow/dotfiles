// Run: node --test .github/covering.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

// These scans run only inside the fixture. Don't count them as scans by this test.
const listing = (...args) => `git(${JSON.stringify(["ls-files", ...args])});`;

function repo() {
  const cwd = tempFolder("covering"),
    put = (file, text) => {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), text);
    },
    covers = (file, ...args) =>
      execFileSync(process.execPath, [fileURLToPath(new URL("covering.mjs", import.meta.url)), ...args], {
        cwd,
        input: file,
        encoding: "utf8",
      })
        .split("\n")
        .filter(Boolean);
  execFileSync("git", ["init", "-q"], { cwd });
  return { put, covers };
}

test("a test covers what it imports, and what it finds by listing a folder", () => {
  const { put, covers } = repo();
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

test("a changed test reaches the guard that checks it, without passing on its imports", () => {
  const { put, covers } = repo();
  put("app/home.test.mjs", 'import "./test/press.mjs";');
  put("app/test/press.mjs", "");
  put("app/guard.test.mjs", listing("-co", "--exclude-standard", "*.test.mjs"));
  assert.deepEqual(covers("app/home.test.mjs"), ["app/home.test.mjs", "app/guard.test.mjs"]);
  assert.deepEqual(covers("app/test/press.mjs"), ["app/home.test.mjs"], "the guard stops at the test");
});

test("48356484d: a test covers a file without an extension that it opens by its URL", () => {
  const { put, covers } = repo();
  put("ci/seconds", "");
  put("other/seconds", "");
  put("ci/seconds.test.mjs", 'readFileSync(new URL("seconds", import.meta.url), "utf8");');
  put("ci/words.test.mjs", 'console.log("seconds");');
  assert.deepEqual(covers("ci/seconds"), ["ci/seconds.test.mjs"]);
  assert.deepEqual(covers("other/seconds"), []);
});

test("Git includes hidden folders even when a filesystem glob skips them", () => {
  const { put, covers } = repo();
  put(".github/preview-example.sh", ["brew", "install", "example-unlisted-preview"].join(" "));
  put("bin/tools.test.mjs", listing("-z", "*"));
  put("bin/visible.test.mjs", `globSync(${JSON.stringify("*")});`);
  assert.deepEqual(covers(".github/preview-example.sh"), ["bin/tools.test.mjs"]);
  put("app/tests/git.test.mjs", 'git(["ls-files", "-z", "*.svg"]);');
  put("app/.hidden/x.svg", "");
  assert.deepEqual(covers("app/.hidden/x.svg").sort(), ["app/tests/git.test.mjs", "bin/tools.test.mjs"]);
});

test("three direct imports come before cheaper file scans for the Windows run", () => {
  const { put, covers } = repo();
  put("test/press.mjs", "");
  put("guard.test.mjs", listing("test/*.mjs"));
  put("tools.test.mjs", listing("*"));
  for (const page of ["board", "home", "inbox"]) put(`${page}.test.mjs`, 'import "./test/press.mjs";');
  const order = covers("test/press.mjs", "--steps");
  assert.deepEqual(order.slice(0, 3), ["1 board.test.mjs", "1 home.test.mjs", "1 inbox.test.mjs"]);
  assert.equal(order.length, 5, "the scans still run when there is room");
  assert.ok(order.slice(3).every((line) => Number(line.split(" ")[0]) > 1));
});

test("a test named by a shared helper doesn't bring in every user of the helper", () => {
  const { put, covers } = repo();
  for (const target of ["leak.test.mjs", "push.test.sh"]) put(target, "");
  put("shared.mjs", 'const names = ["leak.test.mjs", "push.test.sh"];');
  put("unrelated.test.mjs", 'import "./shared.mjs";');
  put("direct.test.mjs", 'readFileSync("leak.test.mjs");');
  put("checks.test.mjs", listing("*.test.sh"));
  assert.deepEqual(covers("leak.test.mjs"), ["leak.test.mjs", "direct.test.mjs"]);
  assert.deepEqual(covers("push.test.sh"), ["checks.test.mjs"]);
});

test("listing the root to find the checkout doesn't cover every file", () => {
  const { put, covers } = repo();
  put("unrelated.js", "");
  put("github.mjs", listing("--full-name", ":/"));
  put("github.test.mjs", 'import "./github.mjs";');
  assert.deepEqual(covers("unrelated.js"), []);
});

test("b5688218c: a linked checkout runs the scripts in a list by their assembled names", () => {
  const { put, covers } = repo();
  for (const script of ["check-themes", "settle", "label"]) put(`app/${script}.mjs`, "");
  put(
    "app/linked-checkout.test.mjs",
    [
      'const label = "label";',
      'for (const name of ["set-keys", "make-layout", "check-themes", "settle"]) {',
      '  const ran = spawnSync(process.execPath, [join(link, `${name}.mjs`)], { encoding: "utf8" });',
      "}",
    ].join("\n"),
  );
  for (const script of ["check-themes", "settle"])
    assert.deepEqual(covers(`app/${script}.mjs`, "--steps"), ["1 app/linked-checkout.test.mjs"]);
  assert.deepEqual(covers("app/label.mjs"), []);
});

test("Git patterns can be relative to the folder where a test runs", () => {
  const { put, covers } = repo();
  put("app/mods/x/main.js", "");
  put("app/git.test.mjs", listing("mods/x/*.js"));
  assert.deepEqual(covers("app/mods/x/main.js"), ["app/git.test.mjs"]);
});
