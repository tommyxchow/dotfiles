// Where lines counted in a commit are in the file as it is now. Changes can show a file as a commit has it (Unpushed, one commit, a
// pull request), and whoever its line numbers go to opens the file itself, which has moved on by whatever came after.

import { capLine, followMarks, hunkRange } from "./diff.js";

const SPAN = /^(\d+)(?:-(\d+))?$/; // Not the old numbering, which says so itself.

const hunksIn = (diff) =>
  diff
    .split("\n")
    .filter((line) => line.startsWith("@@ "))
    .map(hunkRange);
const holds = ({ old }, from, to = from) => old.first <= old.last && old.first <= to && old.last >= from;
const movedBy = (hunks, n) =>
  hunks
    .filter(({ old }) => old.first <= n)
    .reduce((at, { old, new: put }) => at + (put.last - put.first) - (old.last - old.first), n);

// "46-47" as it is after `diff`, which shows no lines around its changes (-U0), or null where one of them was changed or removed.
export function linesAfter(lines, diff) {
  const [, from, to = from] = SPAN.exec(lines).map((n) => (n === undefined ? undefined : +n)),
    hunks = hunksIn(diff);
  if (hunks.some((hunk) => holds(hunk, from, to))) return null;
  return from === to ? `${movedBy(hunks, from)}` : `${movedBy(hunks, from)}-${movedBy(hunks, to)}`;
}

// By the lines that stand once in both (--patience), or one that reads like many others is taken for another of them.
const PLAIN = ["--literal-pathspecs", "diff", "--patience", "-U0", "--no-color", "--no-ext-diff", "--no-textconv"];
// Where a file's lines went from one commit to another, as n => its new number, or null for one that's changed or gone. No
// commit is the file as it is now. Null when git can't say, as with a commit that isn't here any more.
export async function lineMover(git, { at, from }, { to, path }) {
  const ask = async (name) => {
      const ends =
          at && to
            ? [`${at}:${name}`, `${to}:${path}`]
            : at
              ? [`${at}:${name}`, "--", path]
              : [`${to}:${path}`, "--", name],
        said = await git([...PLAIN, ...ends]);
      return said.code === 0 ? hunksIn(said.stdout) : null;
    },
    said = (await ask(from)) ?? (from === path ? null : await ask(path)),
    // Git can't turn that last one round itself.
    hunks = at ? said : said?.map((hunk) => ({ old: hunk.new, new: hunk.old }));
  return hunks ? (n) => (hunks.some((hunk) => holds(hunk, n)) ? null : movedBy(hunks, n)) : null;
}

// The words of files that comments and drafts were counted in, by an id each of those keeps as `textId`. All copies of the panel share them,
// so one that shows the file from before a save, or after it, still knows which line another copy's numbers mean. They're gone once
// Herdr is closed, and a line is then found by its words.
const TEXTS_KEPT = 40;
const TEXTS_LONG = 20_000_000; // In letters, all together.
const TEXTS = Symbol.for("tc-changes.texts");
/** @returns {Map<string, string>} */
const texts = () => (globalThis[TEXTS] ??= new Map());
export const textOf = (id) => texts().get(id);
export function keptText(text) {
  const all = texts(),
    id =
      [...all].find(([, one]) => one === text)?.[0] ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  all.delete(id);
  all.set(id, text); // The one used last goes last.
  let long = [...all.values()].reduce((sum, one) => sum + one.length, 0);
  for (const [old, { length }] of all) {
    if (old === id || (all.size <= TEXTS_KEPT && long <= TEXTS_LONG)) break;
    all.delete(old);
    long -= length;
  }
  return id;
}

const ROUNDS = 40; // How many times over all lines are gone through at most. Those not placed by then are unknown.
// The same for two texts of a file: a line that stands once in both is that line, and so are the lines that read the same right after or
// before one that is. Any other is null, as it may only read the same.
export function moverIn(was, now) {
  if (was === now) return (n) => n;
  if (was === last.was && now === last.now) return last.move;
  const [old, put] = [was, now].map((text) => text.split("\n")),
    at = new Map(),
    spans = [[0, old.length, 0, put.length]];
  let left = ROUNDS * (old.length + put.length); // Lines that change places all over could be gone through once for each line.
  while (spans.length && left > 0) {
    let [a, aEnd, b, bEnd] = spans.pop();
    left -= aEnd - a + bEnd - b;
    const same = inOrder(onceIn(old, a, aEnd), onceIn(put, b, bEnd));
    // Between two of those, the lines right under the first are its own before they're the next one's.
    if (!same.length) {
      while (a < aEnd && b < bEnd && old[a] === put[b]) at.set(++a, ++b);
      while (a < aEnd && b < bEnd && old[aEnd - 1] === put[bEnd - 1]) at.set(aEnd--, bEnd--);
      continue;
    }
    for (const [i, j] of [...same, [aEnd, bEnd]]) {
      if (i < aEnd) at.set(i + 1, j + 1);
      if (a < i && b < j) spans.push([a, i, b, j]);
      [a, b] = [i + 1, j + 1];
    }
  }
  last = { was, now, move: (n) => at.get(n) ?? null };
  return last.move;
}
// Whether every line of a diff's new side is in `text` with its number.
export function readsLike(rows, text) {
  const lines = text.split("\n");
  return rows.every(({ kind, number, text: drawn, raw = drawn }) => {
    if (number === undefined || kind === "-") return true;
    const line = lines[number - 1];
    return line !== undefined && (capLine(` ${line}`).slice(1) === raw || line.replace(/\r$/, "") === raw);
  });
}
let last = { was: null, now: null, move: null }; // Several comments ask the same.
// Each line that stands once from `from` to `end`, with where.
function onceIn(lines, from, end) {
  const at = new Map();
  for (let i = from; i < end; i++) at.set(lines[i], at.has(lines[i]) ? -1 : i);
  return at;
}
// The most of the lines in both that are in the same order in both, as pairs of places.
function inOrder(old, put) {
  const piles = [];
  for (const [line, i] of old) {
    const j = i < 0 ? -1 : (put.get(line) ?? -1);
    if (j < 0) continue;
    let lo = 0,
      hi = piles.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (piles[mid].j < j) lo = mid + 1;
      else hi = mid;
    }
    piles[lo] = { i, j, under: piles[lo - 1] ?? null };
  }
  const pairs = [];
  for (let top = piles.at(-1); top; top = top.under) pairs.push([top.i, top.j]);
  return pairs.reverse();
}
// Whether marks are all on lines taken out, which are numbered in the file as it was before the change, whatever commit is shown.
export const isOld = (marks) => marks.every((mark) => mark[0] === "-");
const lost = (marks) => ({ marks, lines: marks.map(() => null), found: false });
// Where marks counted in another commit are in `after`, given where each line went (`move`), or none of them found without it. Lines
// can read alike, so one that only reads the same isn't it.
export function carryMarks(marks, quote, after, move) {
  if (!move) return lost(marks);
  const stays = (mark) => mark[0] === "-" && !isOld(marks), // Beside new ones, whose numbers are what moved.
    now = marks.map((mark) => (stays(mark) ? mark : `${mark[0]}${move(Number(mark.slice(1))) ?? ""}`)),
    known = now.map((mark) => mark.length > 1),
    at = followMarks(
      now.map((mark, i) => (known[i] ? mark : marks[i])),
      quote,
      after,
    ),
    lines = at.lines.map((line, i) =>
      line && known[i] && (stays(marks[i]) || line.number === Number(now[i].slice(1))) ? line : null,
    );
  return { marks: at.marks, lines, found: at.found && lines.every(Boolean) };
}

// The comments with the numbers their lines have now. One whose lines aren't in the file any more, or that's on work this folder
// isn't on, says which commit its numbers are from, and so does one on lines taken out of another commit than `base`, where the change
// that's shown starts. `git` runs in their folder, and
// `nameOf` gives the name a file has now.
export async function linesNow(comments, git, { base = undefined, nameOf = (path) => path } = {}) {
  const held = new Map(), // Whether what's checked out has a commit in it.
    has = (sha) => {
      if (!held.has(sha))
        held.set(
          sha,
          git(["merge-base", "--is-ancestor", sha, "HEAD"]).then((r) => r.code === 0),
        );
      return held.get(sha);
    };
  return Promise.all(
    comments.map(async (c) => {
      const [sha] = c.from?.split(":") ?? [];
      if (base && sha && sha !== base)
        return {
          ...c,
          lines: `${c.lines.replace(/\)$/, "")} in commit ${sha.replace(/^([0-9a-f]{7})[0-9a-f]+/, "$1")})`,
        };
      if (!c.at || !SPAN.test(c.lines)) return c;
      const path = nameOf(c.path),
        which = path === c.path ? [c.at, "--", path] : [`${c.at}:${c.path}`, "--", path],
        said = (await has(c.at)) ? await git([...PLAIN, ...which]) : null,
        lines = said?.code === 0 ? linesAfter(c.lines, said.stdout) : null;
      return lines ? { ...c, path, lines } : { ...c, lines: `${c.lines} in commit ${c.at.slice(0, 7)}` };
    }),
  );
}
