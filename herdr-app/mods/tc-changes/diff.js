// The Changes panel's pure diff logic: no Herdr imports, so Node can test it (diff.test.mjs).

import { count, thousands } from "./shared/format.js";

export const LIMITS = {
  // A diff with more changed lines than this starts hidden behind "Show diff".
  autoLines: 4000,
  // The most diff lines a shown file draws.
  maxRows: 20000,
  // The most changed files listed.
  maxFiles: 5000,
  // Longer lines are drawn plain: thousands of colored pieces per row would cost every frame.
  tokenChars: 500,
};

const wideGlyph =
  /[\p{Ideographic}\p{Emoji_Presentation}\p{Extended_Pictographic}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6]/gu;

// Every wide glyph is outside ASCII, and this check costs a fraction of wideGlyph's inside Herdr.
const ascii = /^[\x00-\x7f]*$/;

// Keep room for spacing marks and give wide glyphs at least two columns.
export function displayColumns(text) {
  if (ascii.test(text)) return text.length;
  let columns = text.length;
  for (const glyph of text.match(wideGlyph) ?? []) {
    if (glyph.length === 1) columns++;
  }
  return columns;
}

// Text draws a tab as nothing: pad each to the next 4-column stop, counting wide glyphs as the
// panel measures them. Most lines have no tab, and the pattern rescans the rest of a tabless
// line from every position, so those return first. Each piece ends on a stop, so it counts alone.
export const untab = (text) =>
  !text.includes("\t")
    ? text
    : text.replace(/[^\t]*\t/g, (s) => {
        const head = s.slice(0, -1);
        return head + " ".repeat(4 - (displayColumns(head) % 4));
      });

// Numbers each diff line once and pairs changed lines for their word marks,
// so a frame only draws the rows on screen. A numbered row's `text` is what it draws, its tabs
// padded and an empty line a space; `raw` is the file's own text, which copy, quotes and find use.
export function diffRows(lines) {
  let old = 0,
    next = 0;
  const rows = lines.map((line) => {
    const match = line.startsWith("@@") ? /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line) : null;
    if (match) {
      old = +match[1];
      next = +match[2];
      return { kind: "@", text: line };
    }
    // With diff.suppressBlankEmpty, git prints an empty context line as nothing at all.
    const kind = line === "" ? " " : line[0];
    const raw = line.slice(1);
    if (kind === "-") return { kind, number: old++, text: untab(raw) || " ", raw };
    if (kind === "+") return { kind, number: next++, text: untab(raw) || " ", raw };
    if (kind === " ") return { kind, number: next++, old: old++, text: untab(raw) || " ", raw };
    return { kind: "", text: line };
  });
  pairChangedLines(rows);
  return rows;
}

// The lines a hunk header covers on each side, as { first, last }. A side with a
// count of 0 covers nothing, and git gives the line before it as its start.
export function hunkRange(header) {
  const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header);
  if (!match) return null;
  const side = (start, count = "1") => {
    const first = +count === 0 ? +start + 1 : +start;
    return { first, last: first + +count - 1 };
  };
  return { old: side(match[1], match[2]), new: side(match[3], match[4]) };
}

// A file's text by line, without the last line's newline or any line's \r. A plain split:
// a pattern split takes over 30 times as long on a megabyte file inside Herdr.
export function splitLines(text) {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (text.includes("\r")) {
    for (let i = 0; i < lines.length; i++) if (lines[i].endsWith("\r")) lines[i] = lines[i].slice(0, -1);
  }
  return lines;
}

// Longer diff lines are cut: a megabyte-long line would draw a row millions of pixels wide.
export const LINE_CHARS = 4000;
export function capLine(line) {
  if (line.length <= LINE_CHARS) return line;
  // Never cut between the halves of an emoji or other astral character.
  const end = /[\ud800-\udbff]/.test(line[LINE_CHARS - 1]) ? LINE_CHARS - 1 : LINE_CHARS;
  return line.slice(0, end) + "… (line truncated)";
}

// The diff rows with the unchanged lines git left out between hunks. Each hunk header
// gets `gap` ({ key, count, open, first, old }) for the lines between it and the hunk above, and
// a row after the last hunk does the same for the file's end. An open gap's lines follow
// the row that opened it, so that row stays where it was clicked. `fileLines` is the
// new side's text by line, the side context lines are read from; null means no gaps.
// `open` names the gaps that show their lines, one of two ways:
// - { old: [[first, last], ...] }: old-side line ranges. A gap shows when its own old lines
//   (`gap.old`) overlap one. An edit to the working tree never moves the old side, so these name
//   the same lines across any reload whose diff starts from the same old file.
// - A Set of keys, for a reload whose old file changed. A gap's key is its hunk's heading and the
//   context lines before its first change, plus a count that tells exact repeats apart.
export function withGaps(rows, fileLines, open = new Set()) {
  if (!fileLines || !rows.some((row) => row.kind === "@")) return rows;
  const out = [],
    seen = new Map();
  let lastOld = 0,
    lastNew = 0;
  const reveal = (key, firstNew, lastShown) => {
    const count = Math.max(0, lastShown - firstNew + 1);
    const firstOld = lastOld + 1,
      old = [firstOld, firstOld + count - 1];
    const shows = open.old ? open.old.some(([first, last]) => first <= old[1] && old[0] <= last) : open.has(key);
    const gap = count ? { key, count, open: shows, first: firstNew, old } : undefined;
    // Cut as a diff line is, prefix counted, so a long line reads the same opened from a gap.
    return {
      gap,
      shown: gap?.open
        ? fileLines.slice(firstNew - 1, lastShown).map((line, k) => {
            const raw = capLine(` ${line}`).slice(1);
            return { kind: " ", number: firstNew + k, old: firstOld + k, text: untab(raw) || " ", raw, shown: true };
          })
        : [],
    };
  };
  rows.forEach((row, i) => {
    const range = row.kind === "@" ? hunkRange(row.text) : null;
    if (!range) {
      out.push(row);
      return;
    }
    const lead = [];
    for (let k = i + 1; k < rows.length && rows[k].kind === " " && lead.length < 3; k++) lead.push(rows[k].text);
    // The first removed line pins the hunk further; an added one is still being rewritten.
    const change = rows[i + lead.length + 1];
    const start = [row.text.replace(/^@@[^@]*@@/, ""), ...lead, change?.kind === "-" ? change.text : ""].join("\n");
    const nth = seen.get(start) ?? 0;
    seen.set(start, nth + 1);
    // A file that changed since the diff ran can be shorter than the hunk says: no gap then.
    const fits = range.new.first - 1 <= fileLines.length;
    const { gap, shown } = fits ? reveal(`${nth}:${start}`, lastNew + 1, range.new.first - 1) : { shown: [] };
    out.push({ ...row, gap });
    // One at a time: a big gap holds more lines than one call takes arguments.
    for (const line of shown) out.push(line);
    lastOld = range.old.last;
    lastNew = range.new.last;
  });
  const { gap, shown } = reveal("end", lastNew + 1, fileLines.length);
  if (gap) out.push({ kind: "@", text: "", end: true, gap });
  for (const line of shown) out.push(line);
  return out;
}

// What a hunk header row says in place of git's "@@ -12,7 +12,9 @@ name": the button for the
// lines hidden above it (or, on the row after the last hunk, below it) and the enclosing
// function git names. A header with neither, like a new file's, says which lines it covers.
export function hunkLabel(row) {
  const { gap } = row;
  const action = !gap
    ? null
    : gap.open
      ? `Hide ${count(gap.count, "line")}`
      : `Show ${row.end ? count(gap.count, "more line") : count(gap.count, "line")}`;
  const context = row.end ? "" : row.text.replace(/^@@[^@]*@@/, "").trim();
  if (action || context) return { action, context, open: Boolean(gap?.open) };
  const range = hunkRange(row.text);
  const side = range && (range.new.last >= range.new.first ? range.new : range.old);
  const where =
    !side || side.last < side.first
      ? ""
      : side.first === side.last
        ? `Line ${thousands(side.first)}`
        : `Lines ${thousands(side.first)}–${thousands(side.last)}`;
  return { action: null, context: where, open: false };
}

// Old-side ranges left open once a gap covering `[first, last]` closes. Only its own lines go, so
// closing one half of a gap that an edit split in two leaves the other half open.
export function closeRange(ranges, [first, last]) {
  return ranges.flatMap(([a, b]) =>
    b < first || a > last ? [[a, b]] : [...(a < first ? [[a, first - 1]] : []), ...(b > last ? [[last + 1, b]] : [])],
  );
}

// A row's place in one diff: a removed line has its old number, others their new one. An edit
// above it moves the place; followMarks moves a comment's marks along with the lines.
export const mark = (row) => `${row.kind}${row.number}`;

// Every line of one file's diff by its number on either side: the diff's own rows, and between
// hunks the working tree's lines (`fileLines`, null when the panel didn't read them). A line is
// { kind, number, old, mark, text }: `old` its old-side number (none for an added line), `text`
// the file's own text, cut as a diff line is, or undefined between hunks with no fileLines.
// `length` is the new side's line count when fileLines says it.
export function lineView(rows, fileLines) {
  const hunks = [];
  for (const row of rows) {
    if (row.kind === "@") {
      const range = hunkRange(row.text);
      if (range) hunks.push({ ...range, byNew: new Map(), byOld: new Map() });
    } else if (row.number !== undefined && hunks.length) {
      const hunk = hunks[hunks.length - 1];
      if (row.kind !== "-") hunk.byNew.set(row.number, row);
      if (row.kind !== "+") hunk.byOld.set(oldNumber(row), row);
    }
  }
  const length = fileLines?.length,
    lastHunk = hunks[hunks.length - 1];
  // Below a hunk an old line sits this far from its new number; above the first, none.
  const shift = (hunk) => (hunk ? hunk.old.last - hunk.new.last : 0);
  const lastNew = Math.max(length ?? 0, lastHunk?.new.last ?? 0);
  const lastOld = Math.max(length === undefined ? 0 : length + shift(lastHunk), lastHunk?.old.last ?? 0);
  // The last hunk starting at or before line n on a side: n is inside it or in the gap below it.
  const hunkBefore = (side, n) => {
    let lo = 0,
      hi = hunks.length - 1,
      found = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (hunks[mid][side].first <= n) {
        found = hunks[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found;
  };
  const fromRow = (row) => ({
    kind: row.kind,
    number: row.number,
    old: row.kind === "+" ? undefined : oldNumber(row),
    mark: mark(row),
    text: row.raw ?? row.text,
  });
  const between = (number, old) => {
    const line = fileLines?.[number - 1];
    return {
      kind: " ",
      number,
      old,
      mark: ` ${number}`,
      text: line === undefined ? undefined : capLine(` ${line}`).slice(1),
    };
  };
  const atNew = (n) => {
    if (!(n >= 1 && n <= lastNew)) return null;
    const hunk = hunkBefore("new", n);
    if (hunk && n <= hunk.new.last) {
      const row = hunk.byNew.get(n);
      return row ? fromRow(row) : null;
    }
    return between(n, n + shift(hunk));
  };
  const atOld = (o) => {
    if (!(o >= 1 && o <= lastOld)) return null;
    const hunk = hunkBefore("old", o);
    if (hunk && o <= hunk.old.last) {
      const row = hunk.byOld.get(o);
      return row ? fromRow(row) : null;
    }
    return between(o - shift(hunk), o);
  };
  const at = (m) => (m[0] === "-" ? atOld(Number(m.slice(1))) : atNew(Number(m.slice(1))));
  // Each side's lines by drawn text, built the first time a lost line needs one: one pass over
  // the file per reload, however many comments look.
  const byText = {};
  const index = (side) =>
    (byText[side] ??= (() => {
      const lines = new Map(),
        last = side === "old" ? lastOld : lastNew,
        lineAt = side === "old" ? atOld : atNew;
      for (let n = 1; n <= last; n++) {
        const line = lineAt(n);
        if (line?.text === undefined) continue;
        const key = drawnText(line.text);
        lines.set(key, lines.has(key) ? null : line);
      }
      return lines;
    })());
  // The one line on a side with this text, or null when none or several have it.
  const onlyText = (side, text) => (text === undefined ? null : (index(side).get(drawnText(text)) ?? null));
  const onlyReading = (side, quoted) => (quoted === undefined ? null : onlyText(side, quoted.slice(2)));
  return { atNew, atOld, at, onlyText, onlyReading, length, lastNew, lastOld };
}

const drawnText = (text) => untab(text) || " ";

// Whether a line's own text reads as one of a comment's quoted lines ("+ text", as quoteRows
// writes them). Both are compared as drawn, so a quote saved from the drawn row still matches.
export const readsAs = (text, quoted) =>
  text !== undefined && quoted !== undefined && drawnText(text) === drawnText(quoted.slice(2));

// The new-side lines two views of one file share at the start and the end, when both know the
// file's length: an added line inside either run is the same line in both.
function commonEnds(before, after) {
  if (before.length === undefined || after.length === undefined) return null;
  const same = (a, b) => a?.text !== undefined && a.text === b?.text;
  const most = Math.min(before.length, after.length);
  let prefix = 0,
    suffix = 0;
  while (prefix < most && same(before.atNew(prefix + 1), after.atNew(prefix + 1))) prefix++;
  while (suffix < most - prefix && same(before.atNew(before.length - suffix), after.atNew(after.length - suffix)))
    suffix++;
  return { prefix, suffix };
}

// The line on one side nearest `center`, from `lo` to `hi`, that reads as `quoted` and
// passes `accept`, or null.
function nearestReading(view, side, center, quoted, { lo = 1, hi = Infinity, accept = () => true } = {}) {
  const lineAt = side === "old" ? view.atOld : view.atNew;
  lo = Math.max(lo, 1);
  hi = Math.min(hi, side === "old" ? view.lastOld : view.lastNew);
  const reach = Math.max(center - lo, hi - center);
  for (let d = 0; d <= reach; d++) {
    for (const n of d ? [center - d, center + d] : [center]) {
      if (n < lo || n > hi) continue;
      const line = lineAt(n);
      if (line && accept(line) && readsAs(line.text, quoted)) return line;
    }
  }
  return null;
}

// How far from its old place a line found only by its text may be, when nothing says where
// it went: a far line that reads the same, like another "}", is more likely another line.
const NEAR_LINES = 10;
// How far from a commented added line to look for a line to place it by.
const ANCHOR_LINES = 500;

// A pending comment's marks moved onto the same lines in a reloaded diff. `quote` is the
// comment's quoted lines, `after` the reloaded diff's lineView, and `before` the view the marks
// were last placed in, null when there is none (a file opened after it changed, or marks another
// panel already moved). `sameBase` says both diffs start from the same old file, so old-side
// numbers name the same lines in both. Returns { marks, lines, found }: `lines` the line each
// mark found (null for one it lost), and `found` whether every line was found, in order.
// - A mark that reads as its quote in `before` follows its line. A removed or unchanged line has
//   an old number, which an edit to the working tree never moves: it lands on that old line,
//   removed or not. An added line is the same line where the file's start and end didn't change;
//   otherwise it's found by its text between the unchanged lines around it, nearest where it was.
// - Any other mark stays if its line still reads the same, or goes to a line on its side that
//   reads the same within NEAR_LINES.
// Past those, only a line whose text no other line has is taken, and for a followed added line,
// only another added line. A line found nowhere keeps its place: an added one at the line now
// where it was, if any.
export function followMarks(marks, quote, after, before = null, sameBase = false) {
  let ends;
  // A line between hunks whose text the panel didn't read may not be the line any more.
  const found = (line) => ({ line, found: line?.text !== undefined });
  // The line nearest line n of `before`, going by `step`, that is the same line in `after`, as
  // { k, now }: its number in `before` and its line in `after`. That's an unchanged line, by its
  // old number, or a line whose text no other line has in either view, which a new file, with
  // no unchanged lines, has to go by. `byText` false skips the second kind.
  const anchor = (n, step, byText) => {
    for (let k = n + step, steps = 0; k >= 1 && k <= before.lastNew && steps < ANCHOR_LINES; k += step, steps++) {
      const line = before.atNew(k);
      const unique = byText && line?.old === undefined && before.onlyText("new", line?.text)?.number === k;
      const now = line?.old !== undefined ? after.atOld(line.old) : unique ? after.onlyText("new", line.text) : null;
      if (now && now.kind !== "-") return { k, now, byText: unique };
    }
    return null;
  };
  // Where a followed added line is, between the lines around it: found by its text, or null.
  // `sure` is false when nothing placed it, so a line found is only a guess.
  const within = (n, quoted, above, below) => {
    // On a side with none, as in a new file, within NEAR_LINES of where it would be.
    const expected = above ? above.now.number + n - above.k : n;
    const lo = above ? above.now.number + 1 : expected - NEAR_LINES;
    const hi = below ? below.now.number - 1 : expected + NEAR_LINES;
    const near =
      nearestReading(after, "new", expected, quoted, { lo, hi, accept: (line) => line.kind === "+" }) ??
      nearestReading(after, "new", expected, quoted, { lo, hi });
    return { near, above, below, expected, lo, hi, sure: Boolean(above || below) };
  };
  // Elsewhere, an added line that no other line reads like: the agent moved it. A line the old
  // file has was there before, so it's another line.
  const movedAdded = (line) => (line?.kind === "+" ? line : null);
  const placed = marks.map((m, i) => {
    const quoted = quote[i];
    const was = before && sameBase ? before.at(m) : null;
    if (was && was.mark === m && readsAs(was.text, quoted)) {
      if (was.old !== undefined) return found(after.atOld(was.old));
      const n = was.number;
      // It sat between the lines around it, wherever they are now. Lines placed by their text
      // may be ones the agent moved, so they count only as a pair, still in order, with exactly
      // one line between them that reads the same; otherwise it goes by unchanged lines only.
      const textAbove = anchor(n, -1, true),
        textBelow = anchor(n, 1, true);
      const onlyOneBetween = (lo, hi) => {
        let count = 0;
        for (let k = lo + 1; k < hi && count < 2; k++) if (readsAs(after.atNew(k)?.text, quoted)) count++;
        return count === 1;
      };
      const pairHolds =
        textAbove &&
        textBelow &&
        (textAbove.byText || textBelow.byText) &&
        textAbove.now.number < textBelow.now.number &&
        onlyOneBetween(textAbove.now.number, textBelow.now.number);
      let place = pairHolds ? within(n, quoted, textAbove, textBelow) : null;
      if (!place?.near) place = within(n, quoted, anchor(n, -1, false), anchor(n, 1, false));
      const { above, below, expected, lo, hi } = place;
      const between = (line) =>
        line && line.number > (above?.now.number ?? 0) && line.number < (below?.now.number ?? Infinity);
      // The file's unchanged start and end hold it, unless a repeated line misled that text match.
      ends ??= commonEnds(before, after) ?? { prefix: 0, suffix: 0 };
      const kept =
        n <= ends.prefix
          ? after.atNew(n)
          : n > before.length - ends.suffix
            ? after.atNew(n + after.length - before.length)
            : null;
      if (between(kept)) return found(kept);
      // With nothing to place it by, a line nearby that reads the same is only a guess.
      if (place.near && place.sure) return found(place.near);
      const near = movedAdded(after.onlyReading("new", quoted));
      if (near) return found(near);
      const first = Math.max(lo, 1),
        last = Math.min(hi, after.lastNew);
      const at =
        first <= last ? Math.min(Math.max(expected, first), last) : Math.min(Math.max(expected, 1), after.lastNew);
      return { line: after.atNew(at), found: false };
    }
    const side = m[0] === "-" ? "old" : "new",
      n = Number(m.slice(1));
    const here = side === "old" ? after.atOld(n) : after.atNew(n);
    if (here && readsAs(here.text, quoted)) return found(here);
    const only = after.onlyReading(side, quoted);
    // A line on the new side found far off was the old file's own line unless it's added: one
    // the agent moved.
    const near =
      nearestReading(after, side, n, quoted, { lo: n - NEAR_LINES, hi: n + NEAR_LINES }) ??
      (side === "new" ? movedAdded(only) : only);
    return near ? found(near) : { line: null, found: false };
  });
  // Lines found out of order, each by its own text, aren't the comment's run any more.
  const inOrder = (key) => {
    const numbers = placed.map((p) => p.line && key(p.line)).filter((n) => n !== undefined && n !== null);
    return numbers.every((n, k) => k === 0 || numbers[k - 1] < n);
  };
  return {
    marks: placed.map((p, i) => p.line?.mark ?? marks[i]),
    lines: placed.map((p) => (p.found ? p.line : null)),
    found:
      placed.every((p) => p.found) &&
      inOrder((line) => (line.kind === "-" ? undefined : line.number)) &&
      inOrder((line) => line.old),
  };
}

// The part of each line that differs from its partner, as [start, end) in its text.
// A run of removed lines followed by added lines pairs them in order; a pair that
// shares too little is a rewrite, and marking nearly the whole line says nothing.
export function changedRange(before, after) {
  if (before === after) return null;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  // Two astral characters can share a half: never mark from the middle of one.
  if (/[\ud800-\udbff]/.test(before[start - 1] ?? "")) start--;
  if (/[\udc00-\udfff]/.test(before[before.length - end] ?? "")) end--;
  // Widen to whole words so a mark never splits an identifier on either line. The characters
  // just inside the shared start and end are the same on both lines; the ones next to them differ.
  const word = (ch) => ch !== undefined && /[\w$]/.test(ch);
  while (start > 0 && word(before[start - 1]) && (word(before[start]) || word(after[start]))) start--;
  while (
    end > 0 &&
    word(before[before.length - end]) &&
    (word(before[before.length - end - 1]) || word(after[after.length - end - 1]))
  )
    end--;
  const shared = start + end;
  if (shared < Math.min(before.length, after.length) * 0.3) return null;
  return { before: [start, before.length - end], after: [start, after.length - end] };
}

// git's "\ No newline at end of file", which follows the line it's about.
const noNewline = (row) => row?.kind === "" && row.text.startsWith("\\");

function pairChangedLines(rows) {
  let i = 0;
  while (i < rows.length) {
    if (rows[i].kind !== "-") {
      i++;
      continue;
    }
    let removedEnd = i;
    while (removedEnd < rows.length && rows[removedEnd].kind === "-") removedEnd++;
    // A changed last line's note sits between the removed line and the one replacing it.
    const addedStart = noNewline(rows[removedEnd]) ? removedEnd + 1 : removedEnd;
    let addedEnd = addedStart;
    while (addedEnd < rows.length && rows[addedEnd].kind === "+") addedEnd++;
    const pairs = Math.min(removedEnd - i, addedEnd - addedStart);
    for (let k = 0; k < pairs; k++) {
      const removed = rows[i + k],
        added = rows[addedStart + k];
      removed.partner = added;
      added.partner = removed;
    }
    i = addedEnd;
  }
}

// A paired line's changed words, as [start, end) in its text, or undefined. Worked out when
// either line is first drawn and kept on both: marking every pair up front took two thirds
// of a 12,000-line diff's load inside Herdr.
export function changeOf(row) {
  if (row.change === undefined && row.partner) {
    const removed = row.kind === "-" ? row : row.partner,
      added = removed.partner;
    const range = changedRange(removed.text, added.text);
    removed.change = range ? range.before : null;
    added.change = range ? range.after : null;
  }
  return row.change ?? undefined;
}

// Which syntax a file gets, by extension; null means drawn plain.
const FAMILY = {
  slash: [
    "js",
    "jsx",
    "mjs",
    "cjs",
    "ts",
    "tsx",
    "mts",
    "cts",
    "java",
    "kt",
    "kts",
    "swift",
    "dart",
    "go",
    "rs",
    "c",
    "h",
    "cc",
    "cpp",
    "hpp",
    "cs",
    "scala",
    "php",
    "zig",
    "css",
    "scss",
    "less",
  ],
  hash: [
    "py",
    "rb",
    "sh",
    "bash",
    "zsh",
    "fish",
    "ps1",
    "yaml",
    "yml",
    "toml",
    "r",
    "pl",
    "nix",
    "tf",
    "dockerfile",
    "mk",
    "makefile",
    "ex",
    "exs",
  ],
  json: ["json", "jsonc", "json5"],
};
export function syntaxFor(path) {
  const base = path.split("/").pop().toLowerCase();
  const ext = base.includes(".") ? base.split(".").pop() : base;
  for (const [family, exts] of Object.entries(FAMILY)) if (exts.includes(ext)) return family;
  return null;
}

const KEYWORDS = new Set(
  (
    "abstract as async await break case catch class const continue default defer delete do else enum export extends " +
    "final finally fn for from func function get go if impl implements import in instanceof interface is let loop match mod module move mut " +
    "new override package private protected pub public readonly return set static struct super switch this throw throws trait try type " +
    "typeof unsafe use var void where while with yield def elif except lambda pass raise not and or del global nonlocal assert then fi " +
    "done esac echo local begin end unless until module require self"
  ).split(" "),
);
const CONSTANTS = new Set("true false null nil none undefined True False None NaN Infinity".split(" "));

// One pattern finds each piece where the last one ended, since cutting off the rest of the line for every word took
// longer the longer the line was. Its groups: a comment that ends, one that goes on, a string, a number, a word, and
// what makes the word a call.
const pieces = (comment, open, quotes, rest) => {
  const strings = [...quotes].map((q) => `${q}(?:[^${q}\\\\]|\\\\[^]?)*${q}?`).join("|");
  const number = "0x[0-9a-fA-F_]+|\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?",
    word = "([A-Za-z_$][\\w$]*)(?=(\\s*\\()?)";
  return new RegExp(`(${comment})|(${open})|(${strings})|(${number})|${word}|[^${rest}${quotes}\\w$]+|[^]`, "y");
};
const NEVER = "$^";
const PIECES = {
  slash: pieces("//[^]*|/\\*[^]*?\\*/", "/\\*[^]*", "\"'`", "/"),
  hash: pieces("#[^]*", NEVER, "\"'", "#"),
  json: pieces(NEVER, NEVER, "\"'", ""),
};

// One line's tokens, carrying "inside a block comment" from the line before.
// Returns { tokens: [{ text, kind }], inBlock } with kind one of plain, keyword,
// string, comment, number, type, function, constant.
export function tokenize(text, family, inBlock = false) {
  if (!family || text.length > LIMITS.tokenChars) return { tokens: [{ text, kind: "plain" }], inBlock: false };
  const tokens = [],
    pattern = PIECES[family];
  let last = null,
    at = 0;
  if (inBlock) {
    const close = text.indexOf("*/");
    if (close < 0) return { tokens: [{ text, kind: "comment" }], inBlock: true };
    at = close + 2;
    tokens.push((last = { text: text.slice(0, at), kind: "comment" }));
  }
  while (at < text.length) {
    pattern.lastIndex = at;
    const [part, comment, open, string, number, word, call] = pattern.exec(text);
    const kind =
      comment || open
        ? "comment"
        : string
          ? "string"
          : number
            ? "number"
            : word
              ? wordKind(word, call, family)
              : "plain";
    if (last?.kind === kind) last.text += part;
    else tokens.push((last = { text: part, kind }));
    if (open) return { tokens, inBlock: true };
    at += part.length;
  }
  return { tokens, inBlock: false };
}
function wordKind(word, call, family) {
  if (CONSTANTS.has(word)) return "constant";
  if (family === "json") return "plain";
  if (KEYWORDS.has(word)) return "keyword";
  if (call) return "function";
  return /^[A-Z][a-z0-9]/.test(word) ? "type" : "plain";
}

// Gets `rows` ready to be colored one at a time, as each is first drawn (tokensOf). All a line needs from those before
// it is whether it starts inside a block comment, so only the lines where one opens or goes on are read here.
export function colorRows(rows, family) {
  let inBlock = false;
  for (const row of rows) {
    if (row.number === undefined) {
      inBlock = false;
      continue;
    }
    row.tokens = undefined;
    row.colors = { family, inBlock };
    if (!inBlock && !(family === "slash" && row.text.includes("/*"))) continue;
    const read = tokenize(row.text, family, inBlock);
    row.tokens = read.tokens;
    inBlock = read.inBlock;
  }
}
export function tokensOf(row) {
  const { family, inBlock } = row.colors ?? {};
  return (row.tokens ??= tokenize(row.text, family, inBlock).tokens);
}

// What a row draws: its tokens cut wherever the changed-word range or a find
// match starts or ends. `marks` are find matches in the row's text as
// { from, to, current }; a piece inside one gets match "match" or "current".
export function segments(tokens, change, marks = []) {
  const cuts = new Set(marks.flatMap((m) => [m.from, m.to]));
  if (change) {
    cuts.add(change[0]);
    cuts.add(change[1]);
  }
  const out = [];
  let at = 0;
  for (const t of tokens) {
    const start = at,
      end = at + t.text.length;
    at = end;
    const points = [start, ...[...cuts].filter((c) => c > start && c < end).sort((a, b) => a - b), end];
    for (let k = 0; k + 1 < points.length; k++) {
      const from = points[k],
        to = points[k + 1];
      if (to <= from) continue;
      const hit = marks.find((m) => from >= m.from && to <= m.to);
      out.push({
        text: t.text.slice(from - start, to - start),
        kind: t.kind,
        changed: Boolean(change) && from >= change[0] && to <= change[1],
        match: hit ? (hit.current ? "current" : "match") : null,
      });
    }
  }
  return out;
}

// Every occurrence of `query` in the numbered rows' own text, case ignored, as
// { row, from, to } in reading order, stopping at `limit`. The offsets are in that text, so a
// tab is one character; drawnOffset says where one falls in the row as drawn. A case-insensitive
// pattern keeps offsets in the original text, where lowercasing would not
// ("İ" lowercases to two characters).
export function findMatches(rows, query, limit = 10000) {
  const matches = [];
  if (!query) return matches;
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  for (let row = 0; row < rows.length && matches.length < limit; row++) {
    if (rows[row].number === undefined) continue;
    for (const hit of (rows[row].raw ?? rows[row].text).matchAll(pattern)) {
      matches.push({ row, from: hit.index, to: hit.index + hit[0].length });
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

// Where offset `at` of a row's own text falls in its drawn text: past each tab's padding.
export function drawnOffset(row, at) {
  const raw = row.raw ?? row.text;
  return raw === row.text ? at : untab(raw.slice(0, at)).length;
}

// Files a person almost never reads line by line.
const GENERATED = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  "cargo.lock",
  "gemfile.lock",
  "poetry.lock",
  "uv.lock",
  "composer.lock",
  "go.sum",
  "podfile.lock",
  "pubspec.lock",
  "flake.lock",
  "packages.lock.json",
]);
export function hiddenReason(file) {
  if (file.status === "D" && file.del > 0) return "deleted";
  const base = file.path.split("/").pop().toLowerCase();
  if (GENERATED.has(base)) return "lockfile";
  if (/\.(min\.(js|css)|map|snap)$/.test(base)) return "generated";
  if ((file.add ?? 0) + (file.del ?? 0) > LIMITS.autoLines) return "large";
  return null;
}

// Every space-separated term must appear in the path, or a renamed file's old path, case ignored.
export function filterFiles(files, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return files;
  return files.filter((f) => {
    const path = `${f.oldPath ?? ""}\n${f.path}`.toLowerCase();
    return terms.every((term) => path.includes(term));
  });
}

// The branches a branch diff starts from, best first. One `git for-each-ref --format=
// DEFAULT_BRANCH_FORMAT ...DEFAULT_BRANCH_REFS` lists those that exist; it skips an
// origin/HEAD left naming a branch that a rename and a prune since removed.
export const DEFAULT_BRANCH_REFS = [
  "refs/remotes/origin/HEAD",
  "refs/remotes/origin/main",
  "refs/remotes/origin/master",
  "refs/heads/main",
  "refs/heads/master",
];
export const DEFAULT_BRANCH_FORMAT = "%(objectname) %(objecttype) %(refname) %(symref)";

// The default branch from that listing, as { name, sha }, or null. origin/HEAD goes by the
// branch it names, and counts only when it names one: a plain ref there is a commit that fetch
// never moves. A pattern also matches refs under it, like refs/heads/main/wip, so names must
// match whole.
export function defaultBranch(listing) {
  const found = new Map();
  for (const line of listing.split("\n")) {
    const [sha, type, ref, target] = line.trim().split(" ");
    if (type === "commit" && (target || ref !== "refs/remotes/origin/HEAD")) found.set(ref, { sha, target });
  }
  for (const ref of DEFAULT_BRANCH_REFS) {
    const hit = found.get(ref);
    if (hit) return { name: (hit.target || ref).replace(/^refs\/(remotes|heads)\//, ""), sha: hit.sha };
  }
  return null;
}

// `git diff --name-status -z`: "M\0path\0", and for a rename or copy "R087\0old\0new\0".
export function parseNameStatus(stdout) {
  const parts = stdout.split("\0"),
    entries = [];
  for (let i = 0; i + 1 < parts.length && parts[i];) {
    const letter = parts[i][0];
    if (letter === "R" || letter === "C") {
      entries.push({ letter, oldPath: parts[i + 1], path: parts[i + 2] });
      i += 3;
    } else {
      entries.push({ letter, path: parts[i + 1] });
      i += 2;
    }
  }
  return entries;
}

// What `git diff --raw --numstat -z` prints, apart: the files as --name-status prints them, then their counts. One
// program for both, since each is a walk through the whole checkout.
export function splitRaw(stdout) {
  const parts = stdout.split("\0"),
    names = [];
  let i = 0;
  while (parts[i]?.startsWith(":")) {
    const letter = parts[i].slice(parts[i].lastIndexOf(" ") + 1),
      end = i + (/^[RC]/.test(letter) ? 3 : 2);
    names.push(letter, ...parts.slice(i + 1, end));
    i = end;
  }
  return { names: names.map((part) => `${part}\0`).join(""), counts: parts.slice(i).join("\0") };
}

// The file list: the tracked diff's entries (parseNameStatus) and the untracked files from
// `git status --porcelain=v1 -z --no-renames` (its entries, split on NUL), sorted by path. After
// `git rm --cached`, a file is both a deletion and untracked: it's listed once, as the deletion a
// commit would make, with `onDisk` since the file is still there.
export function changedFiles(tracked, statusEntries) {
  const conflicts = new Set(
    statusEntries
      .filter((entry) => {
        const xy = entry.slice(0, 2);
        return xy.includes("U") || xy === "AA" || xy === "DD";
      })
      .map((entry) => entry.slice(3)),
  );
  const untracked = new Set(statusEntries.filter((entry) => entry.startsWith("??")).map((entry) => entry.slice(3)));
  const files = tracked.map(({ letter, path, oldPath }) => {
    const status = conflicts.has(path) ? "U" : "DARC".includes(letter) ? letter : "M";
    return { path, oldPath, status, fresh: false, ...(status === "D" && untracked.has(path) ? { onDisk: true } : {}) };
  });
  const listed = new Set(files.map((f) => f.path));
  for (const path of untracked) if (!listed.has(path)) files.push({ path, status: "A", fresh: true });
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// `git diff --numstat -z`: "add\tdel\tpath\0", and for a rename "add\tdel\t\0old\0new\0",
// keyed by the new path; "-" counts mean a binary file. Adds into `stats`, so
// the staged and unstaged halves of a repo with no commit yet sum per file.
export function parseNumstat(stdout, stats = {}) {
  const parts = stdout.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const [add, del, ...rest] = parts[i].split("\t");
    if (del === undefined) continue;
    let path = rest.join("\t");
    if (!path) {
      path = parts[i + 2];
      i += 2;
    }
    if (!path) continue;
    const old = stats[path] ?? { add: 0, del: 0 };
    stats[path] = { add: old.add + (Number(add) || 0), del: old.del + (Number(del) || 0), binary: add === "-" };
  }
  return stats;
}

// The row under the pointer. `y` is window px from the list's top edge, which
// is in zoomed px, while the scroll offset and row height are written px.
// Where each diff list row sits once some rows carry inline comments under them. `extras`
// maps a list row to the height drawn under its line, and `lines` maps a row whose text wraps to
// how many lines it draws; every other row's line is `row` tall, and `line(i)` says how tall.
// `at(y)` takes a written-px offset from the list's top and names the row there, with
// `below` set to how far into that row's comment space it is, or null on the line itself.
// Rows past each taller one are found by binary search, since a wrapped minified file can
// make every row a taller one.
export function rowSpans(count, row, extras = new Map(), lines = new Map()) {
  const lineOf = (i) => row * Math.max(1, lines.get(i) ?? 1);
  const keys = [...new Set([...extras.keys(), ...lines.keys()])]
    .filter((i) => i >= 0 && i < count && ((extras.get(i) ?? 0) > 0 || lineOf(i) > row))
    .sort((a, b) => a - b);
  // added[j]: how much taller than plain rows the first j of those rows are, together.
  const added = [0];
  for (const k of keys) added.push(added[added.length - 1] + lineOf(k) - row + (extras.get(k) ?? 0));
  // How many of those rows come before row i.
  const before = (i) => {
    let lo = 0,
      hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[mid] < i) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const top = (i) => i * row + added[before(i)];
  const total = top(count);
  const at = (y) => {
    if (count <= 0) return { index: -1, below: null };
    // The last taller row starting at or above y; any row between it and the next is plain.
    let lo = 0,
      hi = keys.length - 1,
      found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (keys[mid] * row + added[mid] <= y) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (found < 0) return { index: Math.max(0, Math.min(count - 1, Math.floor(y / row))), below: null };
    const k = keys[found],
      lineEnd = k * row + added[found] + lineOf(k),
      extra = extras.get(k) ?? 0;
    if (y < lineEnd) return { index: k, below: null };
    if (y < lineEnd + extra) return { index: k, below: y - lineEnd };
    return { index: Math.min(count - 1, k + 1 + Math.floor((y - lineEnd - extra) / row)), below: null };
  };
  // One number while nothing sits under a line, so a long diff doesn't pass a size per row.
  const sizes = keys.length ? Array.from({ length: count }, (_, i) => lineOf(i) + (extras.get(i) ?? 0)) : row;
  return { top, at, total, sizes, line: lineOf };
}

// The columns a glyph takes when wrapping. A wide glyph drawn from a fallback font is narrower than
// two of the code font's cells (Japanese drew 12.4px a character at 14px on Windows, where two
// cells are about 17px), so it counts 1.6, which still leaves room for a 1em-wide CJK font. Emoji
// and other astral glyphs keep two, since they draw wider than CJK.
const WIDE_WRAP = 1.6;
const pictographic = /\p{Extended_Pictographic}/u;
const glyphWidth = (glyph) => {
  if (glyph.length === 1 && glyph < "\x80") return 1;
  if (glyph.length === 2 || pictographic.test(glyph)) return 2;
  return displayColumns(glyph) === 2 ? WIDE_WRAP : 1;
};
export function wrapWidth(text) {
  let width = 0;
  for (const glyph of text) width += glyphWidth(glyph);
  return width;
}

// Where a line may break: after a space, or after punctuation that ends a part of the code, so
// minified code breaks between statements rather than mid-word.
const BREAK_AFTER = new Set([" ", ",", ";", ")", "]", "}"]);
// The break points that may also hang past the edge.
const HANGS = BREAK_AFTER;

// The indent a wrapped line's later lines keep, as an editor's "same" wrap indent does: the line's
// own leading spaces (its tabs are already spaces), unless they'd take more than half the room. `hang`
// is more on top, for a view with no line numbers to tell a wrapped line from a new one, and `least`
// what they keep either way, for one that cuts that much off the left.
export function wrapIndent(text, columns, hang = 0, least = 0) {
  const indent = /^ */.exec(text)[0].length + hang;
  return indent * 2 <= columns ? indent : least;
}

// Where a line breaks when wrapped to `columns`: the offsets in its drawn text where each line
// after the first starts, empty when it fits. Lines after the first have the indent's columns less
// room. A break goes after the last break point (BREAK_AFTER) that leaves the line at least half
// full, else at the column itself. A space or closing punctuation at the edge hangs past it rather
// than starting a line alone (a space draws nothing, and one glyph fits in WRAP_MARGIN), and a
// surrogate pair never splits.
export function wrapBreaks(text, columns, hang = 0, least = 0) {
  const breaks = [];
  if (!(columns >= 1) || displayColumns(text) <= columns) return breaks;
  const indent = wrapIndent(text, columns, hang, least);
  if (ascii.test(text)) return ended(text, plainBreaks(text, columns, columns - indent), columns - indent);
  let room = columns,
    at = 0,
    start = 0,
    used = 0,
    soft = -1,
    softUsed = 0;
  const breakAt = (cut) => {
    breaks.push(cut);
    start = cut;
    soft = -1;
    room = columns - indent;
  };
  for (const glyph of text) {
    const width = glyphWidth(glyph);
    // Spaces after what hung at the last edge stay up there too, rather than indent the new line.
    if (glyph === " " && at === start && breaks.length) {
      at += 1;
      breaks[breaks.length - 1] = start = at;
      continue;
    }
    // A second pass when what carried past a break point still leaves no room for this glyph.
    while (used + width > room && at > start && !HANGS.has(glyph)) {
      const bySoft = soft > start && softUsed * 2 >= room;
      const cut = bySoft ? soft : at;
      used = bySoft ? used - softUsed : 0;
      breakAt(cut);
    }
    if (HANGS.has(glyph) && used + width > room && at > start) {
      at += 1;
      breakAt(at);
      used = 0;
      continue;
    }
    used += width;
    at += glyph.length;
    if (BREAK_AFTER.has(glyph)) {
      soft = at;
      softUsed = used;
    }
  }
  return ended(text, breaks, columns - indent);
}
function ended(text, breaks, room) {
  // A break at the very end, from a space hung there, leaves nothing to start a line.
  if (breaks[breaks.length - 1] === text.length) breaks.pop();
  if (breaks.length) breaks.push(withWord(text, breaks.pop(), breaks[breaks.length - 1] ?? 0, room));
  return breaks;
}
// The same for a line of plain letters, each one column wide, by jumping to each edge and looking back from it. A long
// diff wraps thousands of lines before it first draws, and going letter by letter took longer than a draw may.
function plainBreaks(text, first, later) {
  const breaks = [];
  let room = first,
    start = 0;
  for (let at = first; at < text.length; at = start + room) {
    let cut = at;
    if (HANGS.has(text[at])) {
      cut = at + 1;
      while (text[cut] === " ") cut++;
    } else {
      while (cut > start && (cut - start) * 2 >= room && !BREAK_AFTER.has(text[cut - 1])) cut--;
      if (cut === start || (cut - start) * 2 < room) cut = at;
    }
    breaks.push(cut);
    room = Math.max(1, later);
    // What was carried past the break is still too long for the next line.
    if (at - cut >= room) breaks.push((cut = at));
    start = cut;
  }
  return breaks;
}

// The last break, moved back when only punctuation would follow it, like a sentence's lone "`.":
// to the nearest break point that takes a word along, else to the last letter or digit. It stays
// where it is when neither fits the last line, no word is left before it, or a space already
// parts the two, as before a lone "=", and only splitting the word would help.
const WORD = /[\p{L}\p{N}]/u;
function withWord(text, cut, start, room) {
  if (WORD.test(text.slice(cut))) return cut;
  let at = cut,
    width = wrapWidth(text.slice(cut)),
    letter = cut;
  for (const glyph of Array.from(text.slice(start, cut)).reverse()) {
    if (letter < cut && BREAK_AFTER.has(glyph)) return at;
    at -= glyph.length;
    width += glyphWidth(glyph);
    if (width > room || at === start) break;
    if (letter === cut && WORD.test(glyph)) letter = at;
  }
  return text[cut - 1] === " " ? cut : letter;
}

// A row's drawn pieces (segments) cut into its wrapped lines at `breaks`, one array per line.
export function breakPieces(pieces, breaks) {
  const lines = [[]];
  let at = 0,
    next = 0;
  for (const piece of pieces) {
    let text = piece.text,
      from = at;
    at += text.length;
    while (next < breaks.length && breaks[next] < at) {
      const cut = breaks[next] - from;
      if (cut > 0) lines[lines.length - 1].push({ ...piece, text: text.slice(0, cut) });
      lines.push([]);
      text = text.slice(cut);
      from = breaks[next];
      next++;
    }
    if (text) lines[lines.length - 1].push({ ...piece, text });
  }
  // A break exactly at a piece's end opens its line before the next piece arrives.
  while (lines.length <= breaks.length) lines.push([]);
  // A line that ends at a break drops its trailing spaces: they draw nothing, and a word mark
  // across them would end the line in a tinted stub.
  for (const line of lines.slice(0, -1)) {
    while (line.length) {
      const last = line[line.length - 1],
        kept = last.text.replace(/ +$/, "");
      if (kept) {
        line[line.length - 1] = { ...last, text: kept };
        break;
      }
      line.pop();
    }
  }
  return lines;
}

// As many of the first letters as `most` holds.
function firstOf(s, most, wide) {
  let used = 0,
    end = 0;
  for (const c of s) {
    if ((used += wide(c)) > most) break;
    end += c.length;
  }
  return s.slice(0, end);
}

// A comment's text in lines at most `width` wide, broken at spaces (a longer word is cut), at
// most `max` lines, the last ending in "…" when more was left out. `wide` says how wide some text
// is, in `width`'s own unit: characters, unless told otherwise.
export function wrapText(text, width, max, wide = (s) => s.length) {
  const room = Math.max(8, width),
    gap = wide(" "),
    lines = [];
  const start = (s, most) => firstOf(s, most, wide);
  for (const paragraph of String(text).split(/\r?\n/)) {
    // A line's own indent, as in a nested list item or a pasted snippet, stays on its first row.
    let line = "",
      used = 0,
      indent = /^[ \t]*/.exec(paragraph)[0].replaceAll("\t", "  ");
    indent = start(indent, room / 2);
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      // A word the indent would push past the edge goes in without it.
      if (wide(indent) + wide(word) > room) indent = "";
      if (wide(word) > room) {
        if (line) {
          lines.push(line);
          line = "";
        }
        // Never measuring what's left of it again, which a long pasted blob would pay for at every line.
        for (let piece = start(word, room); piece.length < word.length; piece = start(word, room)) {
          lines.push(piece);
          word = word.slice(piece.length);
        }
      }
      if (!line) {
        line = indent + word;
        used = wide(line);
        indent = "";
      } else if (used + gap + wide(word) <= room) {
        line += ` ${word}`;
        used += gap + wide(word);
      } else {
        lines.push(line);
        line = word;
        used = wide(word);
      }
    }
    lines.push(line);
  }
  while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
  return cutLines(lines, width, max, wide);
}

// The first `max` of lines already wrapped to `width`, with "…" on the last when more follow.
export function cutLines(lines, width, max, wide = (s) => s.length) {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max),
    last = firstOf(kept[max - 1], Math.max(8, width) - wide("…"), wide);
  kept[max - 1] = `${last.trimEnd()}…`;
  return kept;
}

// "41" or "41-43" on the new side; a selection of only removed lines uses the old side,
// as does one made on the before side of the side-by-side view.
export function lineLabel(rows, side = "after") {
  if (side === "before") {
    const first = oldNumber(rows[0]),
      last = oldNumber(rows[rows.length - 1]);
    return `${first === last ? first : `${first}-${last}`} (old numbering)`;
  }
  const kept = rows.filter((r) => r.kind !== "-");
  const numbered = kept.length ? kept : rows;
  const first = numbered[0].number,
    last = numbered[numbered.length - 1].number;
  const span = first === last ? `${first}` : `${first}-${last}`;
  return kept.length ? span : `${span} (removed lines, old numbering)`;
}

// A row's line number in the old file: a removed row's own, a context row's other one.
export const oldNumber = (row) => (row.kind === " " ? row.old : row.number);

// The side-by-side layout: one cell per screen row, { left, right } as row
// indices (null for the blank side), { hunk } for a hunk header, or { note }
// for a message that spans both sides. A run of removed lines and the added
// lines after it pair in order, like the changed-word marks; "\ No newline"
// lines fold into the cell above. `at[row]` is each row's cell.
export function splitRows(rows) {
  const cells = [],
    at = new Array(rows.length);
  const add = (cell) => cells.push(cell) - 1;
  let i = 0;
  while (i < rows.length) {
    const row = rows[i];
    if (row.kind === "@") {
      at[i] = add({ hunk: i });
      i++;
      continue;
    }
    if (row.kind === " ") {
      at[i] = add({ left: i, right: i });
      i++;
      continue;
    }
    if (row.kind !== "-" && row.kind !== "+") {
      at[i] = noNewline(row) && cells.length ? cells.length - 1 : add({ note: i });
      i++;
      continue;
    }
    const removed = [],
      added = [],
      folded = [];
    for (const [kind, run] of [
      ["-", removed],
      ["+", added],
    ]) {
      while (i < rows.length && (rows[i].kind === kind || (run.length && noNewline(rows[i])))) {
        (rows[i].kind === kind ? run : folded).push(i);
        i++;
      }
    }
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      const left = removed[k] ?? null,
        right = added[k] ?? null,
        cell = add({ left, right });
      if (left !== null) at[left] = cell;
      if (right !== null) at[right] = cell;
    }
    // Each folded line follows the line it's about.
    for (const f of folded) at[f] = at[f - 1];
  }
  return { cells, at };
}

// The rows a side-by-side selection covers: cells a through b on one side,
// skipping blank cells and hunk headers.
export function splitSelection(rows, cells, a, b, side) {
  const key = side === "before" ? "left" : "right",
    picked = [];
  for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
    const index = cells[k]?.[key];
    if (index !== undefined && index !== null && rows[index].number !== undefined) picked.push(rows[index]);
  }
  return picked;
}

// The side of a side-by-side row under the pointer, from its x across the frame.
export const splitSide = (x, width) => (x < width / 2 ? "before" : "after");

// A terminal row's height at a font size and line-height setting. Measured from
// a Herdr screenshot: OpenMono at 14px with terminal_line_height 1 draws a row
// every 18px. Other fonts' metrics differ a little; this keeps the same density.
export const TERMINAL_PITCH = 18 / 14;
export const rowPitch = (size, lineHeight = 1) => Math.round(size * TERMINAL_PITCH * lineHeight);

// A digit of the terminal font is about 0.64em wide.
export const charWidth = (size) => size * 0.64;
// The digits of the diff's largest line number, old or new, so the number column fits
// this file rather than a fixed four digits.
export function lineNumberDigits(rows) {
  let largest = 1;
  for (const row of rows) largest = Math.max(largest, row.number ?? 0, row.old ?? 0);
  return String(largest).length;
}
// The number columns one column of diff draws: a new file has no old numbers and a deleted
// one no new numbers, so an empty column doesn't push the code right. An empty untracked
// file has no lines at all, so the "-0,0" of the header the panel writes for it says it's
// new. Anything else with no numbers, like "Binary file changed", keeps both.
export function numberColumns(rows) {
  const old = rows.some((row) => row.kind === "-" || row.kind === " ");
  const next = rows.some((row) => row.kind === "+" || row.kind === " ");
  if (!old && !next) {
    const hunk = rows.find((row) => row.kind === "@")?.text ?? "";
    return /^@@ -0,0 /.test(hunk) ? ["new"] : ["old", "new"];
  }
  return [...(old ? ["old"] : []), ...(next ? ["new"] : [])];
}
// The number column's width, with 2px so the last digit never touches the clip.
export const gutterWidth = (digits, size) => Math.ceil(digits * charWidth(size)) + 2;

// The selected rows as diff text, for the clipboard and for a comment's quote.
export const quoteRows = (rows) => rows.map((r) => `${r.kind === " " ? " " : r.kind} ${r.raw ?? r.text}`);

// The view options: what the diff compares against, whether whitespace-only
// changes are hidden, and whether a diff shows the whole file around its changes.
export const COMPARE = ["branch", "uncommitted", "last"];

// Saved options, read back; anything missing or unknown falls back to the default.
// Stored with the options; readOptions says what changed at each version.
export const OPTIONS_VERSION = 2;

export function readOptions(text) {
  let saved = null;
  try {
    saved = JSON.parse(text ?? "null");
  } catch {}
  if (typeof saved !== "object" || saved === null) saved = {};
  return {
    compare: COMPARE.includes(saved.compare) ? saved.compare : "branch",
    // Hidden unless turned off: formatters own whitespace, so its changes are mostly noise. Options
    // saved before version 2 stored every option on any change, so their whitespace value was
    // rarely a choice and counts as unset.
    hideWhitespace: saved.v >= OPTIONS_VERSION ? saved.hideWhitespace !== false : true,
    wholeFile: saved.wholeFile === true,
  };
}

// Wrapping long lines is one setting for the Changes panel's diff and the Files panel's preview,
// in every copy of each, so it lives in Herdr's shared state: a Changes tab has its own
// localStorage. On unless turned off, since the side panel is narrow and a sideways scroll there
// hides most of a long line. tc-files reads the same key.
export const WRAP_KEY = "tc.wrapLines";
export const readWrap = (value) => value !== false;

// Enough context lines that a diff carries the whole file in one hunk.
const WHOLE_FILE_CONTEXT = 1000000;

// The flags a git diff takes for these options: the file list's diffs get only
// the whitespace flag, and a file's own diff also gets the context flag.
export function diffFlags(options, { file = false } = {}) {
  const flags = [];
  if (options.hideWhitespace) flags.push("-w");
  if (file && options.wholeFile) flags.push(`-U${WHOLE_FILE_CONTEXT}`);
  return flags;
}

// Where each block of changed lines starts: a removed or added row after one that isn't. A
// changed last line's no-newline note between its removed and added rows doesn't end the block.
export function changeStarts(rows) {
  const changed = (row) => row?.kind === "+" || row?.kind === "-";
  const starts = [];
  rows.forEach((row, i) => {
    if (changed(row) && !changed(noNewline(rows[i - 1]) ? rows[i - 2] : rows[i - 1])) starts.push(i);
  });
  return starts;
}

// The change block after `anchor` (by 1) or before it (by -1), wrapping around
// the file like an editor's next-change key; -1 when the file has none.
export function stepChange(starts, anchor, by) {
  if (!starts.length) return -1;
  if (by > 0) return starts.find((start) => start > anchor) ?? starts[0];
  for (let k = starts.length - 1; k >= 0; k--) if (starts[k] < anchor) return starts[k];
  return starts[starts.length - 1];
}

// The first file after `at` not yet viewed, wrapping to the top; -1 once every other file is
// viewed. An `at` of -1, a file the filter hides, searches the whole list from the top.
export function nextUnviewed(files, at) {
  for (let k = 1; k <= files.length; k++) {
    const index = (at + k) % files.length;
    if (index !== at && !files[index].viewed) return index;
  }
  return -1;
}

// What a viewed mark remembers about a tracked file: a new count means a new diff to read.
export const viewedSig = (file) => `${file.status}:${file.add}:${file.del}`;

// Marks each file viewed whose remembered signature still matches. An untracked
// file has no counts until it's read, so its signature is its blob hash, from
// `hashes`. Returns the marks for files still listed, so marks for files gone
// from the diff drop out; a mark that no longer matches stays, so toggling an
// option back brings it back.
export function applyViewed(files, stored, hashes = {}) {
  const kept = {};
  for (const f of files) {
    f.sig = f.fresh ? (hashes[f.path] ? `blob:${hashes[f.path]}` : undefined) : viewedSig(f);
    f.viewed = f.sig !== undefined && stored[f.path] === f.sig;
    if (stored[f.path] !== undefined) kept[f.path] = stored[f.path];
  }
  return kept;
}
