// Prints the Node tests that cover the changed files named on stdin, one path a line, the surest first. With --steps, each has how
// many files it goes through before it, where 1 is a test that names the file itself.
// A test covers what it names in quotes, like an import or a script it starts, and what that names in turn. A comment links
// nothing. Nor does the statement right under a comment that starts "Only names, no links", like a table of labels.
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
// The code without its comments. One after code goes only when every quote before it is closed, so "a // b" stays whole:
// a link too many costs a minute, and a missing one lets a break through.
function codeOf(file) {
  const text = readFileSync(file, "utf8"),
    shell = file.endsWith(".sh") || /^#!.*\b(?:ba|z)?sh\b/.test(text),
    [whole, after] = shell ? [/^\s*#/, /\s#\s/g] : [/^\s*\/\//, /\s\/\/\s/g];
  return text
    .replace(/^\/\/ Only names, no links\b.*\n(?:\/\/.*\n)*[^]*?;$/gm, "")
    .replace(shell ? /(?!)/ : /^[ \t]*(?:\/\*[^]*?\*\/|<!--[^]*?-->)/gm, "")
    .split("\n")
    .map((line) => {
      if (whole.test(line)) return "";
      for (const { index } of line.matchAll(after)) {
        const before = line.slice(0, index);
        if (!/["'`]/.test(before.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, ""))) return before;
      }
      return line;
    })
    .join("\n");
}
const links = new Map();
const linksOf = (file) => {
  if (!links.has(file)) {
    const text = /\.(?:mjs|js|sh|html)$|^bin\/[^.]+$/.test(file) ? codeOf(file) : "";
    const beside = /readdirSync\((?:here|HERE|import\.meta\.dirname)\)/.test(text)
      ? files.filter((one) => path.posix.dirname(one) === path.posix.dirname(file))
      : [];
    // One that reads every file of a kind covers each of them, by a pattern it gives to globSync or git ls-files, and so does one
    // that lists a folder it names, like "../icons/". work-tools.test.mjs gives "*", since a tool can be named in any file.
    const kinds = [...text.matchAll(/globSync\((\[[^\]]*\]|"[^"]*")|\["ls-files"([^\]]*)\]/g)]
        .flatMap(([, glob, git]) => (glob ?? git).match(/[^"]+(?="(?:[,\]\s]|$))/g) ?? [])
        .filter((kind) => !kind.startsWith("-")),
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
for (const [steps, file] of found.sort(([a], [b]) => a - b))
  console.log(process.argv[2] === "--steps" ? `${steps} ${file}` : file);
