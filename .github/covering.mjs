// Prints the Node tests that cover the changed files named on stdin, one path a line, the surest first.
// A test covers what it names in quotes, like an import or a script it starts, and what that names in turn.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 26 })
    .split("\n")
    .filter(Boolean);
const files = [...new Set(git("ls-files", "-co", "--exclude-standard"))].filter((file) => existsSync(file)),
  all = new Set(files),
  byName = Map.groupBy(files, (file) => path.posix.basename(file));
const QUOTED = /(["'`])((?:[\w@.$ {}-]+\/|\.{1,2}\/)*(?:\$\{\w+\})?[\w@.-]+\.[a-z]\w{0,6})\1/gi;

// Where a quoted name can lead: beside the file, else to every file whose path ends in it. The installer puts herdr-app/shared
// in each panel's own folder, so "./shared/x.js" there is one of those too.
function named(from, name) {
  const beside = path.posix.join(path.posix.dirname(from), name);
  if (all.has(beside)) return [beside];
  const end = name.replace(/^(?:\.{1,2}\/)+/, "").replace(/^.*[{}$ ][^/]*\/|^.*\}/, "");
  return (byName.get(path.posix.basename(end)) ?? []).filter((file) => `/${file}`.endsWith(`/${end}`));
}
const links = new Map();
const linksOf = (file) => {
  if (!links.has(file)) {
    const text = /\.(?:mjs|js|sh|html)$|^bin\/[^.]+$/.test(file) ? readFileSync(file, "utf8") : "";
    const beside = /readdirSync\((?:here|HERE)\)/.test(text)
      ? files.filter((one) => path.posix.dirname(one) === path.posix.dirname(file))
      : [];
    // One that reads every file of a kind covers each of them, and so does one that lists a folder it names, like "../icons/".
    const kinds = [...text.matchAll(/globSync\((\[[^\]]*\]|"[^"]*")/g)].flatMap(
        ([, said]) => said.match(/[^"]+(?="(?:[,\]\s]|$))/g) ?? [],
      ),
      globbed = kinds.flatMap((glob) => files.filter((one) => path.posix.matchesGlob(one, `**/${glob}`))),
      listed = (text.includes("readdirSync(") ? [...text.matchAll(/["'](\.{1,2}\/(?:[\w.-]+\/)*)["']/g)] : []).flatMap(
        ([, folder]) => {
          const at = path.posix.join(path.posix.dirname(file), folder).replace(/\/$/, "");
          return files.filter((one) => path.posix.dirname(one) === at);
        },
      );
    links.set(
      file,
      new Set([
        ...beside,
        ...globbed,
        ...listed,
        ...[...text.matchAll(QUOTED)].flatMap(([, , name]) => named(file, name)),
      ]),
    );
  }
  return links.get(file);
};
// How many steps a test is from a changed file, or Infinity.
function away(test, changed) {
  let round = [test];
  const seen = new Set(round);
  for (let step = 0; round.length; step++) {
    if (round.some((file) => changed.has(file))) return step;
    round = round
      .flatMap((file) => [...linksOf(file)])
      .filter((file) => !seen.has(file) && (/\.test\.\w+$/.test(file) ? false : seen.add(file)));
  }
  return Infinity;
}

const changed = new Set(
  readFileSync(0, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean),
);
const found = files
  .filter((file) => file.endsWith(".test.mjs"))
  .map((file) => [away(file, changed), file])
  .filter(([steps]) => steps < Infinity);
for (const [, file] of found.sort(([a], [b]) => a - b)) console.log(file);
