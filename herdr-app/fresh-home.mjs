// Makes the home of a shared private window (win.mjs) as a new copy would be, so nothing of the last session's code, settings, layout or
// data is there for the next: run-js fresh-home.mjs <your Herdr's home> <the window's>. Only what differs is copied, in a second or two where
// a whole copy took most of a minute on a full PC (2026-12-24). try.sh adds the shared state itself.
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const [from, home] = process.argv.slice(2);
// What try.sh's build_home copies.
const KEPT = [
  "mods",
  "layouts",
  "themes",
  "fonts",
  "icons",
  "keys.json",
  "installed.json",
  "seen.json",
  "settings.json",
  "update-notes.json",
];
const entries = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const is = (path) => statSync(path, { throwIfNoEntry: false });
function same(from, to) {
  const its = is(from),
    was = is(to);
  if (was && was.isDirectory() !== its.isDirectory()) rmSync(to, { recursive: true, force: true });
  if (its.isDirectory()) {
    mkdirSync(to, { recursive: true });
    const names = entries(from).filter((name) => !name.endsWith(".d.ts") && is(join(from, name)));
    for (const name of entries(to)) if (!names.includes(name)) rmSync(join(to, name), { recursive: true, force: true });
    for (const name of names) same(join(from, name), join(to, name));
  } else if (!was?.isFile() || was.size !== its.size || Math.abs(was.mtimeMs - its.mtimeMs) > 2) {
    copyFileSync(from, to);
    utimesSync(to, its.atime, its.mtime);
  }
}

if (!/^bed-\d$/.test(basename(dirname(home ?? ""))) || basename(home) !== "home") {
  console.error("fresh-home.mjs: that isn't the home of a shared private window, so nothing was touched");
  process.exit(2);
}
for (const name of entries(home))
  if (!KEPT.includes(name) || !is(join(from, name))) rmSync(join(home, name), { recursive: true, force: true });
for (const name of KEPT) if (is(join(from, name))) same(join(from, name), join(home, name));
