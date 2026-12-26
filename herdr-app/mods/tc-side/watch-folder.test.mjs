import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { changed } from "./watch-folder.mjs";

const folder = (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "tc-watch-")));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  mkdirSync(join(root, "deep/er"), { recursive: true });
  writeFileSync(join(root, "deep/er/file"), "one");
  return root;
};
const names = (root, { paths }) => paths.map((path) => relative(root, path).replaceAll("\\", "/"));
const later = (ms) => new Promise((done) => setTimeout(done, ms));

test("it ends with what changed, however deep", async (t) => {
  const root = folder(t),
    waits = changed(root, { most: 10_000 });
  await later(300);
  appendFileSync(join(root, "deep/er/file"), "two");
  assert.ok(names(root, await waits).includes("deep/er/file"));
});

test("what changed while nobody waited is told at once, and only once", async (t) => {
  const root = folder(t),
    first = await changed(root, { most: 50 });
  assert.deepEqual(first.paths, []);
  await later(30);
  appendFileSync(join(root, "deep/er/file"), "two");
  rmSync(join(root, "deep/er/file"));
  writeFileSync(join(root, "deep/new"), "");
  const next = await changed(root, { since: first.at, most: 10_000 });
  assert.ok(names(root, next).includes("deep/new"));
  assert.ok(names(root, next).includes("deep/er"), "a file that's gone shows as its folder");
  await later(30);
  assert.deepEqual((await changed(root, { since: next.at + 20, most: 200 })).paths, []);
});

test("a file dated ahead of now isn't a change each time", async (t) => {
  const root = folder(t),
    ahead = new Date(Date.now() + 3600_000);
  utimesSync(join(root, "deep/er/file"), ahead, ahead);
  await later(30);
  const first = await changed(root, { most: 50 });
  assert.deepEqual((await changed(root, { since: first.at + 20, most: 200 })).paths, []);
});

// Bun's fs.watch on a Mac comes back before it watches (`reschedule` in its fs_events.rs, 1.5.0), so a save right then is lost there. Nothing
// here runs into that: this helper only ever runs in a Linux, and on Node.
const todo =
  Boolean(process.versions.bun) &&
  process.platform === "darwin" &&
  "Bun's fs.watch on a Mac isn't watching yet as it returns";
test("a save made while it's still going through the folders is told", { todo }, async (t) => {
  const root = folder(t);
  for (let i = 0; i < 300; i++) {
    mkdirSync(join(root, `many/${i}`), { recursive: true });
    for (let j = 0; j < 4; j++) writeFileSync(join(root, `many/${i}/${j}`), "");
  }
  await later(30);
  // At several moments, since how long it takes to get there is the PC's to say.
  for (const [i, after] of [10, 30, 60, 100].entries()) {
    const name = `many/99/late-${i}`,
      waits = changed(root, { since: Date.now(), most: 3000 });
    await later(after);
    writeFileSync(join(root, name), "");
    assert.ok(
      names(root, await waits).some((path) => path === name || path === "many/99"),
      `${after} ms into it`,
    );
  }
});

test("a first look goes back to when it was asked for", async (t) => {
  const root = folder(t);
  await later(400);
  writeFileSync(join(root, "deep/new"), "");
  await later(100); // On its way there.
  const said = await changed(root, { since: -300, most: 5000 });
  assert.ok(names(root, said).includes("deep/new"));
  assert.ok(!names(root, said).includes("deep/er/file"));
});

test("what Git ignores and its own objects are left out", async (t) => {
  const root = folder(t);
  execFileSync("git", ["init", "-q", root]);
  writeFileSync(join(root, ".gitignore"), "node_modules\n");
  mkdirSync(join(root, "node_modules/a"), { recursive: true });
  await later(30);
  const waits = changed(root, { most: 1200 });
  await later(300);
  writeFileSync(join(root, "node_modules/a/b"), "");
  writeFileSync(join(root, ".git/objects/c"), "");
  assert.deepEqual(names(root, await waits), []);
  const again = changed(root, { most: 10_000 });
  await later(300);
  writeFileSync(join(root, ".git/HEAD"), "ref: refs/heads/other\n");
  assert.ok(names(root, await again).includes(".git/HEAD"));
});

test("a folder that isn't there is an error", async () => {
  await assert.rejects(changed(join(tmpdir(), "tc-no-such-folder"), { most: 1000 }), /ENOENT/);
});
