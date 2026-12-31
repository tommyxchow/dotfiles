// Which of our panels a change reaches, by what each one imports. win.mjs loads those into the private window, and stress.mjs
// times only the screens they draw.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// What differs from where this branch left main, saved or not, as paths in this folder. Null when Git can't say.
export function changedFiles(root = here) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true, stdio: "pipe" });
  try {
    const base = git("merge-base", "HEAD", "origin/main").trim();
    return `${git("diff", "--name-only", "--relative", base, "--", ".")}\n${git("ls-files", "-o", "--exclude-standard", "--", ".")}`
      .split("\n")
      .filter(Boolean);
  } catch {
    return null;
  }
}

// The scripts a panel draws with, from its main.js on, as paths in this folder. `without` leaves out some, and what only they bring.
// A panel's shared files are copied into its own folder, so "./shared/x.js" in one is this folder's shared/x.js.
export const drawnWith = (mod, options) => madeWith(`mods/${mod}/main.js`, options);
function madeWith(first, { root = here, without = () => false } = {}) {
  const seen = new Set(),
    left = [first];
  while (left.length) {
    const file = left.pop();
    if (seen.has(file) || without(file) || !existsSync(join(root, file))) continue;
    seen.add(file);
    for (const [, name] of readFileSync(join(root, file), "utf8").matchAll(/["'](\.\.?\/[^"'\n]+\.js)["']/g)) {
      const own = posix.join(posix.dirname(file), name);
      left.push(own.replace(/^mods\/[^/]+\/shared\//, "shared/"));
    }
  }
  return seen;
}
export const panels = (root = here) =>
  readdirSync(join(root, "mods")).filter((name) => existsSync(join(root, "mods", name, "mod.json")));

// Each panel the changed files reach: one with a file of its own among them, or that draws with one.
export function changedPanels(changed, root = here) {
  const files = changed.filter((file) => !/\.test\.\w+$/.test(file));
  return panels(root).filter((mod) => {
    const drawn = drawnWith(mod, { root });
    return files.some((file) => file.startsWith(`mods/${mod}/`) || drawn.has(file));
  });
}

// Null for the installed layout. A second save can change the layout without changing the list of files.
export function layoutVersion(changed, root = here) {
  const made = madeWith("make-layout.mjs", { root });
  if (!changed.some((file) => made.has(file))) return null;
  const hash = createHash("sha256");
  for (const file of made)
    hash
      .update(file)
      .update("\0")
      .update(readFileSync(join(root, file)))
      .update("\0");
  return hash.digest("hex");
}

// Which of a panel's own pages a change is about: `pages` is { name: which files are that page's }, and the answer has their names.
// A file the panel also draws with elsewhere is about all of them, and about the "rest" too.
export function changedPages(mod, changed, pages, root = here) {
  const all = drawnWith(mod, { root }),
    names = Object.keys(pages),
    without = names.map((name) => drawnWith(mod, { root, without: (file) => pages[name].test(file) })),
    about = new Set();
  for (const file of changed.filter((file) => all.has(file)))
    if (without.every((some) => some.has(file))) return [...names, "rest"];
    else without.forEach((some, i) => some.has(file) || about.add(names[i]));
  return [...about];
}
