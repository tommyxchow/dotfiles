// node --test herdr-app/mods/tc-changes/invariants.test.mjs
// The rules the Changes panel's diff logic relies on without saying so, each checked against
// thousands of seeded random inputs. A broken rule fails with its case's seed and the smallest
// input the shrinker found. The run is deterministic, so running it again replays a failure.
// A rule marked todo is a known counterexample listed for Tommy: it still runs and reports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod } from "../../test/fake-host.mjs";
import { thousands } from "../../shared/format.js";
import { sendFailure } from "../../shared/send.js";

const {
  LIMITS, COMPARE, LINE_CHARS, DEFAULT_BRANCH_REFS, displayColumns, untab, diffRows, hunkRange, splitLines, capLine,
  withGaps, mark, changedRange, changeOf, syntaxFor, tokenize, segments, findMatches, hiddenReason, filterFiles, defaultBranch,
  parseNameStatus, parseNumstat, rowSpans, wrapBreaks, wrapWidth, wrapIndent, breakPieces, lineLabel, oldNumber, splitRows, splitSelection, splitSide, rowPitch, charWidth,
  lineNumberDigits, numberColumns, gutterWidth, quoteRows, readOptions, diffFlags, changeStarts,
  stepChange, nextUnviewed, viewedSig, applyViewed, drawnOffset, closeRange, lineView, followMarks, readsAs,
} = await loadMod("tc-changes/diff.js");

const { reviewMessage } = await loadMod("tc-changes/review-message.js");

// Random cases per rule. Rules that build a whole diff per case, or drive the panel, run a fraction.
const CASES = 2000;
const SEED = 20261205;

// mulberry32: small, fast, and the same sequence on every machine.
function random(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  return { int, chance: (p) => next() < p, pick: (list) => list[int(list.length)], between: (lo, hi) => lo + int(hi - lo + 1) };
}

// The message a broken rule throws, with long runs of one character folded so a 4,000-character
// line doesn't bury the rest.
const brokenBy = (rule, input) => {
  try { rule(input); return null; } catch (error) { return error.message.replace(/(.)\1{29,}/gsu, (run, ch) => `${ch}…[${run.length}×]`); }
};

// Runs `rule` on `cases` generated inputs. On the first failure, shrinks the input and fails
// with the seed and the smallest input that still breaks the rule.
function holds(t, cases, generate, rule) {
  for (let i = 0; i < cases; i++) {
    const seed = SEED + i, input = generate(random(seed));
    if (brokenBy(rule, input) === null) continue;
    const smallest = shrink(input, (candidate) => brokenBy(rule, candidate) !== null);
    assert.fail(`case ${i + 1} of ${cases} (seed ${seed}) broke the rule: ${brokenBy(rule, smallest)}\nsmallest input: ${show(smallest)}`);
  }
  t.diagnostic(`${cases} random cases held`);
}

// Greedy shrinking over plain data: drop chunks of arrays and strings, lower numbers, clear flags.
// Generators emit the source of a case (lines and edits), never derived output, so every
// smaller candidate is still a valid input.
function shrink(value, fails, budget = { left: 4000 }) {
  let best = value;
  for (let improved = true; improved && budget.left > 0;) {
    improved = false;
    for (const candidate of smaller(best)) {
      if (--budget.left <= 0) break;
      if (fails(candidate)) { best = candidate; improved = true; break; }
    }
  }
  return best;
}

function* smaller(value) {
  if (Array.isArray(value) || typeof value === "string") {
    const without = (i, size) => typeof value === "string" ? value.slice(0, i) + value.slice(i + size) : [...value.slice(0, i), ...value.slice(i + size)];
    for (let size = value.length; size >= 1; size = Math.floor(size / 2)) {
      for (let i = 0; i + size <= value.length; i += size) yield without(i, size);
    }
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) for (const part of smaller(value[i])) yield value.with(i, part);
    }
  } else if (typeof value === "number") {
    if (value !== 0) yield 0;
    if (Math.abs(value) > 2) yield Math.trunc(value / 2);
    if (value > 0) yield value - 1;
  } else if (value === true) {
    yield false;
  } else if (value && typeof value === "object") {
    for (const key of Object.keys(value)) for (const part of smaller(value[key])) yield { ...value, [key]: part };
  }
}

const show = (value) => JSON.stringify(value, (_key, v) => typeof v === "string" && v.length > 80 ? `${v.slice(0, 12)}…[${v.length} chars]…${v.slice(-8)}` : v);
const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, k) => from + k);
const increasing = (list) => list.every((n, k) => k === 0 || list[k - 1] < n);

// Lines worth colliding: blanks, braces, tabs, wide glyphs, a NUL, text that looks like diff
// syntax, a lone \r inside a line, and now and then a line around the 4,000-character cap.
const VOCABULARY = ["", "}", "x", "  return x;", "\tif (a) {", "\t\treturn b;", "const a = 1;", "let count = 0;", "café", "行 10 日本語",
  "😀 ok", "x\u0000y", "@@ -1 +1 @@ not a hunk", "\\ not a note", "+plus", "-minus", " lead", "a\rb", "    ", "function f() {",
  "def g():", "# comment", "/* open", "close */", "İstanbul"];

function textLine(r, words) {
  if (r.chance(0.004)) return "w".repeat(r.between(3995, 4003)) + "😀";
  if (r.chance(0.1)) return `line ${r.int(1000)}`;
  return r.pick(words);
}

// A file before and after, as the edits that turn one into the other, plus what the diff
// options and the panel's state need. `extra` is one more edit for a second reload.
function diffSource(r, maxLines = 30) {
  // A small vocabulary makes hunks look alike, which is where identity by content breaks.
  const words = VOCABULARY.slice(0, r.pick([2, 3, 6, VOCABULARY.length]));
  const lines = (count) => Array.from({ length: count }, () => textLine(r, words));
  const old = lines(r.int(maxLines + 1));
  const edit = () => ({ at: r.int(old.length + 1), del: r.int(4), add: lines(r.int(4)) });
  return {
    old, edits: Array.from({ length: r.int(5) }, edit),
    context: r.pick([0, 1, 3, 3, 3]), oldEol: r.chance(0.85), newEol: r.chance(0.85), crlf: false,
    heading: r.chance(0.5), touch: r.chance(0.1), extra: edit(), open: Array.from({ length: 8 }, () => r.chance(0.5)), pick: r.int(1000),
  };
}

// Sorted, clamped, non-overlapping edits; edits that touch merge, as git shows them as one change.
function normalize(edits, length) {
  const out = [];
  for (const e of [...edits].sort((a, b) => a.at - b.at)) {
    const last = out.at(-1), floor = last ? last.at + last.del : 0;
    const at = Math.min(Math.max(e.at, floor), length), del = Math.min(e.del, length - at);
    if (!del && !e.add.length) continue;
    if (last && at === floor) { last.del += del; last.add = [...last.add, ...e.add]; }
    else out.push({ at, del, add: [...e.add] });
  }
  return out;
}

// A unified diff in git's format for a source, from its first @@ on (git may align a change
// differently, but each hunk is one git could print): `context` lines around
// each change, changes within twice that merged into one hunk (or, with `touch`, every change
// its own hunk, so hunks can meet with no line between), a count of 0 starting at the line
// before, the "\ No newline" note, and with `heading` the nearest earlier line that git's
// default funcname takes. Returns the lines, both files, and each hunk's place in the old file.
function build(source) {
  const old = source.old, n = old.length, U = source.context;
  let edits = normalize(source.edits, n);
  const apply = () => {
    const out = [];
    let cursor = 0;
    for (const e of edits) { out.push(...old.slice(cursor, e.at), ...e.add); cursor = e.at + e.del; }
    return [...out, ...old.slice(cursor)];
  };
  const neu = apply();
  // A last empty line always has its newline: without one it would be no line at all.
  const oldEol = !n || source.oldEol || old[n - 1] === "", newEol = !neu.length || source.newEol || neu.at(-1) === "";
  // A kept line stays context only if its newline does: the old last line without one that new
  // lines now follow, or a new last line whose newline differs from the old file's, has changed.
  const origin = [];
  let from = 0;
  for (const e of edits) {
    for (let k = from; k < e.at; k++) origin.push(k);
    for (const _ of e.add) origin.push(null);
    from = e.at + e.del;
  }
  for (let k = from; k < n; k++) origin.push(k);
  const changed = new Set(), lastKept = origin.at(-1);
  if (lastKept != null && (lastKept < n - 1 || oldEol) !== newEol) changed.add(lastKept);
  if (!oldEol && origin.includes(n - 1) && lastKept !== n - 1) changed.add(n - 1);
  if (changed.size) edits = normalize([...edits, ...[...changed].map(k => ({ at: k, del: 1, add: [old[k]] }))], n);
  const raw = (list, eol) => list.map((line, i) => source.crlf && (eol || i < list.length - 1) ? `${line}\r` : line);
  const oldRaw = raw(old, oldEol), newRaw = raw(neu, newEol);
  const blocks = [];
  let shift = 0;
  for (const e of edits) { blocks.push({ ...e, newAt: e.at + shift }); shift += e.add.length - e.del; }
  const groups = [];
  for (const b of blocks) {
    const last = groups.at(-1)?.at(-1);
    if (last && !source.touch && b.at - (last.at + last.del) <= 2 * U) groups.at(-1).push(b);
    else groups.push([b]);
  }
  const lines = [], hunks = [];
  let prevEnd = 0;
  groups.forEach((group, g) => {
    const first = group[0], last = group.at(-1), lastEnd = last.at + last.del;
    const oldFirst = Math.max(prevEnd, first.at - U), oldEnd = Math.min(lastEnd + U, groups[g + 1]?.[0].at ?? n);
    const newFirst = oldFirst + first.newAt - first.at, newEnd = oldEnd + last.newAt + last.add.length - lastEnd;
    const b = oldEnd - oldFirst, d = newEnd - newFirst;
    let heading = "";
    if (source.heading) {
      for (let k = oldFirst - 1; k >= 0; k--) if (/^[A-Za-z_$]/.test(old[k])) { heading = ` ${old[k].replace(/\s+$/, "").slice(0, 80)}`; break; }
    }
    lines.push(`@@ -${b ? oldFirst + 1 : oldFirst}${b === 1 ? "" : `,${b}`} +${d ? newFirst + 1 : newFirst}${d === 1 ? "" : `,${d}`} @@${heading}`);
    const note = "\\ No newline at end of file";
    let o = oldFirst, w = newFirst;
    const context = (until) => {
      for (; o < until; o++, w++) { lines.push(` ${oldRaw[o]}`); if (o === n - 1 && !oldEol) lines.push(note); }
    };
    for (const block of group) {
      context(block.at);
      for (let k = 0; k < block.del; k++, o++) { lines.push(`-${oldRaw[o]}`); if (o === n - 1 && !oldEol) lines.push(note); }
      for (let k = 0; k < block.add.length; k++, w++) { lines.push(`+${newRaw[w]}`); if (w === neu.length - 1 && !newEol) lines.push(note); }
    }
    context(oldEnd);
    hunks.push({ oldFirst, oldEnd, newFirst, newEnd, header: lines.findLast(l => l.startsWith("@@")), firstChange: first.at, firstDeleted: first.del ? old[first.at] : null });
    prevEnd = oldEnd;
  });
  const text = (list, eol) => list.join("\n") + (eol && list.length ? "\n" : "");
  return { old, neu, oldText: text(oldRaw, oldEol), newText: text(newRaw, newEol), lines, hunks, blocks };
}

// The rows the panel draws for a diff, as setLines builds them: each line capped, then numbered.
const drawn = (diff) => diffRows(diff.lines.map(capLine));
const gapsOf = (rows) => rows.filter(row => row.gap).map(row => row.gap);
const someOpen = (rows, fileLines, mask) => new Set(gapsOf(withGaps(rows, fileLines)).filter((_, k) => mask[k % mask.length]).map(g => g.key));
const allOpen = (rows, fileLines) => withGaps(rows, fileLines, new Set(gapsOf(withGaps(rows, fileLines)).map(g => g.key)));
const newSide = (rows) => rows.filter(row => row.kind === "+" || row.kind === " ");
const oldSide = (rows) => rows.filter(row => row.kind === "-" || row.kind === " ");
const numbered = (rows) => rows.filter(row => row.number !== undefined);
// A diff and the same diff after one more edit, with git's default 3 lines of context, which
// is what the panel asks for, so rules about reloads judge only what the panel can meet.
const reload = (source) => [build({ ...source, context: 3 }), build({ ...source, context: 3, edits: [...source.edits, source.extra] })];

// --- Parsing and numbering ---------------------------------------------------------------

test("a file's lines split back to what was joined, with or without the last newline, LF or CRLF", (t) => {
  holds(t, CASES, (r) => ({ lines: Array.from({ length: r.int(6) }, () => textLine(r, VOCABULARY)), eol: r.chance(0.5), crlf: r.chance(0.3) }), ({ lines, eol, crlf }) => {
    const text = lines.join(crlf ? "\r\n" : "\n") + (eol && lines.length ? (crlf ? "\r\n" : "\n") : "");
    // A last empty line with no newline after it is no line at all: the text just ends with a newline.
    const expected = !eol && lines.at(-1) === "" ? lines.slice(0, -1) : lines;
    assert.deepEqual(splitLines(text), expected);
  });
});

test("a hunk header reads back as the lines git's header counts cover on each side", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    for (const hunk of build(source).hunks) {
      const parsed = hunkRange(hunk.header);
      assert.deepEqual(parsed.old, { first: hunk.oldFirst + 1, last: hunk.oldEnd }, hunk.header);
      assert.deepEqual(parsed.new, { first: hunk.newFirst + 1, last: hunk.newEnd }, hunk.header);
    }
  });
});

test("diff rows are one per line, and each side's numbers count up through every hunk without a skip inside one", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source), rows = drawn(diff);
    assert.equal(rows.length, diff.lines.length);
    assert.ok(increasing(newSide(rows).map(row => row.number)), "new-side numbers go up");
    assert.ok(increasing(oldSide(rows).map(oldNumber)), "old-side numbers go up");
    // Every added line once, numbered where it sits in the new file.
    const added = diff.blocks.flatMap(b => b.add.map((_, k) => b.newAt + k + 1));
    assert.deepEqual(rows.filter(row => row.kind === "+").map(row => row.number), added);
    const removed = diff.blocks.flatMap(b => range(b.at + 1, b.at + b.del));
    assert.deepEqual(rows.filter(row => row.kind === "-").map(row => row.number), removed);
  });
});

test("every numbered row has text to draw, even an empty line", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source);
    for (const row of numbered(allOpen(drawn(diff), splitLines(diff.newText)))) assert.ok(row.text.length > 0, `row ${mark(row)}`);
  });
});

// --- Gaps between hunks ------------------------------------------------------------------

test("with every gap open, the rows hold each line of both files exactly once, in order", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source);
    if (!diff.hunks.length) return;
    const rows = allOpen(drawn(diff), splitLines(diff.newText));
    assert.deepEqual(newSide(rows).map(row => row.number), range(1, diff.neu.length), "new file");
    assert.deepEqual(oldSide(rows).map(oldNumber), range(1, diff.old.length), "old file");
  });
});

// The whole-file view draws every line from git's own output, so it says how each line reads.
function linesReadAlike(source) {
  const diff = build(source), whole = build({ ...source, context: 1e9 });
  if (!diff.hunks.length) return;
  const gapped = newSide(allOpen(drawn(diff), splitLines(diff.newText))).map(row => row.text);
  assert.deepEqual(gapped, newSide(drawn(whole)).map(row => row.text));
}

test("a line shown by opening a gap reads exactly as the whole-file view draws it", (t) => {
  holds(t, CASES, (r) => diffSource(r), linesReadAlike);
});

test("a CRLF file's lines read the same opened from a gap as in the diff", { todo: "tracked diff rows keep the \\r that the working-tree read drops" }, (t) => {
  holds(t, CASES / 4, (r) => ({ ...diffSource(r), crlf: true }), linesReadAlike);
});

test("closed gaps add no lines but the end row, and opening one puts its lines right after the row that opened it", (t) => {
  holds(t, CASES / 2, (r) => diffSource(r), (source) => {
    const diff = build(source), rows = drawn(diff), fileLines = splitLines(diff.newText);
    const closed = withGaps(rows, fileLines);
    const body = closed.filter(row => row.gap?.key !== "end");
    assert.deepEqual(body.map(row => row.kind + row.text), rows.map(row => row.kind + row.text));
    for (const gap of gapsOf(closed)) {
      const opened = withGaps(rows, fileLines, new Set([gap.key]));
      const at = opened.findIndex(row => row.gap?.key === gap.key);
      const shown = opened.slice(at + 1, at + 1 + gap.count);
      assert.equal(opened.length, closed.length + gap.count, `gap ${gap.key}`);
      assert.deepEqual(shown.map(row => row.shown && row.number), range(gap.first, gap.first + gap.count - 1), `gap ${gap.key}`);
      assert.ok(!opened[at + 1 + gap.count]?.shown, `gap ${gap.key} shows no more than its count`);
    }
  });
});

test("gap keys are unique and don't change with which gaps are open", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source), rows = drawn(diff), fileLines = splitLines(diff.newText);
    const keys = gapsOf(withGaps(rows, fileLines)).map(g => g.key);
    assert.equal(new Set(keys).size, keys.length, "unique");
    const open = someOpen(rows, fileLines, source.open);
    assert.deepEqual(gapsOf(withGaps(rows, fileLines, open)).map(g => g.key), keys, "the same with some open");
  });
});

test("whatever is open, line numbers only go up and no two numbered rows share a mark", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source), rows = drawn(diff), fileLines = splitLines(diff.newText);
    const out = withGaps(rows, fileLines, someOpen(rows, fileLines, source.open));
    assert.ok(increasing(newSide(out).map(row => row.number)), "new side");
    assert.ok(increasing(oldSide(out).map(oldNumber)), "old side");
    const marks = numbered(out).map(mark);
    assert.equal(new Set(marks).size, marks.length, "marks are unique");
  });
});

test("a comment on a hidden line finds exactly one gap to open, and then exactly one row", (t) => {
  holds(t, CASES / 2, (r) => diffSource(r), (source) => {
    const diff = build(source), rows = drawn(diff), fileLines = splitLines(diff.newText);
    if (!diff.hunks.length) return;
    const closed = withGaps(rows, fileLines);
    const visible = new Set(newSide(closed).map(row => row.number));
    for (const line of range(1, diff.neu.length).filter(l => !visible.has(l))) {
      // As jumpToMark looks: a closed gap whose span holds the line.
      const holding = gapsOf(closed).filter(g => line >= g.first && line < g.first + g.count);
      assert.equal(holding.length, 1, `line ${line} sits in one gap`);
      const opened = withGaps(rows, fileLines, new Set([holding[0].key]));
      assert.equal(opened.filter(row => row.number !== undefined && mark(row) === ` ${line}`).length, 1, `line ${line} shows once`);
    }
  });
});

test("a gap read against a file that changed since the diff ran still numbers up and shows that file's lines", (t) => {
  holds(t, CASES, (r) => ({ first: diffSource(r), second: diffSource(r) }), ({ first, second }) => {
    const rows = drawn(build(first)), fileLines = splitLines(build(second).newText);
    const out = allOpen(rows, fileLines);
    assert.ok(increasing(newSide(out).map(row => row.number)), "new side");
    // How that file's line draws as a context line of a diff.
    for (const row of out.filter(row => row.shown)) assert.equal(row.text, diffRows([capLine(` ${fileLines[row.number - 1]}`)])[0].text);
  });
});

// Which old lines a gap covers, 0-based and half-open, keyed as withGaps keys it.
function gapRegions(diff, rows) {
  const regions = new Map();
  const hunkRows = withGaps(rows, splitLines(diff.newText)).filter(row => row.kind === "@" && row.gap?.key !== "end");
  hunkRows.forEach((row, h) => {
    if (row.gap) regions.set(row.gap.key, { from: h ? diff.hunks[h - 1].oldEnd : 0, to: diff.hunks[h].oldFirst, hunk: diff.hunks[h] });
  });
  const last = diff.hunks.at(-1);
  if (last && last.oldEnd < diff.old.length) regions.set("end", { from: last.oldEnd, to: diff.old.length });
  return regions;
}

// The gaps the mask picks, as the old-side ranges the panel keeps for gaps you opened.
const openRanges = (rows, fileLines, mask) => ({ old: gapsOf(withGaps(rows, fileLines)).filter((_, k) => mask[k % mask.length]).map(g => g.old) });

// The panel keeps the ranges you opened until you click again, so each reload in a row gets the
// same ranges against the newest diff.
function openGapsSurvive(source, versions = reload(source)) {
  const [before, ...reloads] = versions;
  if (!before.hunks.length) return;
  const rowsBefore = drawn(before), fileBefore = splitLines(before.newText);
  const open = openRanges(rowsBefore, fileBefore, source.open);
  const was = gapRegions(before, rowsBefore);
  const opened = gapsOf(withGaps(rowsBefore, fileBefore, open)).filter(g => g.open).map(g => was.get(g.key));
  // The unchanged lines you could read because you opened their gap, by old line number.
  const read = withGaps(rowsBefore, fileBefore, open).filter(row => row.shown).map(row => row.old);
  for (const after of reloads) {
    if (!after.hunks.length) continue;
    const rowsAfter = drawn(after), fileAfter = splitLines(after.newText), now = gapRegions(after, rowsAfter);
    const reloaded = withGaps(rowsAfter, fileAfter, open);
    for (const gap of gapsOf(reloaded)) {
      const region = now.get(gap.key);
      // The gap above the same hunk: one that starts and first changes where it did, which an
      // edit elsewhere leaves alone. The gap itself may be shorter if a new hunk came between.
      const same = opened.find(o => !o.hunk || !region.hunk ? !o.hunk && !region.hunk
        : o.hunk.oldFirst === region.hunk.oldFirst && o.hunk.firstChange === region.hunk.firstChange && o.hunk.firstDeleted === region.hunk.firstDeleted);
      const overlaps = opened.some(o => o.from < region.to && region.from < o.to);
      if (same) assert.ok(gap.open, `the gap above the hunk at old line ${region.hunk ? region.hunk.oldFirst + 1 : "end"} was open and that hunk didn't change, but the gap closed`);
      if (gap.open) assert.ok(overlaps, `the gap over old lines ${region.from + 1}-${region.to} opened, though no open gap covered those lines`);
    }
    // A line you opened that the edit left unchanged is still on screen, wherever it now sits.
    const unchanged = new Set(oldSide(allOpen(rowsAfter, fileAfter)).filter(row => row.kind === " ").map(row => row.old));
    const visible = new Set(oldSide(reloaded).filter(row => row.kind === " ").map(row => row.old));
    for (const line of read) if (unchanged.has(line)) assert.ok(visible.has(line), `old line ${line} was open and is unchanged, but it's hidden again`);
  }
}

test("an open gap stays open across a reload that edits elsewhere, and no gap you didn't open opens", (t) => {
  holds(t, CASES, diffSource, openGapsSurvive);
});

test("lines you opened stay shown across two reloads in a row, even when an edit lands inside their gap", (t) => {
  holds(t, CASES / 2, (r) => ({ ...diffSource(r), extra2: { at: r.int(31), del: r.int(4), add: Array.from({ length: r.int(4) }, () => textLine(r, VOCABULARY.slice(0, 3))) } }), (source) => {
    const version = (edits) => build({ ...source, context: 3, edits });
    openGapsSurvive(source, [version(source.edits), version([...source.edits, source.extra]), version([...source.edits, source.extra, source.extra2])]);
  });
});

test("closing an open gap hides only its lines: every other open gap stays open, halves of a split one too", (t) => {
  holds(t, CASES / 2, diffSource, (source) => {
    const [before, after] = reload(source);
    if (!before.hunks.length || !after.hunks.length) return;
    const open = openRanges(drawn(before), splitLines(before.newText), source.open);
    const rows = drawn(after), fileLines = splitLines(after.newText);
    const shown = gapsOf(withGaps(rows, fileLines, open)).filter(g => g.open);
    for (const closing of shown) {
      const left = { old: closeRange(open.old, closing.old) };
      const now = new Map(gapsOf(withGaps(rows, fileLines, left)).map(g => [g.key, g.open]));
      assert.equal(now.get(closing.key), false, `the gap over old lines ${closing.old.join("-")} closed`);
      for (const other of shown) if (other !== closing) assert.ok(now.get(other.key), `closing ${closing.old.join("-")} also closed ${other.old.join("-")}`);
    }
  });
});

// Copy-pasted code: a block that appears twice, changed in its second copy, and then the same
// change made in its first copy, above, so the reload adds a hunk exactly like the one below.
function copiedBlock(r) {
  const words = VOCABULARY.slice(0, r.pick([3, 6, VOCABULARY.length]));
  const lines = (count) => Array.from({ length: count }, () => textLine(r, words));
  const block = ["function f() {", ...lines(r.between(6, 10))], filler = () => lines(r.between(7, 12));
  const head = filler(), middle = filler(), at = r.between(4, block.length - 1), add = lines(r.int(3));
  const second = head.length + block.length + middle.length;
  return {
    old: [...head, ...block, ...middle, ...block, ...filler()], edits: [{ at: second + at, del: 1, add }],
    context: 3, oldEol: true, newEol: true, crlf: false, heading: true, touch: false,
    extra: { at: head.length + at, del: 1, add }, open: [true, r.chance(0.5)], pick: 0,
  };
}

test("an open gap stays on its own hunk when the same change is made to a copy of its code above", (t) => {
  holds(t, CASES / 4, copiedBlock, openGapsSurvive);
});

// The view the panel re-finds comments in, for one diff.
const viewOf = (diff) => lineView(drawn(diff), splitLines(diff.newText));

test("a comment's mark finds the line it quoted after a reload that edits above it", (t) => {
  holds(t, CASES, diffSource, (source) => {
    const [before, after] = reload(source);
    const rowsBefore = drawn(before), fileBefore = splitLines(before.newText);
    const open = someOpen(rowsBefore, fileBefore, source.open);
    const candidates = numbered(withGaps(rowsBefore, fileBefore, open)).filter(row => row.kind === " ");
    if (!candidates.length) return;
    const commented = candidates[source.pick % candidates.length];
    // Only a line that is still unchanged context after the reload has one right answer.
    const reloaded = allOpen(drawn(after), splitLines(after.newText));
    if (!reloaded.some(row => row.kind === " " && row.old === commented.old)) return;
    const { marks } = followMarks([mark(commented)], quoteRows([commented]), viewOf(after), viewOf(before), true);
    const found = reloaded.find(row => row.number !== undefined && mark(row) === marks[0]);
    assert.equal(found?.old, commented.old, `the comment on old line ${commented.old} (${mark(commented)}) now finds ${marks[0]}, old line ${found?.old}`);
  });
});

// An agent editing the working tree, in the new file's own line numbers: insert, delete or
// replace lines, or move a run of them. Three batches of edits, each a reload.
function agentSource(r) {
  const words = VOCABULARY.slice(0, r.pick([2, 3, 6, VOCABULARY.length]));
  const edit = () => ({ at: r.int(32), del: r.int(4), add: Array.from({ length: r.pick([0, 0, 1, 2, 3]) }, () => textLine(r, words)), move: r.chance(0.2), to: r.int(32) });
  return {
    base: Array.from({ length: r.int(31) }, () => textLine(r, words)),
    edits: Array.from({ length: 3 }, () => Array.from({ length: r.int(4) }, edit)),
    open: Array.from({ length: 8 }, () => r.chance(0.5)), pick: r.int(1000), span: r.pick([1, 1, 1, 2, 3]),
  };
}

// The working tree after each batch, as lines { id, text }. The id says which line is which
// whatever its text: `o<k>` is the base file's line k, `n<k>` a line the agent wrote.
function agentVersions(source) {
  let file = source.base.map((text, k) => ({ id: `o${k}`, text })), written = 0;
  // Always three versions, even after the shrinker drops a batch.
  return [0, 1, 2].map((b) => {
    for (const e of source.edits[b] ?? []) {
      const at = Math.min(e.at, file.length), del = Math.min(e.del, file.length - at), cut = file.slice(at, at + del);
      file = [...file.slice(0, at), ...e.add.map((text) => ({ id: `n${written++}`, text })), ...file.slice(at + del)];
      if (e.move && cut.length) file.splice(Math.min(e.to, file.length), 0, ...cut);
    }
    return file;
  });
}

// Indices of the longest run of values that goes up, skipping negative ones.
function longestRise(values) {
  const best = values.map(() => ({ length: 0, prev: -1 }));
  let end = -1;
  values.forEach((v, i) => {
    if (v < 0) return;
    best[i] = { length: 1, prev: -1 };
    for (let j = 0; j < i; j++) if (values[j] >= 0 && values[j] < v && best[j].length + 1 > best[i].length) best[i] = { length: best[j].length + 1, prev: j };
    if (end < 0 || best[i].length > best[end].length) end = i;
  });
  const kept = new Set();
  for (let i = end; i >= 0; i = best[i].prev) kept.add(i);
  return kept;
}

// The base file's diff to one version, with git's 3 lines of context: the longest run of base
// lines still in order is unchanged, and every other line removed or added.
function agentDiff(source, version) {
  const baseLine = version.map((line) => line.id[0] === "o" ? Number(line.id.slice(1)) : -1), kept = longestRise(baseLine);
  const edits = [];
  let at = 0, add = [];
  version.forEach((line, i) => {
    if (!kept.has(i)) { add.push(line.text); return; }
    if (baseLine[i] > at || add.length) edits.push({ at, del: baseLine[i] - at, add });
    at = baseLine[i] + 1; add = [];
  });
  if (source.base.length > at || add.length) edits.push({ at, del: source.base.length - at, add });
  const diff = build({ old: source.base, edits, context: 3, oldEol: true, newEol: true, crlf: false, heading: true, touch: false });
  assert.deepEqual(diff.neu, version.map((line) => line.text), "the diff's new side is the version");
  return diff;
}

// A line's text as the panel compares it: cut as a diff line, then drawn.
const readAs = (text) => untab(capLine(` ${text}`).slice(1)) || " ";

// Comments a reviewer made on the first version's diff, re-found as the panel does in the
// last version: `reloads` is each view it reloaded through, or none for a file opened after the
// edits. Each comment's lines are judged by id in the last version.
function commentsFollow(source, { reloads, opened = false }) {
  const versions = agentVersions(source), diffs = versions.map((v) => agentDiff(source, v));
  const rowsBefore = drawn(diffs[0]), fileBefore = splitLines(diffs[0].newText);
  const candidates = numbered(withGaps(rowsBefore, fileBefore, someOpen(rowsBefore, fileBefore, source.open)));
  if (!candidates.length) return;
  const start = source.pick % candidates.length, rows = candidates.slice(start, start + source.span);
  const quote = quoteRows(rows);
  let result = { marks: rows.map(mark) };
  if (opened) result = followMarks(result.marks, quote, viewOf(diffs[reloads]));
  else for (let k = 1; k <= reloads; k++) result = followMarks(result.marks, quote, viewOf(diffs[k]), viewOf(diffs[k - 1]), true);
  const version = versions[reloads], diff = diffs[reloads];
  // A file back as it was has no diff to draw, so no row to land on.
  if (!diff.hunks.length) return;
  const shown = allOpen(drawn(diff), splitLines(diff.newText)), byMark = new Map(numbered(shown).map((row) => [mark(row), row]));
  const unchanged = (k) => shown.some((row) => row.kind === " " && row.old === k);
  rows.forEach((row, i) => {
    const landed = byMark.get(result.marks[i]), was = `the comment on ${mark(row)} "${row.text.slice(0, 20)}"`;
    const id = row.kind === "-" ? `o${row.number - 1}` : versions[0][row.number - 1].id, at = version.findIndex((line) => line.id === id);
    if (row.kind !== "+") {
      const k = Number(id.slice(1)) + 1;
      // An old line keeps its number on the old side, which no edit to the working tree moves.
      // Opened with no earlier view, an unchanged line is found by its new-side text instead.
      if (row.kind === "-" || !opened) {
        if (unchanged(k)) assert.ok(landed?.kind === " " && landed.old === k, `${was} (old line ${k}, unchanged) landed on ${result.marks[i]}`);
        else assert.ok(landed?.kind === "-" && landed.number === k, `${was} (old line ${k}, now removed) landed on ${result.marks[i]}`);
      } else if (at >= 0 && version.filter((line) => readAs(line.text) === readAs(row.raw)).length === 1) assert.equal(landed?.number, at + 1, `${was} landed on ${result.marks[i]}`);
      return;
    }
    const unique = (text) => version.filter((line) => readAs(line.text) === readAs(text)).length === 1;
    if (at >= 0 && unique(row.raw)) assert.ok(landed?.kind === "+" && landed.number === at + 1, `${was} (now line ${at + 1}) landed on ${result.marks[i]}`);
    if (opened) return;
    if (version.length) assert.ok(landed, `${was} landed on ${result.marks[i]}, which isn't a line of the diff`);
    if (reloads !== 1) return;
    // The unchanged lines around it in the first version that are still unchanged now, as new
    // line numbers now: the added line sat between them, wherever they moved.
    const kept = (line) => line?.id[0] === "o" && unchanged(Number(line.id.slice(1)) + 1) && shown.some((r) => r.kind === " " && r.old === Number(line.id.slice(1)) + 1 && r.number);
    const nowAt = (line) => version.findIndex((v) => v.id === line.id) + 1;
    let above = 0, below = version.length + 1;
    for (let k = row.number - 2; k >= 0; k--) if (kept(versions[0][k])) { above = nowAt(versions[0][k]); break; }
    for (let k = row.number; k < versions[0].length; k++) if (kept(versions[0][k])) { below = nowAt(versions[0][k]); break; }
    const between = (n) => n > above && n < below;
    // Still between them: found, on a line that reads the same. With neither, as in a new file,
    // a repeated line can't be told from its copies, so it may be left unfound.
    const placeable = above > 0 || below <= version.length;
    if (at >= 0 && between(at + 1) && !placeable && result.lines[i]) assert.ok(readsAs(landed?.raw, quote[i]), `${was} landed on ${result.marks[i]}, which reads otherwise`);
    if (at >= 0 && between(at + 1) && placeable) assert.ok(result.lines[i] && readsAs(landed?.raw, quote[i]), `${was} is still line ${at + 1}, between lines ${above} and ${below}, but landed on ${result.marks[i]}`);
    // Never on a far line that only reads the same: only between them, or a moved added line no other line reads like.
    if (result.lines[i]) assert.ok(between(landed.number) || (landed.kind === "+" && unique(landed.raw)), `${was} was found on ${result.marks[i]}, outside lines ${above} to ${below}`);
  });
  // A bar shows only where a comment's line reads as its quote, so a found line must.
  result.lines?.forEach((line, i) => assert.ok(!line || readsAs(line.text, quote[i]), `a found line reads as its quote: ${line?.mark}`));
}

test("a comment follows its lines across a reload while the agent adds, removes, replaces and moves lines around them", (t) => {
  holds(t, CASES, agentSource, (source) => commentsFollow(source, { reloads: 1 }));
});

test("a comment follows its lines across two reloads in a row", (t) => {
  holds(t, CASES / 2, agentSource, (source) => commentsFollow(source, { reloads: 2 }));
});

test("a comment on a file opened after the agent edited it finds each line whose text is unique", (t) => {
  holds(t, CASES / 2, agentSource, (source) => commentsFollow(source, { reloads: 2, opened: true }));
});

test("the end of a 140,000-line file opens in full, each line once, with hunks that meet", (t) => {
  const r = random(SEED);
  const old = Array.from({ length: 140000 }, (_, k) => k % 7 ? `line ${k}` : "");
  const edits = [0, 1, 2, 50000, 50001, 139990].map(at => ({ at, del: 1, add: [`edited ${at}`, "行 😀"] }));
  for (const touch of [false, true]) {
    const diff = build({ old, edits, context: 1, oldEol: r.chance(0.5), newEol: true, crlf: false, heading: true, touch });
    const rows = allOpen(drawn(diff), splitLines(diff.newText));
    assert.deepEqual(newSide(rows).map(row => row.number), range(1, diff.neu.length));
    assert.deepEqual(oldSide(rows).map(oldNumber), range(1, old.length));
    const { at } = splitRows(rows);
    assert.equal(at.filter(cell => cell === undefined).length, 0);
  }
  t.diagnostic("2 cases of 140,000 lines held");
});

// --- Side by side ------------------------------------------------------------------------

test("side by side gives every row a cell, each cell names rows that map back to it, in order on each side", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source), base = drawn(diff), fileLines = splitLines(diff.newText);
    const rows = withGaps(base, fileLines, someOpen(base, fileLines, source.open));
    const { cells, at } = splitRows(rows);
    rows.forEach((_, i) => assert.ok(Number.isInteger(at[i]) && at[i] >= 0 && at[i] < cells.length, `row ${i} has a cell`));
    cells.forEach((cell, c) => {
      const named = [cell.hunk, cell.note, cell.left, cell.right].filter(i => i !== undefined && i !== null);
      assert.ok(named.length > 0, `cell ${c} names a row`);
      for (const i of named) assert.equal(at[i], c, `row ${i} maps back to cell ${c}`);
      if (cell.left != null) assert.ok("- ".includes(rows[cell.left].kind) && rows[cell.left].kind !== "", `cell ${c}: the left side holds old lines`);
      if (cell.right != null) assert.ok("+ ".includes(rows[cell.right].kind) && rows[cell.right].kind !== "", `cell ${c}: the right side holds new lines`);
      if (rows[cell.left]?.kind === " ") assert.equal(cell.right, cell.left, `cell ${c}: context sits on both sides`);
    });
    const left = cells.map(c => c.left).filter(i => i != null), right = cells.map(c => c.right).filter(i => i != null);
    assert.ok(increasing(left) && increasing(right), "each side reads down in order");
    assert.deepEqual(left, rows.flatMap((row, i) => row.kind === "-" || row.kind === " " ? [i] : []), "every old line on the left once");
    assert.deepEqual(right, rows.flatMap((row, i) => row.kind === "+" || row.kind === " " ? [i] : []), "every new line on the right once");
  });
});

test("a side-by-side cell's removed and added lines are the pair whose changed words get marked", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const rows = drawn(build(source));
    for (const cell of splitRows(rows).cells) {
      if (rows[cell.left]?.kind === "-" && rows[cell.right]?.kind === "+") {
        assert.equal(rows[cell.left].partner, rows[cell.right], `"${rows[cell.left].text}" beside "${rows[cell.right].text}" has no word marks`);
      }
    }
  });
});

test("a selection covers rows in order on its own side, and its label never runs backwards", (t) => {
  holds(t, CASES, (r) => ({ ...diffSource(r), a: r.int(60), b: r.int(60), side: r.pick(["before", "after"]) }), (source) => {
    const diff = build(source), base = drawn(diff), fileLines = splitLines(diff.newText);
    const rows = withGaps(base, fileLines, someOpen(base, fileLines, source.open));
    const { cells } = splitRows(rows);
    const label = (picked, side) => {
      const [, first, last = first] = /^(\d+)(?:-(\d+))?/.exec(lineLabel(picked, side));
      assert.ok(+first <= +last, `"${lineLabel(picked, side)}" runs backwards`);
    };
    if (cells.length) {
      const a = source.a % cells.length, b = source.b % cells.length;
      const picked = splitSelection(rows, cells, a, b, source.side);
      const indices = picked.map(row => rows.indexOf(row));
      assert.ok(increasing(indices), "in order, each once");
      const sideKinds = source.side === "before" ? "- " : "+ ";
      assert.ok(picked.every(row => row.number !== undefined && sideKinds.includes(row.kind)), "numbered rows on the chosen side");
      if (picked.length) label(picked, source.side);
      const all = splitSelection(rows, cells, 0, cells.length - 1, source.side);
      assert.equal(all.length, rows.filter(row => row.number !== undefined && sideKinds.includes(row.kind)).length, "the whole range takes every row on that side");
    }
    if (rows.length) {
      const lo = Math.min(source.a, source.b) % rows.length, hi = Math.max(source.a, source.b) % rows.length;
      const picked = rows.slice(Math.min(lo, hi), Math.max(lo, hi) + 1).filter(row => row.number !== undefined);
      if (picked.length) label(picked, "after");
    }
  });
});

// --- Change stepping ---------------------------------------------------------------------

test("each change is one stop for next change, in both views", (t) => {
  holds(t, CASES, (r) => diffSource(r), (source) => {
    const diff = build(source), base = drawn(diff), fileLines = splitLines(diff.newText);
    const rows = withGaps(base, fileLines, someOpen(base, fileLines, source.open));
    const starts = changeStarts(rows);
    assert.equal(starts.length, diff.blocks.length, "one start per change");
    assert.ok(starts.every(i => (rows[i].kind === "+" || rows[i].kind === "-")), "each start is a changed row");
    const { at } = splitRows(rows);
    assert.ok(increasing(starts.map(i => at[i])), "side by side, each start is its own row, so every press moves");
  });
});

test("next and previous change visit every change once around the file, from any anchor", (t) => {
  holds(t, CASES, (r) => ({ starts: Array.from({ length: r.int(8) }, () => r.int(100)), anchor: r.int(120) - 10 }), ({ starts: raw, anchor }) => {
    const starts = [...new Set(raw)].sort((a, b) => a - b);
    if (!starts.length) { assert.equal(stepChange(starts, anchor, 1), -1); return; }
    assert.equal(stepChange(starts, anchor, 1), starts.find(s => s > anchor) ?? starts[0]);
    assert.equal(stepChange(starts, anchor, -1), starts.findLast(s => s < anchor) ?? starts.at(-1));
    const visited = [];
    for (let at = starts[0], k = 0; k < starts.length; k++) { visited.push(at); at = stepChange(starts, at, 1); }
    assert.deepEqual(visited, starts, "forward visits each once");
    for (const s of starts) assert.equal(stepChange(starts, stepChange(starts, s, 1), -1), s, "back undoes forward");
  });
});

test("after ticking Viewed, the next file is the first unviewed one after it, wrapping, never itself", (t) => {
  holds(t, CASES, (r) => ({ viewed: Array.from({ length: r.int(7) }, () => r.chance(0.6)), at: r.int(8) - 1 }), ({ viewed, at: rawAt }) => {
    const files = viewed.map((v, k) => ({ path: `f${k}`, viewed: v }));
    const at = files.length ? Math.min(rawAt, files.length - 1) : -1;
    const order = files.map((_, k) => (at + 1 + k) % files.length).filter(k => k !== at);
    assert.equal(nextUnviewed(files, at), order.find(k => !files[k].viewed) ?? -1);
  });
});

// --- Words, tokens and pieces ------------------------------------------------------------

const CODE_CHARS = ["a", "b", "Z", "_", "$", "1", "0", " ", ".", "(", ")", '"', "'", "`", "\\", "/", "*", "#", "-", "+", "=", "行", "😀", "😁", "é", "\t"];
const codeText = (r, max = 24) => Array.from({ length: r.int(max) }, () => r.pick(CODE_CHARS)).join("");

// A pair of lines a little apart: one rewritten from the other by a replace, insert or delete.
function linePair(r) {
  const before = codeText(r);
  if (r.chance(0.2)) return { before, after: codeText(r) };
  const at = r.int(before.length + 1), cut = r.int(4);
  return { before, after: before.slice(0, at) + codeText(r, 5) + before.slice(at + cut) };
}

test("a word mark leaves the rest of the line identical on both sides and stays inside it", (t) => {
  holds(t, CASES, linePair, ({ before, after }) => {
    const range = changedRange(before, after);
    if (!range) return;
    const [bs, be] = range.before, [as, ae] = range.after;
    assert.ok(0 <= bs && bs <= be && be <= before.length && 0 <= as && as <= ae && ae <= after.length, "inside the lines");
    assert.equal(bs, as, "both marks start at the same place");
    assert.equal(before.slice(0, bs), after.slice(0, as), "the same before the marks");
    assert.equal(before.slice(be), after.slice(ae), "the same after the marks");
    if (before.isWellFormed() && after.isWellFormed()) {
      assert.ok(before.slice(bs, be).isWellFormed() && after.slice(as, ae).isWellFormed(), "no mark holds half a character");
    }
  });
});

test("a word mark never splits an identifier, at either end, on either side", (t) => {
  const word = (ch) => ch !== undefined && /[\w$]/.test(ch);
  holds(t, CASES, linePair, ({ before, after }) => {
    const range = changedRange(before, after);
    if (!range) return;
    for (const [text, [from, to], side] of [[before, range.before, "removed"], [after, range.after, "added"]]) {
      if (from === to) continue;
      assert.ok(!(word(text[from - 1]) && word(text[from])), `the ${side} mark "${text.slice(from, to)}" starts inside a word of "${text}"`);
      assert.ok(!(word(text[to - 1]) && word(text[to])), `the ${side} mark "${text.slice(from, to)}" ends inside a word of "${text}"`);
    }
  });
});

test("a pair's word marks are the same whichever line is drawn first", (t) => {
  holds(t, CASES, linePair, ({ before, after }) => {
    const header = ["@@ -1 +1 @@", `-${before}`, `+${after}`];
    const one = diffRows(header), two = diffRows(header);
    const removedFirst = [changeOf(one[1]), changeOf(one[2])];
    const addedOfTwo = changeOf(two[2]), removedOfTwo = changeOf(two[1]);
    assert.deepEqual([removedOfTwo, addedOfTwo], removedFirst);
  });
});

test("tokens put back together are the line, with no empty token and no two neighbors of one kind", (t) => {
  holds(t, CASES, (r) => ({ text: r.chance(0.02) ? codeText(r).repeat(40) : codeText(r, 40), family: r.pick(["slash", "hash", "json", null]), inBlock: r.chance(0.3) }), ({ text, family, inBlock }) => {
    const result = tokenize(text, family, family === "slash" && inBlock);
    assert.equal(result.tokens.map(token => token.text).join(""), text);
    if (text) assert.ok(result.tokens.every(token => token.text.length > 0), "no empty token");
    assert.ok(result.tokens.every((token, k) => k === 0 || result.tokens[k - 1].kind !== token.kind), "neighbors differ in kind");
    if (family !== "slash") assert.equal(result.inBlock, false, "only slash languages carry a block comment");
  });
});

test("a line inside a block comment that never closes it leaves the next line in the comment", { todo: "a line too long to color resets the comment, so the lines after it color as code" }, (t) => {
  holds(t, CASES / 4, (r) => ({ text: codeText(r, 40).replaceAll("*", "").repeat(r.chance(0.2) ? 30 : 1) }), ({ text }) => {
    assert.equal(tokenize(text, "slash", true).inBlock, true, `${text.length} characters`);
  });
});

test("pieces put back together are the line, cut exactly at the word mark and the find matches", (t) => {
  holds(t, CASES, (r) => {
    const text = codeText(r, 40), a = r.int(text.length + 1), b = r.int(text.length + 1);
    const marks = [];
    for (let from = r.int(5); from < text.length; from += 1 + r.int(8)) {
      const to = Math.min(text.length, from + 1 + r.int(4));
      marks.push({ from, to, current: false });
      from = to;
    }
    if (marks.length) marks[r.int(marks.length)].current = true;
    return { text, family: r.pick(["slash", "hash", null]), change: r.chance(0.7) ? [Math.min(a, b), Math.max(a, b)] : null, marks };
  }, ({ text, family, change, marks }) => {
    const pieces = segments(tokenize(text, family).tokens, change, marks);
    assert.equal(pieces.map(p => p.text).join(""), text);
    let at = 0;
    for (const piece of pieces) {
      const from = at, to = at + piece.text.length;
      at = to;
      assert.ok(to > from, "no empty piece");
      for (const cut of [...(change ?? []), ...marks.flatMap(m => [m.from, m.to])]) assert.ok(!(from < cut && cut < to), `piece ${from}-${to} crosses ${cut}`);
      assert.equal(piece.changed, Boolean(change) && from >= change[0] && to <= change[1], `piece ${from}-${to} changed`);
      const hit = marks.find(m => from >= m.from && to <= m.to);
      assert.equal(piece.match, hit ? (hit.current ? "current" : "match") : null, `piece ${from}-${to} match`);
    }
  });
});

test("a wrapped line's lines put back together are the line, each within its columns, never splitting a glyph", (t) => {
  holds(t, CASES, (r) => ({ text: codeText(r, 120), columns: 1 + r.int(40) }), ({ text, columns }) => {
    const drawn = untab(text), breaks = wrapBreaks(drawn, columns);
    // No room yet, as before the panel is measured, means no wrapping at all.
    if (columns < 1) { assert.deepEqual(breaks, []); return; }
    const starts = [0, ...breaks], lines = starts.map((at, k) => drawn.slice(at, starts[k + 1] ?? drawn.length));
    assert.equal(lines.join(""), drawn);
    if (displayColumns(drawn) <= columns) assert.deepEqual(breaks, [], "a line that fits doesn't break");
    for (const [k, at] of breaks.entries()) {
      assert.ok(at > starts[k] && at < drawn.length, `break ${at} moves forward and leaves a line after it`);
      assert.ok(!/[\ud800-\udbff]/.test(drawn[at - 1]), `break ${at} splits a surrogate pair`);
    }
    const indent = wrapIndent(drawn, columns);
    for (const [k, line] of lines.entries()) {
      // Lines after the first have the indent less room. A glyph wider than that gets a line of its
      // own, and one closing punctuation mark and any spaces may hang past the edge.
      const glyphs = [...line.replace(/ +$/, "")], body = /^[ ,;)\]}]$/.test(glyphs.at(-1) ?? "") ? glyphs.slice(0, -1).join("") : glyphs.join("");
      const room = k ? columns - indent : columns, width = wrapWidth(body);
      assert.ok(width <= room + 1e-9 || [...body].length <= 1, `"${line}" is ${width} columns of ${room}`);
    }
    // Breaking the drawn pieces there gives the same lines, piece for piece, less the spaces each
    // line ends with at a break.
    const pieces = segments(tokenize(drawn, "slash").tokens, null, []);
    assert.deepEqual(breakPieces(pieces, breaks).map(line => line.map(p => p.text).join("")), lines.map((line, k) => k < lines.length - 1 ? line.replace(/ +$/, "") : line));
  });
});

test("with wrapped lines and comments, every row's lines and comment space lead back to that row", (t) => {
  holds(t, CASES / 4, (r) => {
    const count = r.int(60), row = r.between(10, 30);
    return { count, row, tall: Array.from({ length: r.int(8) }, () => [r.int(count + 2) - 1, 1 + r.int(5)]), extra: Array.from({ length: r.int(4) }, () => [r.int(count + 2) - 1, r.int(120)]) };
  }, ({ count, row, tall, extra }) => {
    const spans = rowSpans(count, row, new Map(extra), new Map(tall));
    if (count <= 0) { assert.equal(spans.at(0).index, -1); return; }
    for (let i = 0; i < count; i++) {
      const top = spans.top(i), line = spans.line(i), size = Array.isArray(spans.sizes) ? spans.sizes[i] : spans.sizes;
      assert.deepEqual(spans.at(top), { index: i, below: null }, `row ${i}'s first line`);
      assert.deepEqual(spans.at(top + line - 1), { index: i, below: null }, `row ${i}'s last line`);
      if (size > line) assert.deepEqual(spans.at(top + line), { index: i, below: 0 }, `row ${i}'s comment space`);
      assert.equal(spans.top(i + 1), top + size, `row ${i + 1} starts where row ${i} ends`);
    }
    assert.equal(spans.total, spans.top(count));
  });
});

// --- Find --------------------------------------------------------------------------------

const QUERY_CHARS = ["a", "A", "x", "1", " ", "\t", ".", "*", "(", "[", "\\", "^", "$", "|", "?", "+", "{", "-", "/", "é", "É", "İ", "i", "行", "😀", "\ud83d"];

test("find returns real, non-overlapping hits in numbered rows, in reading order, up to its limit", (t) => {
  holds(t, CASES, (r) => ({ ...diffSource(r, 12), query: Array.from({ length: 1 + r.int(3) }, () => r.pick(QUERY_CHARS)).join(""), limit: r.chance(0.3) ? 1 + r.int(5) : 10000 }), (source) => {
    const diff = build(source), rows = allOpen(drawn(diff), splitLines(diff.newText));
    const matches = findMatches(rows, source.query, source.limit);
    assert.ok(matches.length <= source.limit, "limit");
    matches.forEach((m, k) => {
      assert.ok(rows[m.row].number !== undefined, "a numbered row");
      const row = rows[m.row];
      assert.ok(0 <= m.from && m.from < m.to && m.to <= row.raw.length, "inside the file's text");
      // Drawn, the hit covers the same characters, each tab as the spaces that pad it.
      const hit = row.raw.slice(m.from, m.to);
      const asDrawn = new RegExp(`^${hit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\t/g, " {1,4}")}$`, "u");
      assert.match(row.text.slice(drawnOffset(row, m.from), drawnOffset(row, m.to)), asDrawn, "the drawn highlight covers the hit");
      const prev = matches[k - 1];
      if (prev) assert.ok(prev.row < m.row || (prev.row === m.row && prev.to <= m.from), "reading order, no overlap");
    });
    const all = findMatches(rows, source.query, Infinity);
    assert.deepEqual(matches, all.slice(0, source.limit), "the limit cuts the full list");
    // ASCII has one case mapping, so a plain scan says what every hit should be.
    if (/^[\x00-\x7f]*$/.test(source.query) && rows.every(row => /^[\x00-\x7f]*$/.test(row.text))) {
      const q = source.query.toLowerCase(), expected = [];
      rows.forEach((row, i) => {
        if (row.number === undefined) return;
        const text = row.raw.toLowerCase();
        for (let from = text.indexOf(q); from >= 0; from = text.indexOf(q, from + q.length)) expected.push({ row: i, from, to: from + q.length });
      });
      assert.deepEqual(all, expected);
    }
  });
});

test("find and copy see the file's own text", (t) => {
  holds(t, CASES / 4, (r) => diffSource(r, 12), (source) => {
    const diff = build(source), rows = drawn(diff);
    const changedLines = diff.lines.filter(line => line[0] === "+" || line[0] === "-" || line[0] === " ");
    assert.deepEqual(quoteRows(rows.filter(row => row.number !== undefined)).map(line => line[0] + line.slice(2)), changedLines.map(capLine));
  });
});

// --- Small helpers -----------------------------------------------------------------------

test("a tab pads to the next 4-column stop as the panel measures width, and nothing else in the line changes", (t) => {
  holds(t, CASES, (r) => ({ text: codeText(r, 30) }), ({ text }) => {
    let expected = "";
    for (const ch of text) expected += ch === "\t" ? " ".repeat(4 - displayColumns(expected) % 4) : ch;
    assert.equal(untab(text), expected);
  });
});

test("a capped line keeps the start of the line and never cuts a character in half", (t) => {
  holds(t, CASES, (r) => ({ head: r.between(3990, 4005), tail: r.pick(["😀", "行", "a", "😀😀"]) }), ({ head, tail }) => {
    const line = "w".repeat(head) + tail, capped = capLine(line);
    if (!line.isWellFormed()) return;
    assert.ok(capped.length <= LINE_CHARS + "… (line truncated)".length, "bounded");
    assert.ok(line.startsWith(capped.replace("… (line truncated)", "")), "keeps the start");
    assert.ok(capped.isWellFormed(), `${line.length} characters cut into a lone surrogate`);
  });
});

test("the number column fits every number drawn, and no drawn number loses its column", (t) => {
  holds(t, CASES, (r) => ({ ...diffSource(r), size: r.between(9, 24) }), (source) => {
    const diff = build(source), base = drawn(diff), fileLines = splitLines(diff.newText);
    const rows = withGaps(base, fileLines, someOpen(base, fileLines, source.open));
    const digits = lineNumberDigits(rows), columns = numberColumns(rows);
    for (const row of numbered(rows)) {
      if (row.kind !== "+") { assert.ok(columns.includes("old"), `${mark(row)} needs the old column`); assert.ok(String(oldNumber(row)).length <= digits); }
      if (row.kind !== "-") { assert.ok(columns.includes("new"), `${mark(row)} needs the new column`); assert.ok(String(row.number).length <= digits); }
    }
    assert.ok(gutterWidth(digits, source.size) >= digits * charWidth(source.size) + 2);
  });
});

test("name-status and numstat output parse back to the entries git wrote, paths of any shape", (t) => {
  const path = (r) => Array.from({ length: 1 + r.int(4) }, () => r.pick(["src", "a b", "x\ty", "行", "😀", "-", "R087", "a\nb", ".", "1\t2"])).join("/");
  holds(t, CASES, (r) => Array.from({ length: r.int(6) }, () => {
    const letter = r.pick(["M", "A", "D", "T", "U", "R", "C"]);
    return { letter, path: path(r), oldPath: "RC".includes(letter) ? path(r) : undefined, add: r.chance(0.1) ? "-" : r.int(500), del: r.int(500) };
  }), (entries) => {
    const names = entries.map(e => e.oldPath !== undefined ? `${e.letter}087\0${e.oldPath}\0${e.path}\0` : `${e.letter}\0${e.path}\0`).join("");
    assert.deepEqual(parseNameStatus(names), entries.map(e => e.oldPath !== undefined ? { letter: e.letter, oldPath: e.oldPath, path: e.path } : { letter: e.letter, path: e.path }));
    const unique = [...new Map(entries.map(e => [e.path, e])).values()];
    const del = (e) => e.add === "-" ? "-" : e.del;
    const stat = unique.map(e => e.oldPath !== undefined ? `${e.add}\t${del(e)}\t\0${e.oldPath}\0${e.path}\0` : `${e.add}\t${del(e)}\t${e.path}\0`).join("");
    const parsed = parseNumstat(stat);
    assert.deepEqual(Object.keys(parsed).sort(), unique.map(e => e.path).sort(), "one entry per new path");
    for (const e of unique) assert.deepEqual(parsed[e.path], { add: e.add === "-" ? 0 : e.add, del: e.add === "-" ? 0 : e.del, binary: e.add === "-" });
    const twice = parseNumstat(stat, parseNumstat(stat));
    for (const e of unique) assert.equal(twice[e.path].add, 2 * parsed[e.path].add, "halves add up");
  });
});

test("the file filter keeps exactly the files whose path or old path holds every term, in order", (t) => {
  holds(t, CASES, (r) => ({
    files: Array.from({ length: r.int(8) }, () => ({ path: r.pick(["src/App.tsx", "docs/a b.md", "İndex.js", "lib/行.ts", "README"]), oldPath: r.chance(0.2) ? "old/Name.js" : undefined })),
    query: Array.from({ length: r.int(4) }, () => r.pick(["src", "APP", " ", "  ", ".", "md", "old", "i", "行", "name", "\n"])).join(r.pick([" ", ""])),
  }), ({ files, query }) => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const expected = files.filter(f => terms.every(term => f.path.toLowerCase().includes(term) || (f.oldPath ?? "").toLowerCase().includes(term)));
    assert.deepEqual(filterFiles(files, query), expected);
  });
});

test("the default branch is the best ref present whatever order git lists them in", (t) => {
  const kinds = ["refs/remotes/origin/HEAD", ...DEFAULT_BRANCH_REFS.slice(1), "refs/heads/main/wip", "refs/tags/main"];
  holds(t, CASES, (r) => ({
    refs: kinds.filter(() => r.chance(0.5)).map(ref => ({ ref, type: ref.startsWith("refs/tags") ? r.pick(["tag", "commit"]) : "commit", sha: `s${r.int(9)}`, target: ref.endsWith("HEAD") && r.chance(0.7) ? r.pick(["refs/remotes/origin/main", "refs/remotes/origin/trunk"]) : "" })),
    order: Array.from({ length: 8 }, () => r.int(100)),
  }), ({ refs, order }) => {
    const listing = (list) => list.map(e => `${e.sha} ${e.type} ${e.ref} ${e.target}`).join("\n");
    const shuffled = refs.map((e, k) => [order[k % order.length], e]).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
    const picked = defaultBranch(listing(refs));
    assert.deepEqual(defaultBranch(listing(shuffled)), picked, "order doesn't matter");
    const best = DEFAULT_BRANCH_REFS.map(ref => refs.find(e => e.ref === ref && e.type === "commit" && (ref !== "refs/remotes/origin/HEAD" || e.target))).find(Boolean);
    assert.deepEqual(picked, best ? { name: (best.target || best.ref).replace(/^refs\/(remotes|heads)\//, ""), sha: best.sha } : null);
  });
});

test("saved options always read back as valid options, and the flags follow them", (t) => {
  holds(t, CASES, (r) => ({ text: r.pick(["", "null", "[]", "1", "{", '{"compare":"last","hideWhitespace":true}', '{"wholeFile":"yes"}', '{"compare":"nope"}', "\u0000", undefined]), file: r.chance(0.5) }), ({ text, file }) => {
    const options = readOptions(text);
    assert.ok(COMPARE.includes(options.compare) && typeof options.hideWhitespace === "boolean" && typeof options.wholeFile === "boolean");
    const flags = diffFlags(options, { file });
    assert.equal(flags.includes("-w"), options.hideWhitespace);
    assert.equal(flags.some(f => f.startsWith("-U")), file && options.wholeFile);
  });
});

test("a viewed mark shows only while the remembered signature matches, and drops only for files gone from the list", (t) => {
  holds(t, CASES, (r) => {
    const files = Array.from({ length: r.int(6) }, (_, k) => ({ path: `f${k}`, status: r.pick(["M", "A", "D"]), add: r.int(3), del: r.int(3), fresh: r.chance(0.3) }));
    const stored = {}, hashes = {};
    for (const f of files) {
      if (r.chance(0.5)) hashes[f.path] = `h${r.int(2)}`;
      if (r.chance(0.6)) stored[f.path] = r.chance(0.5) ? (f.fresh ? `blob:h${r.int(2)}` : viewedSig(f)) : "stale";
    }
    if (r.chance(0.5)) stored.gone = "M:1:1";
    return { files, stored, hashes };
  }, ({ files, stored, hashes }) => {
    const kept = applyViewed(files, stored, hashes);
    for (const f of files) {
      const sig = f.fresh ? (hashes[f.path] ? `blob:${hashes[f.path]}` : undefined) : viewedSig(f);
      assert.equal(f.viewed, sig !== undefined && stored[f.path] === sig, f.path);
    }
    assert.deepEqual(kept, Object.fromEntries(files.filter(f => stored[f.path] !== undefined).map(f => [f.path, stored[f.path]])));
  });
});

test("the pointer always lands on a row in range, further down as it moves down", (t) => {
  holds(t, CASES, (r) => ({ y: r.int(2000) - 50, dy: r.int(100), zoom: r.pick([0.5, 1, 1.25, 2]), top: r.int(5000), height: r.between(10, 30), count: r.int(300) }), ({ y, dy, zoom, top, height, count }) => {
    const spans = rowSpans(count, height, new Map([[Math.floor(count / 2), dy * 3]]));
    const here = spans.at(y / zoom + top).index, below = spans.at((y + dy) / zoom + top).index;
    if (count <= 0) { assert.equal(here, -1); return; }
    assert.ok(here >= 0 && here < count && here <= below);
  });
});

test("small numbers and measures: thousands, widths, sides, row heights, syntax and hidden files", (t) => {
  holds(t, CASES, (r) => ({ n: r.int(1e9) * (r.chance(0.5) ? 1 : 1000), a: codeText(r), b: codeText(r), x: r.int(1000), width: 1 + r.int(1000), size: r.between(8, 30), lh: r.pick([1, 1.2, 1.5]), add: r.int(5000), del: r.int(5000), ext: r.pick(["js", "PY", "Json", "txt", "", "Dockerfile"]) }), (c) => {
    const grouped = thousands(c.n);
    assert.equal(grouped.replaceAll(",", ""), String(c.n));
    assert.ok(grouped.split(",").every((part, k) => k === 0 ? part.length >= 1 && part.length <= 3 : part.length === 3), grouped);
    // Wide glyphs never span the two halves here, so widths add.
    assert.equal(displayColumns(c.a + c.b), displayColumns(c.a) + displayColumns(c.b));
    assert.ok(displayColumns(c.a) >= c.a.length);
    assert.equal(splitSide(c.x, c.width), c.x < c.width / 2 ? "before" : "after");
    assert.ok(rowPitch(c.size + 1, c.lh) >= rowPitch(c.size, c.lh), "a bigger font never gets shorter rows");
    assert.equal(syntaxFor(`dir/file.${c.ext}`), syntaxFor(`dir/file.${c.ext.toLowerCase()}`), "extensions ignore case");
    assert.equal(hiddenReason({ path: "src/a.js", add: c.add, del: c.del }), c.add + c.del > LIMITS.autoLines ? "large" : null);
  });
});

test("a review message numbers every comment and quotes at most 12 lines of each", (t) => {
  holds(t, CASES / 4, (r) => Array.from({ length: r.int(5) }, () => ({ path: "src/a.js", lines: `${1 + r.int(9)}`, quote: Array.from({ length: r.int(20) }, () => codeText(r, 8)), text: codeText(r, 10) || "note" })), (comments) => {
    const message = reviewMessage(comments, "C:/repos/api/");
    comments.forEach((c, i) => assert.ok(message.includes(`\n\n${i + 1}. src/a.js:${c.lines}\n`), `comment ${i + 1}`));
    const quoted = message.split("\n").filter(line => line.startsWith("   > ")).length;
    assert.equal(quoted, comments.reduce((sum, c) => sum + Math.min(c.quote.length, 12) + (c.quote.length > 12 ? 1 : 0), 0));
  });
});

test("a failed send always says something", (t) => {
  holds(t, CASES / 4, (r) => ({ stdout: r.pick(["", "{", "null", '{"error":null}', '{"error":{"kind":"blocked"}}', '{"error":{"message":"gone"}}', "plain", "  "]), stderr: r.pick(["", "  ", "boom"]), code: r.int(3) }), (result) => {
    const said = sendFailure(result);
    assert.ok(typeof said === "string" && said.trim().length > 0);
  });
});

// --- What the fixed counterexamples looked like ------------------------------------------

test("a renamed identifier is marked whole on both lines, not from the middle of the new name", () => {
  const range = changedRange("let count = 1;", "let newCount = 1;");

  assert.equal("let count = 1;".slice(...range.before), "count");
  assert.equal("let newCount = 1;".slice(...range.after), "newCount");
});

test("a changed last line with no newline gets word marks and is one stop for next change", () => {
  const rows = diffRows(["@@ -1 +1 @@", "-const a = 1;", "\\ No newline at end of file", "+const a = 2;", "\\ No newline at end of file"]);

  assert.equal(rows[1].text.slice(...changeOf(rows[1])), "1");
  assert.equal(rows[3].text.slice(...changeOf(rows[3])), "2");
  assert.deepEqual(changeStarts(rows), [1]);
});

test("a changed emoji is marked whole, though it shares its first half with the old one", () => {
  const range = changedRange("ok 😀 done", "ok 😁 done");

  assert.equal("ok 😀 done".slice(...range.before), "😀");
  assert.equal("ok 😁 done".slice(...range.after), "😁");
});

test("a tab after a wide glyph pads to the stop that the glyph's two columns reach", () => {
  assert.equal(untab("行\tx"), "行  x");
});

test("with diff.suppressBlankEmpty, an empty context line still counts as a line", () => {
  const rows = diffRows(["@@ -1,4 +1,4 @@", " a", "", "-b", "+B", " c"]);

  assert.deepEqual(rows.map(mark), ["@undefined", " 1", " 2", "-3", "+3", " 4"]);
});

test("a line cut at the cap right before an emoji drops the whole emoji, not half of it", () => {
  assert.equal(capLine("w".repeat(3999) + "😀"), "w".repeat(3999) + "… (line truncated)");
});

// --- Against git and the panel -----------------------------------------------------------

test("diffs from real git keep the same rules: each line once, numbers up, one cell per row", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tc-changes-invariants-"));
  const cases = 20;
  try {
    for (let i = 0; i < cases; i++) {
      const r = random(SEED + i), source = { ...diffSource(r, 40), crlf: r.chance(0.2) };
      const diff = build(source), a = join(dir, "a.txt"), b = join(dir, "b.txt");
      writeFileSync(a, diff.oldText); writeFileSync(b, diff.newText);
      // Half the cases print an empty context line as nothing, as diff.suppressBlankEmpty does,
      // and the machine's own diff.external is off, as the panel turns it off.
      const blank = `diff.suppressBlankEmpty=${i % 2 === 0}`;
      const result = spawnSync("git", ["-c", blank, "diff", "--no-index", "--no-color", "--no-ext-diff", `-U${source.context}`, "--", a, b], { encoding: "utf8" });
      assert.ok(result.status === 0 || result.status === 1, result.stderr);
      const all = result.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex(line => line.startsWith("@@"));
      assert.equal(first >= 0, diff.oldText !== diff.newText, `seed ${SEED + i}: git printed a hunk exactly when the files differ`);
      if (first < 0) continue;
      const rows = diffRows(all.slice(first).map(capLine)), fileLines = splitLines(diff.newText);
      const out = allOpen(rows, fileLines);
      assert.deepEqual(newSide(out).map(row => row.number), range(1, fileLines.length), `seed ${SEED + i}: new file`);
      assert.deepEqual(oldSide(out).map(oldNumber), range(1, splitLines(diff.oldText).length), `seed ${SEED + i}: old file`);
      const { at } = splitRows(out);
      assert.ok(out.every((_, k) => at[k] !== undefined), `seed ${SEED + i}: one cell per row`);
      assert.equal(new Set(numbered(out).map(mark)).size, numbered(out).length, `seed ${SEED + i}: marks unique`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  t.diagnostic(`${cases} git diffs held`);
});

const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

test("a reload that edits the file keeps the lines you were reading at the top", async (t) => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  const row = rowPitch(host.state.settings.font_size);
  let landed = 0, ambiguous = 0;
  holds(t, CASES / 4, (r) => ({ ...diffSource(r, 80), top: r.int(150), height: r.between(4, 30) * row + r.int(row), split: r.chance(0.3) }), (source) => {
    const [before, after] = reload(source);
    if (!before.hunks.length || !after.hunks.length) return;
    Object.assign(panel, { split: source.split, newFile: false, openGaps: someOpen(drawn(before), splitLines(before.newText), source.open) });
    panel.setLines(before.lines.map(capLine), null, splitLines(before.newText));
    const scroll = panel.diffScroll, maxTop = () => Math.max(0, panel.listCount() * row - source.height);
    Object.assign(scroll, { viewport: source.height, y: Math.min(source.top * row, Math.floor(maxTop() / row) * row), scrolledTo: [] });
    const anchor = panel.topLine();
    if (!anchor || panel.rows[anchor.index].kind === "+") return;
    const anchored = panel.rows[anchor.index], aside = anchor.at - Math.floor(scroll.y / row);
    panel.setLines(after.lines.map(capLine), null, splitLines(after.newText));
    // The same line, known by its old number: the old file doesn't change between the reloads.
    const same = panel.rows.findIndex(r => r.kind === anchored.kind && oldNumber(r) === oldNumber(anchored));
    if (same < 0) return;
    const listOf = (i) => panel.split ? panel.cellAt[i] : i;
    if ((listOf(same) - aside) * row > maxTop() || listOf(same) < aside) return;
    // keepTopLine finds the lines by their text, nearest their old place. With the same run of
    // text elsewhere it may pick that one, as main.js says; only a run found once has one answer.
    const key = (r) => r.kind === "@" ? "@" : r.kind + r.text;
    const runAt = (i) => anchor.run.every((k, n) => panel.rows[i + n] && key(panel.rows[i + n]) === k);
    if (!runAt(same)) return;
    if (panel.rows.some((_, i) => i !== same && runAt(i))) { ambiguous++; return; }
    panel.keepTopLine(anchor);
    // scroll_to_item brings a row to the nearer edge, as main.js says.
    let y = scroll.y;
    for (const item of scroll.scrolledTo) {
      if (item * row < y) y = item * row;
      else if ((item + 1) * row > y + source.height) y = (item + 1) * row - source.height;
    }
    y = Math.max(0, Math.min(y, maxTop()));
    // Bottom-edge alignment can't land on every offset when the view isn't a whole number of
    // rows tall, so the line may sit up to half a row from where it was, and no further.
    const drift = listOf(same) * row - y - aside * row;
    assert.ok(Math.abs(drift) <= row / 2, `"${anchored.kind}${anchored.text}" moved ${drift}px from where it was read`);
    landed++;
  });
  t.diagnostic(`${landed} reloads put the same lines back at the top; ${ambiguous} had the same text elsewhere too and weren't judged`);
});

test("an untracked file's line count matches the lines it draws, whatever its line endings", async (t) => {
  let content = "";
  host.reset({ props: { bare: true }, readTextFile: async () => content });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const cases = CASES / 10;
  for (let i = 0; i < cases; i++) {
    const r = random(SEED + i);
    content = Array.from({ length: r.int(6) }, () => r.pick(["a", "", "\r", "b\r", "行", "x\u0000"])).join(r.pick(["\n", "\r\n"])) + r.pick(["", "\n", "\r\n"]);
    const panel = new Panel();
    panel.init({ bare: true }, cx);
    Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "notes.md", context: { key: panel.key() } });
    panel.files = [{ path: "notes.md", status: "A", add: 0, del: 0, fresh: true }];
    await panel.load("notes.md", panel.context);
    if (content.includes("\0")) { assert.equal(panel.rows[0].text, "Binary file, no text to show"); continue; }
    const added = panel.rows.filter(row => row.kind === "+");
    assert.equal(panel.files[0].add, added.length, `seed ${SEED + i}: ${JSON.stringify(content)}`);
    assert.deepEqual(added.map(row => row.number), range(1, added.length));
  }
  t.diagnostic(`${cases} random files held`);
});
