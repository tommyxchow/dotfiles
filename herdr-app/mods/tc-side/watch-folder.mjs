// Waits until something in a folder changes, and says what. Windows is told nothing of a change in a Linux inside it, so for a folder
// in there `watchFolder` in shared/where.js runs this there:
//
//   node watch-folder.mjs <folder> [since] [name]
//
// It prints { at, paths }. `at` is given to the next run as `since`, which then also has what changed in between, and a `since` below
// zero is that many milliseconds ago. `name` is only for whoever wants to find this program and end it. What Git ignores is
// left out, and so are Git's own objects and logs. With nothing for MOST_MS it ends with no paths, so none outlives its window by long.

import { execFile } from "node:child_process";
import { watch } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const MOST_MS = 2 * 60_000,
  SETTLES_MS = 100, // A save is often a few writes.
  CLOCK_MS = 10; // A file's time can be this much behind the clock.

const ignoredIn = (root) =>
  new Promise((done) =>
    execFile(
      "git",
      ["-C", root, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"],
      { maxBuffer: 1 << 26 },
      (error, out) =>
        done(
          new Set(
            error
              ? []
              : out
                  .split("\0")
                  .filter((path) => path.endsWith("/"))
                  .map((path) => resolve(root, path)),
          ),
        ),
    ),
  );

export async function changed(root, { since = null, most = MOST_MS } = {}) {
  const began = Date.now(),
    from = since < 0 ? began + since : since;
  await stat(root);
  const ignored = await ignoredIn(root),
    paths = new Set(),
    watchers = [],
    entered = new Set(),
    left = new Set(); // Neither these nor what's in them is told.
  let tell;
  const told = new Promise((done) => (tell = done)),
    note = (path) => {
      paths.add(path);
      tell();
    },
    // One that's gone by the time it's looked at is a change its own folder tells of.
    look = async (path) => {
      const found = await stat(path).catch(() => null);
      // When it was last touched here, which nothing can set. Its own time can lie, also ahead of now, and would be new on every look.
      if (since !== null && found && found.ctimeMs >= from && found.ctimeMs <= Date.now() + CLOCK_MS) note(path);
    };
  const enter = async (dir) => {
    try {
      // Watched before it's read, so what changes meanwhile is in one of the two.
      const watcher = watch(dir, (what, name) => {
        const path = name ? join(dir, name) : dir;
        if (left.has(path)) return;
        if (what === "rename" || !entered.has(path)) note(path); // A folder of its own tells what changed in it.
      });
      watcher.on("error", () => note(dir));
      watchers.push(watcher);
      entered.add(dir);
    } catch (error) {
      if (dir === root || error.code !== "ENOENT") throw error;
      return;
    }
    const all = await readdir(dir, { withFileTypes: true }).catch(() => []),
      isGit = all.some((one) => one.name === "HEAD") && all.some((one) => one.name === "objects");
    await look(dir);
    for (const one of all) {
      const path = join(dir, one.name);
      if (!one.isDirectory()) await look(path);
      else if (ignored.has(path) || (isGit && /^(objects|logs)$/.test(one.name))) left.add(path);
      else await enter(path);
    }
  };
  let ends;
  try {
    await enter(root);
    await Promise.race([told, new Promise((done) => (ends = setTimeout(done, most)))]);
    if (paths.size) await new Promise((done) => setTimeout(done, SETTLES_MS));
    return { at: Date.now() - CLOCK_MS, paths: [...paths] };
  } finally {
    clearTimeout(ends);
    for (const watcher of watchers) watcher.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, since] = process.argv.slice(2);
  console.log(JSON.stringify(await changed(root, { since: since ? Number(since) : null })));
}
