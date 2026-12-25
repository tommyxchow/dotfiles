// Focus: a pull request as the few files worth reading. shared/focus-files.js says which those are, in what order and why. This works out
// the rest of the view: what git knows of the files that the choice goes by, the parts to pick from, what a search finds, which pieces of a
// file show, and the rows. Nothing here is of Herdr's, so Node tests it directly.

import { focusFiles } from "./shared/focus-files.js";
import { withoutList } from "./shared/focus-list.js";
import { isManifest } from "./shared/focus-packages.js";
import { kindOf, partsOf } from "./shared/focus-parts.js";
import { byPath, count, thousands } from "./shared/format.js";

// ---- what git knows of the files

const COMMAND_MOST = 8000; // Characters of paths in one command. Windows stops at 32,767.
const HEAD_LINES = 40, // Where a line saying a file is generated can be.
  HEADS_MOST = 200,
  MANIFESTS_MOST = 40,
  AT_ONCE = 8;
function chunksOf(paths) {
  const chunks = [[]];
  let length = 0;
  for (const path of paths) {
    length += path.length + 3;
    if (length > COMMAND_MOST && chunks.at(-1).length) {
      chunks.push([]);
      length = path.length + 3;
    }
    chunks.at(-1).push(path);
  }
  return chunks.filter((chunk) => chunk.length);
}
async function each(list, work) {
  for (let i = 0; i < list.length; i += AT_ONCE) await Promise.all(list.slice(i, i + AT_ONCE).map(work));
}
const MARKS = { set: true, true: true, unset: false, false: false };

// The files with what focusFiles goes by beside their names: the repo's own marks, as the branch it goes into has them, the top of a file
// that says it's generated, and the whole diff of a package manifest. `base` is { sha, to }, with no `to` for the files as they are.
// Whatever git won't say is left out, and then the names alone decide.
export async function knownOf(git, files, { sha, to }) {
  const known = new Map(files.map((file) => [file.path, { ...file }])),
    paths = [...known.keys()],
    there = files.filter(({ status }) => status !== "D").map(({ path }) => path);
  const marks = async (chunk, source) =>
    git(["check-attr", ...source, "-z", "linguist-generated", "linguist-vendored", "--", ...chunk]);
  const heads = new Set();
  await Promise.all([
    each(chunksOf(paths), async (chunk) => {
      let said = await marks(chunk, [`--source=${sha}`]);
      if (said.code !== 0) said = await marks(chunk, []); // Before Git 2.40 only the checkout's own can be asked.
      const parts = said.code === 0 ? said.stdout.split("\0") : [];
      for (let i = 0; i + 2 < parts.length; i += 3) {
        const file = known.get(parts[i]);
        if (file && parts[i + 2] in MARKS) file[parts[i + 1].slice("linguist-".length)] = MARKS[parts[i + 2]];
      }
    }),
    each(chunksOf(there), async (chunk) => {
      const said = await git([
        ...["--literal-pathspecs", "grep", "-n", "-o", "-I", "-i", "-z", "-E"],
        ...["-e", "generated|do not (edit|modify)|don't edit|^export type json ="],
        ...(to ? [to] : ["--untracked"]),
        ...["--", ...chunk],
      ]);
      if (said.code !== 0) return;
      for (const [, name, line] of said.stdout.matchAll(/([^\0\n]+)\0(\d+)[\0:][^\n]*/g))
        if (Number(line) <= HEAD_LINES) heads.add(to ? name.slice(to.length + 1) : name);
    }),
    each(paths.filter(isManifest).slice(0, MANIFESTS_MOST), async (path) => {
      const file = known.get(path),
        said = await git([
          ...["--literal-pathspecs", "diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U99999", sha],
          ...[...(to ? [to] : []), "--", ...(file.oldPath ? [file.oldPath] : []), path],
        ]);
      if (said.code === 0) file.patch = said.stdout;
    }),
    // A picture that only moved: its counts say nothing, and git's own "100%" does.
    (async () => {
      if (!files.some(({ status, binary }) => status === "R" && binary)) return;
      const said = await git(["diff", "--name-status", "-z", "-M", "--diff-filter=R", sha, ...(to ? [to] : [])]),
        parts = said.code === 0 ? said.stdout.split("\0") : [];
      for (let i = 0; i + 2 < parts.length; i += 3)
        if (parts[i] === "R100" && known.has(parts[i + 2])) known.get(parts[i + 2]).same = true;
    })(),
  ]);
  if (to)
    await each([...heads].filter((path) => known.has(path)).slice(0, HEADS_MOST), async (path) => {
      const said = await git(["show", `${to}:${path}`]);
      if (said.code === 0) known.get(path).head = said.stdout.split("\n", HEAD_LINES).join("\n");
    });
  return [...known.values()];
}

// ---- which files, and the parts they fall into

// What the page goes by: focusFiles' answer over the panel's own files, `known` being those with what git said of them. `from` says whose
// split it is: "list" is the description's, "review" one of your sessions' and "rules" Herdr's own.
export function focusOf(files, known, { description = "", review = null } = {}) {
  const own = new Map(files.map((file) => [file.path, file])),
    mine = (file) => own.get(file.path);
  let from = "review",
    found = review ? focusFiles({ files: known, description: review }) : null;
  if (!found?.hasList) {
    found = focusFiles({ files: known, description });
    from = found.hasList ? "list" : "rules";
  }
  const read = found.read.map((one) => ({ ...one, file: mine(one.file) }));
  const rest = found.rest.map((group) => ({ ...group, files: group.files.map(mine) })),
    unlisted = rest.find(({ reason }) => reason === UNLISTED);
  if (unlisted) unlisted.files = biggest(unlisted.files);
  return {
    ...found,
    from,
    read,
    rest: rest.filter((group) => group !== unlisted),
    unlisted: unlisted ?? null,
    parts: partsIn(read),
  };
}
// The same over another copy of the files, by their paths.
export function withFiles(focus, files) {
  const own = new Map(files.map((file) => [file.path, file])),
    mine = (file) => own.get(file.path) ?? file,
    grouped = (group) => group && { ...group, files: group.files.map(mine) };
  return {
    ...focus,
    read: focus.read.map((one) => ({ ...one, file: mine(one.file) })),
    rest: focus.rest.map(grouped),
    unlisted: grouped(focus.unlisted),
    parts: focus.parts.map(grouped),
  };
}
const UNLISTED = "not in the list";
const size = ({ add = 0, del = 0 }) => add + del;
// Code before tests and docs, and what changed the most first.
const biggest = (files) => {
  const isCode = new Map(files.map((file) => [file, kindOf(file) === "code"]));
  return [...files].sort((a, b) => isCode.get(b) - isCode.get(a) || size(b) - size(a) || (a.path < b.path ? -1 : 1));
};

// The parts to pick from, each once and in reading order: the list's own, or for a list without any, those its files' names fall into.
// { part, files }, and none where there's only one.
function partsIn(read) {
  const parts = new Map(),
    put = (part, file) => {
      if (part) parts.set(part, [...(parts.get(part) ?? []), file]);
    };
  for (const { file, part, also = [] } of read)
    for (const one of [part, ...also.map((each) => each.part)]) put(one, file);
  const all = parts.size ? [...parts].map(([part, files]) => ({ part, files })) : partsOf(read.map(({ file }) => file));
  return all.length > 1 ? all : [];
}

export const sumOf = (files) => ({
  count: files.length,
  add: files.reduce((all, { add }) => all + (add || 0), 0),
  del: files.reduce((all, { del }) => all + (del || 0), 0),
});

// ---- words

// Said around what's looked for, as in "just the reconnect logic".
const AROUND = new Set(
  `a an and about all any are bit bits change changed changes code do does file files find focus for from go how i in into is it its just
  logic me my of on only or part parts please show stuff that the them these they thing things this those to want what when where which with`.split(
    /\s+/,
  ),
);
// A word without its ending, so "reconnect" finds "reconnecting" and "merged" finds "merge".
const stem = (word) => (word.length > 5 ? word.replace(/(?:ing|ed|es|s|e)$/, "") : word.replace(/(?<=\w{3})s$/, ""));
const WORDS_MOST = 6;
export function wordsOf(said) {
  const all = said.toLowerCase().match(/[\p{L}\p{N}_.$/-]+/gu) ?? [],
    trimmed = all.map((word) => word.replace(/^[./-]+|[./-]+$/g, "")).filter(Boolean),
    telling = trimmed.filter((word) => !AROUND.has(word));
  return [...new Set((telling.length ? telling : trimmed).map(stem))].slice(0, WORDS_MOST);
}
const has = (text, words) => words.every((word) => text.includes(word));

// Git's own search through the changed lines, one word at a time, since a pull request's diff can be far more than a panel should hold. As a
// pattern that takes either case, which that search has no switch for.
const patternOf = (word) =>
  [...word]
    .map((letter) => {
      const upper = letter.toUpperCase();
      if (/[a-z]/.test(letter)) return `[${upper}${letter}]`;
      if (/[\d_]/.test(letter)) return letter;
      return /\p{L}/u.test(letter) ? (upper === letter ? letter : `(${upper}|${letter})`) : `[${letter}]`;
    })
    .join("");
// The files with every word in their path, their changed lines, or their part and reason in the list, as a Map of path to the words its path
// doesn't have. Null if git
// couldn't say. What nobody reads is left out.
export async function findIn(git, focus, { sha, to }, said) {
  const words = wordsOf(said),
    files = searched(focus);
  if (!words.length) return null;
  const inLines = await Promise.all(
    words.map(async (word) => {
      const found = await git([
        "diff",
        "--no-ext-diff",
        "--name-only",
        "-z",
        "-G",
        patternOf(word),
        sha,
        ...(to ? [to] : []),
      ]);
      return found.code === 0 ? new Set(found.stdout.split("\0")) : null;
    }),
  );
  if (inLines.includes(null)) return null;
  const out = new Map();
  // A part by that name is what was meant, though its lines may never say the word.
  const listed = new Map(focus.read.map((one) => [one.file.path, saysOf(one).join("\n").toLowerCase()]));
  for (const { path } of files) {
    const low = path.toLowerCase(),
      about = listed.get(path) ?? "";
    if (words.every((word, i) => low.includes(word) || about.includes(word) || inLines[i].has(path)))
      out.set(
        path,
        words.filter((word) => !low.includes(word)),
      );
  }
  return out;
}
const saysOf = ({ part, why, also = [] }) =>
  [part, why, ...also.flatMap((each) => [each.part, each.why])].filter(Boolean);
const searched = ({ read, unlisted, rest }) => [
  ...read.map(({ file }) => file),
  ...(unlisted?.files ?? []),
  ...rest.flatMap((group) => (group.counted ? group.files : [])),
];

// ---- which pieces of a file show

const saidIn = (item) =>
  `${item.name ?? ""}\n${(item.rows ?? []).flatMap((row) => (row.kind === "+" || row.kind === "-" ? [row.text] : [])).join("\n")}`.toLowerCase();
const partWords = (part) =>
  (part.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !AROUND.has(word)).map(stem);

// The keys of a file's pieces (`items` of its section) that aren't what was asked for. Empty where nothing tells them apart, so a file is
// never hidden whole. By a search, the pieces without any of the words. By a part, those that are about another part this file is in too.
export function piecesBeside(items, { words = null, part = null, others = [] }) {
  const pieces = items.filter(({ kind }) => kind === "code");
  if (pieces.length < 2) return new Set();
  let beside = [];
  if (words?.length) beside = pieces.filter((item) => !words.some((word) => saidIn(item).includes(word)));
  else if (part && others.length) {
    const mine = partWords(part),
      theirs = others.map(partWords).filter((each) => each.length);
    beside = pieces.filter((item) => {
      const said = saidIn(item);
      return !(mine.length && has(said, mine)) && theirs.some((each) => has(said, each));
    });
  }
  return new Set(beside.length < pieces.length ? beside.map(({ id }) => id) : []);
}

// ---- the page

const ONE = {
  lockfiles: "a lockfile",
  tests: "a test",
  snapshots: "a snapshot",
  translations: "a translation",
  "pictures and other binaries": "a picture or another binary",
  "a line or two": "with only a line or two",
};
// "mostly generated and tests", or what all of them are where that's one thing or two. `groups` as focusFiles gives them.
export function mostlyIn(groups) {
  const sorted = [...groups].sort((a, b) => b.count - a.count),
    total = sorted.reduce((all, group) => all + group.count, 0);
  if (!total) return "";
  if (total === 1) return ONE[sorted[0].reason] ?? sorted[0].reason;
  const top = sorted[0].count > total * 0.8 ? sorted.slice(0, 1) : sorted.slice(0, 2),
    said = top.map(({ reason }) => reason).join(" and ");
  return top.length < sorted.length ? `mostly ${said}` : said;
}
// "53 more, mostly generated and tests", with "files" for a row of its own. "" where there are none.
// By a part it's everything else, whatever that is.
export function restWords(groups, isRow = false, part = null) {
  const total = groups.reduce((all, group) => all + group.count, 0);
  if (!total) return "";
  const more = isRow ? count(total, "more file", "more files") : `${thousands(total)} more`;
  return part ? `${more} outside this part` : `${more}, ${mostlyIn(groups)}`;
}
export const toRead = (many) => `${count(many, "file", "files")} to read`;
export const SOURCES = {
  list: "",
  review: "Sorted by your session's review",
  rules: "Sorted by Herdr",
};

const GROUP = 8, // Rows of a group before the rest fold.
  UNLISTED_ROWS = 5;
const FEW = 4; // As few files as this need no parts or search.
export const isBig = (focus) => focus.read.length > FEW;

// What a view of it shows. `view` is { part, words, hits, extra, opened }: the part picked, the search and what it found, the files opened from
// a row, and the folds that are open. Gives { rows, bands, sum }: the rows of the list, the files whose changes follow it as
// { file, why, part, words, others }, and the size of what's shown.
export function viewOf(focus, { part = null, words = "", hits = null, extra = new Set(), opened = new Set() } = {}) {
  const rows = [],
    bands = [],
    { read, rest, unlisted, packages, parts } = focus;
  const isSearch = Boolean(words.trim() && hits);
  // Of several, the one about what's asked for.
  const looked = isSearch ? wordsOf(words) : [];
  const whyIn = (one) =>
    isSearch
      ? ([one, ...(one.also ?? [])].find((each) =>
          looked.some((word) => `${each.part}\n${each.why}`.toLowerCase().includes(word)),
        )?.why ?? one.why)
      : part && one.part !== part
        ? (one.also?.find((each) => each.part === part)?.why ?? one.why)
        : one.why;
  const partsBy = new Map();
  for (const each of parts) for (const file of each.files) partsBy.set(file, [...(partsBy.get(file) ?? []), each.part]);
  const picked = parts.find((each) => each.part === part),
    inPart = picked && new Set(picked.files);
  const shown = isSearch
    ? read.filter(({ file }) => hits.has(file.path))
    : inPart
      ? read.filter(({ file }) => inPart.has(file))
      : read;
  const band = (file, why) =>
    bands.push({
      file,
      why,
      ...(isSearch && { words: hits.get(file.path) }),
      ...(inPart && { part, others: (partsBy.get(file) ?? []).filter((each) => each !== part) }),
    });
  let heading = null;
  for (const one of shown) {
    if (!isSearch && !inPart && one.part !== heading && (one.part || heading)) {
      heading = one.part;
      rows.push({
        kind: "fpart",
        key: `part|${heading}|${rows.length}`,
        label: heading || "Other",
        picks: parts.some((each) => each.part === heading),
      });
    }
    rows.push({ kind: "frow", key: `row|${one.file.path}`, file: one.file, why: whyIn(one) });
    band(one.file, whyIn(one));
  }
  // Some files under a folded group, with its first ones out where it says so.
  const group = (key, files, label, most, why = "") => {
    const isOpen = opened.has(key),
      out = isOpen || files.length <= most + 1 ? files : files.slice(0, most);
    for (const file of out) rows.push({ kind: "frow", key: `${key}|${file.path}`, file, why, isQuiet: true });
    if (files.length > most + 1)
      rows.push({ kind: "fmore", key: `${key}|more`, foldKey: key, open: isOpen, count: files.length - most, label });
  };
  if (isSearch) {
    const listed = new Set(shown.map(({ file }) => file)),
      others = searched(focus).filter((file) => !listed.has(file) && hits.has(file.path));
    const whyOf = new Map(rest.flatMap(({ reason, files }) => files.map((file) => [file, reason])));
    for (const file of others.slice(0, SEARCH_MOST)) {
      const why = whyOf.get(file) ?? UNLISTED;
      rows.push({ kind: "frow", key: `row|${file.path}`, file, why });
      band(file, why);
    }
    if (others.length > SEARCH_MOST) rows.push({ kind: "fpast", key: "past", count: others.length - SEARCH_MOST });
    return { rows, bands, sum: sumOf(bands.map(({ file }) => file)) };
  }
  if (!inPart) {
    if (unlisted) {
      rows.push({
        kind: "fpart",
        key: "unlisted",
        label: "Not in the list",
        note: count(unlisted.files.length, "file", "files"),
      });
      group("unlisted", unlisted.files, "more", UNLISTED_ROWS);
    }
    if (packages.length) {
      rows.push({ kind: "fpart", key: "packages", label: "Packages" });
      const isOpen = opened.has("packages"),
        out = isOpen || packages.length <= GROUP + 1 ? packages : packages.slice(0, GROUP);
      for (const one of out)
        rows.push({ kind: "fpackage", key: `package|${one.name}|${one.was}|${one.version}`, ...one });
      if (packages.length > GROUP + 1)
        rows.push({
          kind: "fmore",
          key: "packages|more",
          foldKey: "packages",
          open: isOpen,
          count: packages.length - GROUP,
          label: "more packages",
        });
    }
  }
  // What's left out of a part is the other parts too, so its count is always of every file that isn't here.
  const elsewhere = inPart ? read.filter(({ file }) => !inPart.has(file)).map(({ file }) => file) : [];
  const groups = [
    ...(elsewhere.length ? [{ reason: "in other parts", ...sumOf(elsewhere), files: elsewhere }] : []),
    ...(inPart && unlisted ? [unlisted] : []),
    ...rest,
  ];
  if (groups.length) {
    const isOpen = opened.has("rest");
    rows.push({
      kind: "frest",
      key: "rest",
      foldKey: "rest",
      open: isOpen,
      label: restWords(groups, true, part),
      ...sumOf(groups.flatMap(({ files }) => files)),
    });
    if (isOpen)
      for (const { reason, files } of groups) {
        const key = `rest|${reason}`;
        rows.push({
          kind: "fpart",
          key,
          label: reason.charAt(0).toUpperCase() + reason.slice(1),
          note: count(files.length, "file", "files"),
          isQuiet: true,
        });
        group(
          key,
          [...files].sort((a, b) => byPath(a.path, b.path)),
          "more",
          GROUP,
        );
      }
  }
  const here = new Set(bands.map(({ file }) => file.path));
  for (const file of groups.concat(unlisted ?? []).flatMap(({ files }) => files))
    if (extra.has(file.path) && !here.has(file.path)) {
      here.add(file.path);
      band(file, "");
    }
  return { rows, bands, sum: sumOf(shown.map(({ file }) => file)), left: groups };
}
const SEARCH_MOST = 60;

// ---- what the page says beside it

// What's to know before trusting the list, as short sentences.
export function warningsOf({ from, unmatched, unseen = [] }, { late = 0, isSure = true } = {}) {
  const runs =
    unseen.length > 0 &&
    `${count(unseen.length, "built file here runs", "built files here run")} in your workflows, and ${unseen.length > 1 ? "aren't" : "isn't"} in this list`;
  if (from === "rules") return [runs].filter(Boolean);
  const its = from === "review" ? "that review" : "this list";
  const older =
    late === null
      ? `The commits were rewritten since ${its}`
      : isSure
        ? `${count(late, "commit", "commits")} came after ${its}`
        : `${count(late, "commit", "commits")} since this opened, so the list may be older`;
  return [
    late !== 0 && older,
    unmatched && `${count(unmatched, "line of it names a file", "lines of it name files")} that didn't change`,
    runs,
  ].filter(Boolean);
}
export const bodyOf = (description, files) => withoutList(description, files);
