// The system's own list of the docs, on this machine.
// Run: node --test herdr-app/mods/tc-docs/listing.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { host, loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

await loadMod("tc-docs/main.js"); // So the loader knows what `herdr` is.
const { listing, parseRobocopy, SCRIPT } = await import("./listing.js");
const slash = (path) => path.replaceAll("\\", "/"),
  onWindows = process.platform === "win32";

// A home with those files, on this machine's own disk.
function made(names) {
  const home = slash(realpathSync.native(tempFolder("listing-"))), // Its long name too, as PowerShell gives it, where CI has a short one.
    ran = [];
  const at = Date.UTC(2026, 6, 4, 23, 59, 8); // In summer, when a clock's own time is an hour off its winter one.
  for (const name of names) {
    mkdirSync(dirname(join(home, name)), { recursive: true });
    writeFileSync(join(home, name), "12345");
    utimesSync(join(home, name), new Date(at), new Date(at));
  }
  host.reset({
    home,
    window: { platform: onWindows ? "windows" : process.platform === "darwin" ? "macos" : "linux" },
    exec: (program, args) =>
      new Promise((done) => {
        ran.push(program);
        execFile(program, args, (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr }));
      }),
  });
  return { home, ran, at };
}
async function listed(names) {
  const { home, ran, at } = made(names),
    { files } = await listing([`${home}/docs`, `${home}/none`, `${home}/.claude/plans`]);
  for (const file of files) assert.deepEqual([file.at, file.size], [at, 5]);
  return { ran, names: files.map(({ path }) => slash(path).slice(home.length + 1)).sort() };
}

const DOCS = [
    ".claude/plans/a plan.md",
    "docs/it's (1) & [2].md",
    "docs/nav/plan.md",
    "docs/nav/read-first.md",
    "docs/top.md",
  ],
  // The last is what a review leaves for Changes, and nothing to read by itself. One you name that yourself is a doc.
  NOT = ["docs/nav/deep/no.md", "docs/nav/shot.png", "docs/readme.txt", "docs/ada-shop-214/read-first.md"];
test("it lists every doc up to one folder deep, with its time and size", async () => {
  const { ran, names } = await listed([...DOCS, ...NOT]);
  assert.deepEqual(names, DOCS);
  if (onWindows) assert.deepEqual([...new Set(ran)], ["robocopy"]);
});

test("a dot on the docs root hides only its hidden descendants", () => {
  const { home } = made([".docs/top.md", ".docs/.hide/secret.md", ".docs/.note.md"]);
  const out = execFileSync(
    onWindows ? "C:/Program Files/Git/bin/bash.exe" : "sh",
    ["-c", SCRIPT, "docs", `${home}/.docs`],
    { encoding: "utf8" },
  );
  assert.match(out, /top\.md/);
  assert.doesNotMatch(out, /secret|note/);
});

test("a name robocopy can't write is listed too", async () => {
  const { names } = await listed([...DOCS, "docs/日本/plän.md"]);
  assert.deepEqual(names, [...DOCS, "docs/日本/plän.md"].sort());
});

test("on Windows, hidden files and what's behind a link stay out", { skip: !onWindows }, async () => {
  const { home, at } = made(["docs/top.md", "docs/hidden.md", "away/linked.md"]);
  execFileSync("attrib", ["+h", join(home, "docs/hidden.md")]);
  symlinkSync(join(home, "away"), join(home, "docs/link"), "junction");
  assert.deepEqual((await listing([`${home}/docs`])).files, [{ at, size: 5, path: `${home}/docs/top.md` }]);
});

test("a linked folder inside the docs stays out of the listing", async () => {
  const { home } = made(["docs/top.md", "away/outside.md"]);
  symlinkSync(join(home, "away"), join(home, "docs/linked"), "junction");
  const { files } = await listing([`${home}/docs`]);
  assert.deepEqual(
    files.map((file) => slash(file.path)),
    [`${home}/docs/top.md`],
  );
});

test("the fallback treats apostrophes, brackets and spaces as folder names", { skip: !onWindows }, async () => {
  const { home } = made(["docs/it's [Tom’s]/日本.md"]);
  const root = `${home}/docs/it's [Tom’s]`;
  assert.deepEqual(
    (await listing([root])).files.map((file) => slash(file.path)),
    [`${root}/日本.md`],
  );
});

test("two docs that robocopy gives one name aren't taken for one", { skip: !onWindows }, async () => {
  const { ran, names } = await listed(["docs/it’s.md", "docs/it's.md"]);
  assert.deepEqual(names, ["docs/it's.md", "docs/it’s.md"]);
  assert.ok(ran.includes("robocopy"));
});

test("a name that no file can have isn't believed", () => {
  const line = (path) => `\t  \t\t       5 2026/07/04 23:59:08\t${path}\r\n`;
  assert.equal(parseRobocopy(line("C:\\docs\\a.md")).length, 1);
  for (const name of ['"q".md', "a|b.md", "a*.md", "<a>.md", "a:b.md", "?.md"])
    assert.equal(parseRobocopy(line("C:\\docs\\a.md") + line(`C:\\docs\\${name}`)), null, name);
});

// Last, since from then on this copy of the code asks PowerShell only. Robocopy writes these with other letters, so what it lists isn't
// there.
test("a doc with a dash, a curly quote or an accent in its name or folder is there", async () => {
  const names = ["docs/a — b.md", "docs/it’s.md", "docs/x – y/plan.md", "docs/ã.md"],
    { home, ran, at } = made(names);
  for (const name of names) utimesSync(join(home, name), new Date(at + 700), new Date(at + 700)); // Told in whole seconds either way.
  host.state.readTextFile = async (path) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return null;
    }
  };
  // The Docs part in the sidebar and a page read at once, and neither may have a list without them, even for a moment.
  const store = await import("./store.js?names"),
    load = () => store.loadDocs(() => new Promise((done) => setImmediate(done)));
  store.holdDocs();
  const plain = `${home}/docs/plain.md`;
  writeFileSync(plain, "12345");
  for (const name of names) renameSync(join(home, name), join(home, `${name}.away`));
  assert.equal((await load()).length, 1);
  for (const name of names) renameSync(join(home, `${name}.away`), join(home, name));
  unlinkSync(plain);
  const both = await Promise.all([load(), load()]);
  assert.ok(onWindows ? ran.includes("powershell") : true);
  for (const docs of both)
    assert.deepEqual(docs.map(({ path }) => slash(path).slice(home.length + 1)).sort(), names.sort());
  for (const { at: its } of await load()) assert.equal(its, at);
});
