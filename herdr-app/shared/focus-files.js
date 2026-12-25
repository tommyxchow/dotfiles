// Which files of a pull request are worth reading, in what order and why, so a huge one opens on the parts that matter. Told from the
// changed files and from the list its description may have under "Read these first", by no model. Strangers write all of it, so a path
// from the description is only ever compared with the changed files, a list can't hide what guards sign-in or money, and every file is
// somewhere in the answer. Calls nothing of Herdr's, so Node can test it.

import { capital } from "./decision.js";
import { listIn } from "./focus-list.js";
import { noiseOf } from "./focus-noise.js";
import { packagesIn } from "./focus-packages.js";
import { kindOf, partsOf } from "./focus-parts.js";
import { sensitiveOf } from "./focus-sensitive.js";

// Why a file isn't one to read, in the order the groups are told. Those that nobody reads in any pull request aren't work either, so
// they don't count in its size.
const REASONS = {
  unlisted: "not in the list",
  small: "a line or two",
  test: "tests",
  docs: "docs and examples",
  words: "translations",
  picture: "pictures and other binaries",
  gone: "deleted",
  packages: "package versions",
  lockfile: "lockfiles",
  generated: "generated",
  snapshot: "snapshots",
  built: "built output",
  vendored: "vendored code",
  moved: "moves",
};
const UNCOUNTED = new Set(["packages", "lockfile", "generated", "snapshot", "built", "vendored", "moved"]);
// With no list, what's read first is what runs. A pull request without any is about the next of these it has.
const KINDS = ["code", "test", "docs", "words", "picture", "gone"];
// Past this many files, one with only so many changed lines is most often an import or a name that followed the real change. Not a
// package manifest that does more than its packages: a line there can be a script that runs on every install.
const MANY = 20,
  SMALL = 2;
// And with this few in all there's nothing to skip, so its tests and docs are read as well.
const FEW = 8;
const ALWAYS = "Always read";

const sum = (files) => ({
  count: files.length,
  add: files.reduce((all, { add }) => all + (add || 0), 0),
  del: files.reduce((all, { del }) => all + (del || 0), 0),
});
const sizeOf = ({ add = 0, del = 0 }) => add + del;
const isSmall = (file) => !["A", "C", "D"].includes(file.status) && sizeOf(file) <= SMALL;

// Why it's never read, or null. A mark or a first line that says "generated" is only a claim, so it hides neither a sensitive file nor a
// package manifest, as some of those say so too. One that moved into the workflows starts to run, and out of them stops, which is news.
function neverOf(file, sensitive, found) {
  const { reason, certain } = noiseOf(file) ?? {};
  if (reason === "moved") return sensitiveOf(file.path) === sensitiveOf(file.oldPath ?? file.path) ? reason : null;
  if (certain) return reason;
  if (found) return found.only ? "packages" : null;
  return sensitive ? null : (reason ?? null);
}

// What the rules can say of a file, which isn't much more than its change says. "Changed" would say nothing, so that's left out.
function whyOf({ status }, isMost) {
  if (status === "A" || status === "C") return "new";
  if (status === "R") return "moved and changed";
  return isMost ? "changed the most here" : "";
}

// By a line or two it's a tie.
const isMuchMore = (one, next) => sizeOf(one) > 2 * sizeOf(next);

// Takes the changed files as { path, oldPath, status, add, del, binary } (as the Changes panel has them), each with what's known of
// `same` (a rename git calls 100%, which a picture's counts don't say), `generated` and `vendored` (.gitattributes of the branch it goes into: true, false or nothing), `head` (its first 40 lines or so, since
// a licence can stand before the line that says generated) and `patch` (the diff, only of a package manifest, taken with `-U99999` so that
// it shows which list a line is in), and the description.
//
// Gives { read, rest, packages, counts, hasList, unseen, unmatched }:
//   read       what to read in order, as { file, part, why, from }, where `from` is "list", "always" or "rules"
//   rest       every other file once, as { reason, counted, count, add, del, files }
//   packages   a line for each package that's new, moved or gone, as { name, version, was, paths }
//   counts     { all, size, read } as { count, add, del }; `size` leaves out what nobody reads
//   unseen     those of the rest that a workflow runs, like the built file of an action, which nobody can read and which has its keys
//   unmatched  how many lines of the list name no changed file
export function focusFiles({ files: given, description }) {
  // By path, so the same change always reads the same.
  const files = [...given].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const groups = new Map(Object.keys(REASONS).map((reason) => [reason, []])),
    sensitive = new Map(),
    packages = new Map(),
    manifests = new Set(),
    unseen = [],
    open = new Set();
  for (const file of files) {
    const found = packagesIn(file),
      kind = sensitiveOf(file.path) ?? (file.oldPath && file.status === "R" ? sensitiveOf(file.oldPath) : null);
    const never = neverOf(file, kind, found);
    // One package in ten manifests is one line.
    for (const { path, ...one } of never && never !== "packages" ? [] : (found?.packages ?? [])) {
      const key = JSON.stringify(one);
      if (!packages.has(key)) packages.set(key, { ...one, paths: [] });
      packages.get(key).paths.push(path);
    }
    if (never) {
      groups.get(never).push(file);
      if (kind === "Workflow" && file.status !== "D") unseen.push(file);
    } else {
      open.add(file);
      if (kind) sensitive.set(file, kind);
      if (found) manifests.add(file);
    }
  }

  const list = listIn(description, files),
    versions = new Set(groups.get("packages")),
    // A manifest told by its packages is still one to read when somebody says why.
    listed = list?.items.filter(({ file }) => open.has(file) || versions.has(file)) ?? [],
    hasList = listed.length > 0,
    /** @type {{ file: any, part: string, why: string, from: string, also?: { part: string, why: string }[] }[]} */
    read = listed.map((item) => ({ ...item, from: "list" }));
  for (const { file } of listed) if (!open.delete(file)) versions.delete(file);
  groups.set("packages", [...versions]);
  if (hasList) {
    for (const [file, why] of sensitive)
      if (open.delete(file)) read.push({ file, part: ALWAYS, why: `${why}, not in the list`, from: "always" });
    // A script in one runs on every computer that installs it.
    for (const file of manifests)
      if (open.delete(file))
        read.push({ file, part: ALWAYS, why: "More than its packages, not in the list", from: "always" });
    groups.get("unlisted").push(...open);
  } else {
    const kinds = new Map([...open].map((file) => [file, kindOf(file)])),
      first = KINDS.find((kind) => [...open].some((file) => kinds.get(file) === kind && !sensitive.has(file))),
      main = [...open].filter((file) => sensitive.has(file) || kinds.get(file) === first),
      picked = main.filter(
        (file) => main.length <= MANY || sensitive.has(file) || manifests.has(file) || !isSmall(file),
      ),
      parts = partsOf(picked),
      chosen = new Set(picked);
    if (open.size <= FEW)
      for (const kind of KINDS) {
        const its = [...open].filter((file) => !chosen.has(file) && kinds.get(file) === kind);
        if (its.length) parts.push({ part: capital(REASONS[kind]), files: its });
        for (const file of its) chosen.add(file);
      }
    for (const { part, files: its } of parts) {
      // The most changed comes first in a part, but one line of a sign-in weighs more than a long page.
      const guards = its.filter((file) => sensitive.has(file)),
        others = its.filter((file) => !sensitive.has(file));
      for (const file of guards) read.push({ file, part, why: sensitive.get(file), from: "always" });
      for (const file of others)
        read.push({
          file,
          part,
          why: manifests.has(file)
            ? "more than its packages"
            : whyOf(file, file === others[0] && others.length > 1 && isMuchMore(file, others[1])),
          from: "rules",
        });
    }
    for (const file of open)
      if (!chosen.has(file)) groups.get(kinds.get(file) === first ? "small" : kinds.get(file)).push(file);
  }

  const rest = [...groups]
    .filter(([, its]) => its.length)
    .map(([key, its]) => ({ reason: REASONS[key], counted: !UNCOUNTED.has(key), ...sum(its), files: its }));
  const counts = {
    all: sum(files),
    size: sum([...read.map(({ file }) => file), ...rest.flatMap((group) => (group.counted ? group.files : []))]),
    read: sum(read.map(({ file }) => file)),
  };
  return { read, rest, packages: [...packages.values()], counts, hasList, unseen, unmatched: list?.unmatched ?? 0 };
}
