// What Reader shows, worked out from git's answers: the summary, one line per file, and each file's
// changed parts. No Herdr imports, so Node can test it (reader.test.mjs). reader-view.js draws it.

import { pageOf, pieceLines, plain, hash, splitBlocks, listOf, outsideCode } from "./shared/markdown.js";
import { diffRows, hunkRange, hiddenReason, splitLines } from "./diff.js";
import { count } from "./shared/format.js";

// ---- how much Reader shows. It's for knowing what changed, and List has every line.

export const CAPS = {
  // Files with their changes on the page. Past these, a change is a rename or a generated sweep that
  // nobody reads file by file, and the rest are a click away in List.
  files: 100,
  // Changed lines over all of those, which keeps git's answer well inside the 8 MB a command may print.
  lines: 20000,
  // A code file's lines: about one screen of the side panel on half of a 4K monitor.
  codeLines: 48,
  // Of one part, so a long one doesn't take all of them and hide where else the file changed.
  partLines: 20,
  // Unchanged lines kept on each side of a change, enough to see what it sits in.
  context: 2,
  // A Markdown file's pieces, changed or around a change, about five screens.
  pieces: 60,
  // The longest unchanged piece kept on each side of a change, about three lines. A change reads
  // on its own, and long neighbors bury it.
  beside: 220,
  // A new doc's first pieces, about a screen, before the rest folds.
  newPieces: 12,
  // File lines in the summary before the rest fold. Two thirds of a screen.
  listed: 20,
  // Commits named in the summary before the older ones fold.
  commits: 6,
};

// ---- two lists side by side

// Which items of `a` and `b` are the same one, in order, as [index in a, index in b]. Both ends
// that match go first, and the middle is compared item by item while it's small enough to: Herdr's
// script engine takes about 10ms for MOST. A bigger middle is split at the items each side has once,
// and each part between those is matched the same way, until all of them together have cost MOST.
// Text made so each split finds just one more would split forever, so that has a limit as well: plenty
// for real text, which is down to small parts after one or two.
const MOST = 200000,
  SPLITS = 50000;
export function align(a, b, budget = { room: MOST }) {
  const pairs = [];
  let splits = SPLITS + 2 * (a.length + b.length);
  // An explicit list of what's left rather than recursion, as [from, to) in each.
  const left = [[0, a.length, 0, b.length]];
  while (left.length) {
    let [startA, endA, startB, endB] = left.pop();
    while (startA < endA && startB < endB && a[startA] === b[startB]) pairs.push([startA++, startB++]);
    while (endA > startA && endB > startB && a[endA - 1] === b[endB - 1]) pairs.push([--endA, --endB]);
    const n = endA - startA,
      m = endB - startB;
    if (!n || !m) continue;
    if (n * m <= budget.room) {
      budget.room -= n * m;
      const width = m + 1,
        table = new Uint16Array((n + 1) * width);
      for (let i = n - 1; i >= 0; i--)
        for (let j = m - 1; j >= 0; j--) {
          table[i * width + j] =
            a[startA + i] === b[startB + j]
              ? table[(i + 1) * width + j + 1] + 1
              : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
        }
      for (let i = 0, j = 0; i < n && j < m;) {
        if (a[startA + i] === b[startB + j]) pairs.push([startA + i++, startB + j++]);
        else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++;
        else j++;
      }
      continue;
    }
    splits -= n + m;
    if (splits < 0) continue;
    let fromA = startA,
      fromB = startB;
    const sure = inOrder(onceInBoth(a, startA, endA, b, startB, endB));
    for (const [i, j] of sure) {
      pairs.push([i, j]);
      left.push([fromA, i, fromB, j]);
      fromA = i + 1;
      fromB = j + 1;
    }
    if (sure.length) left.push([fromA, endA, fromB, endB]);
  }
  return pairs.sort((x, y) => x[0] - y[0]);
}
// The items each stretch has exactly once, as pairs in the order of `b`.
function onceInBoth(a, startA, endA, b, startB, endB) {
  const once = (list, from, to) => {
    const at = new Map();
    for (let i = from; i < to; i++) at.set(list[i], at.has(list[i]) ? -1 : i);
    return at;
  };
  const inA = once(a, startA, endA),
    inB = once(b, startB, endB),
    out = [];
  for (let j = startB; j < endB; j++) {
    const i = inB.get(b[j]) === j ? (inA.get(b[j]) ?? -1) : -1;
    if (i >= 0) out.push([i, j]);
  }
  return out;
}
// The most of those pairs that run forward in `a` too, so one that moved far doesn't cost the rest.
function inOrder(pairs) {
  const ends = [],
    before = []; // `ends[n]` is the pair the best run of n + 1 so far ends on.
  pairs.forEach(([i], k) => {
    let low = 0,
      high = ends.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (pairs[ends[mid]][0] < i) low = mid + 1;
      else high = mid;
    }
    before[k] = low ? ends[low - 1] : -1;
    ends[low] = k;
  });
  const out = [];
  for (let k = ends.at(-1) ?? -1; k >= 0; k = before[k]) out.push(pairs[k]);
  return out.reverse();
}

// ---- the words that changed in a paragraph

const WORDS = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu,
  LETTER = /[\p{L}\p{N}]/u,
  LETTERS = /[\p{L}\p{N}_]+/gu;
// Two changed stretches with nothing but a space or a mark between them read as one.
const NOTHING_BETWEEN = 2;

// Two lists of words matched, the whole lines first where there are too many to compare each with
// each, since a long table can repeat every word it has.
function alignWords(a, b) {
  if (a.length * b.length <= MOST) return align(a, b);
  const linesOf = (list) => {
    const out = [];
    let from = 0;
    list.forEach((word, i) => {
      if (word.includes("\n") || i === list.length - 1) {
        out.push({ from, to: i + 1, text: list.slice(from, i + 1).join("") });
        from = i + 1;
      }
    });
    return out;
  };
  const was = linesOf(a),
    now = linesOf(b),
    budget = { room: MOST },
    out = [];
  let fromA = 0,
    fromB = 0;
  const between = (toA, toB) => {
    for (const [i, j] of align(a.slice(fromA, toA), b.slice(fromB, toB), budget)) out.push([i + fromA, j + fromB]);
  };
  for (const [i, j] of align(
    was.map((line) => line.text),
    now.map((line) => line.text),
    budget,
  )) {
    between(was[i].from, now[j].from);
    for (let k = 0; was[i].from + k < was[i].to; k++) out.push([was[i].from + k, now[j].from + k]);
    fromA = was[i].to;
    fromB = now[j].to;
  }
  between(a.length, b.length);
  return out;
}

// What was added to `after` and lost from `before`, as [from, to] in each, and how much of the two
// is the same, from 0 to 1.
export function wordChanges(before, after) {
  const a = before.match(WORDS) ?? [],
    b = after.match(WORDS) ?? [],
    pairs = alignWords(a, b);
  const gaps = (list, kept) => {
    const out = [];
    let at = 0,
      next = 0;
    for (const [i, word] of list.entries()) {
      if (kept[next] === i) next++;
      else if (out.at(-1)?.[1] === at) out.at(-1)[1] += word.length;
      else out.push([at, at + word.length]);
      at += word.length;
    }
    return out;
  };
  const joined = (ranges, text) => {
    const out = [];
    for (const range of ranges) {
      const last = out.at(-1);
      if (last && range[0] - last[1] <= NOTHING_BETWEEN && !LETTER.test(text.slice(last[1], range[0])))
        last[1] = range[1];
      else out.push([...range]);
    }
    // A space at either end draws as a stub of tint.
    return out
      .map(([from, to]) => {
        const words = text.slice(from, to),
          lead = words.length - words.trimStart().length;
        return [from + lead, to - (words.length - words.trimEnd().length)];
      })
      .filter(([from, to]) => to > from);
  };
  const same = pairs.reduce((sum, [i]) => sum + (LETTER.test(a[i]) ? a[i].length : 0), 0);
  const letters = (list) => list.reduce((sum, word) => sum + (LETTER.test(word) ? word.length : 0), 0);
  return {
    added: joined(
      gaps(
        b,
        pairs.map(([, j]) => j),
      ),
      after,
    ),
    lost: joined(
      gaps(
        a,
        pairs.map(([i]) => i),
      ),
      before,
    ),
    alike: same / Math.max(1, letters(a), letters(b)),
  };
}

// The sentences of `text` that lost something, so one word gone from a long paragraph doesn't show
// the paragraph twice, with "…" where others sat between them. Losing only punctuation or a joining word isn't worth showing.
const JOINING = new Set(
  "a an the and or but so if as at by for from in into of on to with that which this it its is are was were be".split(
    " ",
  ),
);
export function lostWording(text, lost, byLine = false) {
  const gone = lost.filter(([from, to]) =>
    (text.slice(from, to).match(WORDS) ?? []).some((word) => LETTER.test(word) && !JOINING.has(word.toLowerCase())),
  );
  if (!gone.length) return "";
  const out = [];
  let at = 0,
    skipped = false;
  // Prose wrapped by hand breaks its lines mid-sentence, so there only a new list item starts a part.
  for (const part of text.split(byLine ? /(?<=\n)/ : /(?<=[.!?]["”’)*]*\s)|(?<=\n)(?=\s*(?:[-*+]|\d+[.)])\s)/)) {
    const end = at + part.length;
    if (gone.some(([from, to]) => from < end && to > at)) {
      out.push(`${skipped && out.length && !byLine ? "… " : ""}${part.trim()}`);
      skipped = false;
    } else if (LETTER.test(part)) skipped = true;
    at = end;
  }
  return out.join(byLine ? "\n" : " ");
}

// ---- a Markdown file's changes, as pieces of its page

// The file before the change, from its text now and git's diff of it.
export function oldText(rows, lines) {
  const out = [];
  let next = 1;
  for (const row of rows) {
    if (row.kind === "@") {
      const range = hunkRange(row.text);
      if (!range) continue;
      for (; next < range.new.first; next++) out.push(lines[next - 1] ?? "");
      next = range.new.last + 1;
    } else if (row.kind === "-" || row.kind === " ") out.push((row.raw ?? row.text).replace(/\r$/, ""));
  }
  for (; next <= lines.length; next++) out.push(lines[next - 1]);
  return out.join("\n");
}

// A page's pieces, its title first as one of them, and the line each starts on.
export function piecesOf(text) {
  const page = pageOf(text),
    starts = pieceLines(page),
    front = page.blocks[0]?.kind === "front" ? 1 : 0;
  const blocks = [...page.blocks];
  if (page.title) {
    blocks.splice(front, 0, { kind: "h2", text: page.title, line: `# ${page.title}` });
    starts.splice(front, 0, page.titleLine);
  }
  return { blocks, starts };
}
const said = (block) =>
  block.kind === "front" ? block.rows.map((row) => row.join(": ")).join("\n") : (block.line ?? block.text);
const heading = (block) => block?.kind === "h2" || block?.kind === "h3";
// A pair this alike is one piece edited; any less is one gone and another in its place.
const ALIKE = 0.35;
// An edited piece is looked for this many pieces on from the last, so a page rewritten throughout
// doesn't compare every piece with every other. One this alike is it, so the look ends there.
const NEARBY = 12,
  SURELY = 0.9;
// A piece's words, each with how often it's there, and how much of two pieces' words are the same:
// quick enough to pick the likeliest pair by, before its words are matched in order.
const bag = (text) => {
  const counts = new Map();
  let letters = 0;
  for (const word of text.match(LETTERS) ?? []) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
    letters += word.length;
  }
  return { counts, letters };
};
const shared = (a, b) => {
  let same = 0;
  for (const [word, count] of a.counts) same += word.length * Math.min(count, b.counts.get(word) ?? 0);
  return same / Math.max(1, a.letters, b.letters);
};
const toEnd = (steps) => {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
};
// With more than this share of a page new, tinting it all says nothing about where to look. Docs'
// own number, from how often its saved docs were edits and how often rewrites.
const REWRITTEN = 2 / 3;

// Each piece of the new page as { block, line, state, marks, old }, with what was removed between
// them as { gone: [blocks] }. `state` is "same", "edited" or "new", and `marks` are the new words.
// `before` is null for a new file. A generator that stops after each piece it compares, since Herdr
// cuts off a script that runs too long at once.
export const comparePages = (before, after) => toEnd(compareSteps(before, after));
function* compareSteps(before, after) {
  const isNew = before === null,
    a = piecesOf(before ?? ""),
    b = piecesOf(after),
    pairs = align(a.blocks.map(said), b.blocks.map(said));
  const out = [],
    bags = new Map();
  const bagOf = (block, text) => {
    if (!bags.has(block)) bags.set(block, bag(text));
    return bags.get(block);
  };
  let i = 0,
    j = 0,
    all = 0,
    fresh = 0;
  function* run(toA, toB) {
    for (; j < toB; j++) {
      const block = b.blocks[j],
        text = said(block);
      all += text.length;
      let best = null,
        likeliest = null;
      for (let k = i; k < Math.min(toA, i + NEARBY) && !(likeliest?.alike >= SURELY); k++) {
        if (
          heading(a.blocks[k]) !== heading(block) ||
          (block.kind === "front") !== (a.blocks[k].kind === "front") ||
          (block.kind === "image") !== (a.blocks[k].kind === "image")
        )
          continue;
        // A heading's words are drawn plain, so they're compared plain.
        const [was, now] = heading(block) ? [a.blocks[k].text, block.text] : [said(a.blocks[k]), text];
        const alike = shared(bagOf(a.blocks[k], was), bagOf(block, now));
        if ((alike >= ALIKE || block.kind === "front") && (!likeliest || alike > likeliest.alike))
          likeliest = { k, alike, was, now };
      }
      if (likeliest) {
        const { k, was, now } = likeliest,
          changes = wordChanges(was, now);
        if (changes.alike >= ALIKE || block.kind === "front") best = { k, changes, was };
      }
      if (best) {
        if (best.k > i) out.push({ gone: a.blocks.slice(i, best.k) });
        i = best.k + 1;
        fresh += best.changes.added.reduce((sum, [from, to]) => sum + to - from, 0);
        out.push({
          block,
          line: b.starts[j],
          state: "edited",
          marks: best.changes.added,
          old: lostWording(best.was, best.changes.lost, block.kind !== "text"),
          // A header block says which of its names have something new.
          names:
            block.kind === "front"
              ? block.rows
                  .filter(([name, value]) => !a.blocks[best.k].rows.some((row) => row[0] === name && row[1] === value))
                  .map(([name]) => name)
              : [],
        });
      } else {
        fresh += text.length;
        out.push({
          block,
          line: b.starts[j],
          state: "new",
          marks: [[0, (heading(block) ? block.text : text).length]],
          old: "",
        });
      }
      yield;
    }
    if (toA > i) out.push({ gone: a.blocks.slice(i, toA) });
    i = toA;
  }
  for (const [atA, atB] of [...pairs, [a.blocks.length, b.blocks.length]]) {
    yield* run(atA, atB);
    if (atB >= b.blocks.length) break;
    all += said(b.blocks[atB]).length;
    out.push({ block: b.blocks[atB], line: b.starts[atB], state: "same", marks: [], old: "" });
    i = atA + 1;
    j = atB + 1;
  }
  return {
    pieces: out,
    isNew,
    rewritten: !isNew && fresh > all * REWRITTEN,
    total: after.split("\n").length,
    sections: sectionsOf(out),
  };
}

const isSame = (entry) => entry.state === "same";
// Prose flows as its page draws it, so only a new list item or a blank line starts a line there.
const flowed = (text) => text.replace(/(\S)[ \t]*\n(?!\s*(?:[-*+]|\d+[.)])\s|\s*\n)[ \t]*/g, "$1 ");
const RULE = /^(?:[|:*_ -]+|(?:```|~~~).*)$/; // A divider, the line under a table's head, or a code block's fence.
const words = (text) =>
  plain(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => !RULE.test(line))
      .map((line) =>
        line
          .replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+/, "")
          .split("|")
          .map((cell) => cell.trim())
          .filter(Boolean)
          .join("  "),
      )
      .join("\n"),
  )
    .replace(/\n{2,}/g, "\n")
    .trim();
// What a removed piece said, or what it was when it had no words.
const lostWords = (block) =>
  words(block.kind === "text" ? flowed(said(block)) : said(block)) || (block.kind === "image" ? "Image" : "Divider");

// A long table as its head and the rows around its new words, with their marks moved to fit, or null
// when that leaves out too little to matter or nothing in it is marked.
const ROWS_LEAST = 4;
function cutTable(text, marks) {
  const lines = text.split("\n"),
    starts = [],
    keep = new Set([0, 1]);
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  if (!marks.length) return null;
  lines.forEach((line, i) => {
    if (marks.some(([from, to]) => from < starts[i] + line.length && to > starts[i]))
      for (const k of [i - 1, i, i + 1]) keep.add(k);
  });
  const kept = lines.flatMap((_line, i) => (keep.has(i) ? [i] : [])),
    hidden = lines.length - kept.length;
  if (hidden < ROWS_LEAST) return null;
  const moved = [];
  let start = 0;
  for (const i of kept) {
    for (const [from, to] of marks) {
      const a = Math.max(from, starts[i]),
        b = Math.min(to, starts[i] + lines[i].length);
      if (a < b) moved.push([a - starts[i] + start, b - starts[i] + start]);
    }
    start += lines[i].length + 1;
  }
  return { text: kept.map((i) => lines[i]).join("\n"), marks: moved, hidden };
}

// A Markdown file's part of the page: the changed pieces, the heading over each and a short piece on
// each side, with what's between them folded. Each item is { kind, line } and one of:
// - "piece": `blocks` and the `index` in them to draw, with `marks`, and `change` on the first of a change
// - "old": the `text` a piece lost, above it. A piece that is new as a whole has `fresh`.
// - "gone": pieces removed with nothing in their place, as `title` and the `text` they had
// - "fold": `count` unchanged lines, `open` when they show, and its `key`
// - "more": how many `changes` are past what's shown here
export function pageItems({ pieces, rewritten, total, isNew }, { opened = new Set(), path = "" } = {}) {
  const blocks = pieces.filter((entry) => entry.block).map((entry) => entry.block),
    out = [];
  const tinted = !isNew && !rewritten;
  // What shows without opening a fold.
  const near = new Set();
  if (isNew || rewritten) for (let i = 0; i < Math.min(pieces.length, CAPS.newPieces); i++) near.add(i);
  else {
    let over = -1; // The last heading before this piece.
    pieces.forEach((entry, i) => {
      const heads = heading(entry.block);
      if (!isSame(entry)) {
        near.add(i);
        for (const k of [i - 1, i + 1])
          if (pieces[k]?.block && said(pieces[k].block).length <= CAPS.beside) near.add(k);
        if (over >= 0 && !heads) near.add(over);
      }
      if (heads) over = i;
    });
  }
  // A before and its after are drawn as one, so they show together.
  const otherSide = (i) => {
    const { side, nth } = pieces[i]?.block ?? {};
    if (!side) return -1;
    const step = nth ? -1 : 1;
    let k = i + step;
    while (pieces[k] && !pieces[k].block) k += step;
    return pieces[k]?.block.side ? k : -1;
  };
  for (const i of [...near]) if (otherSide(i) >= 0) near.add(otherSide(i));
  // A fold over one short piece hides less than it costs to read.
  for (let i = 1; i < pieces.length - 1; i++) if (!near.has(i) && near.has(i - 1) && near.has(i + 1)) near.add(i);
  const lineAt = (i) => {
    for (let k = i; k < pieces.length; k++) if (pieces[k].line) return pieces[k].line;
    return total + 1;
  };
  const last = pieces.findLastIndex((entry) => !isSame(entry));
  const removed = (gone, line, change) => {
    const text = gone.map(lostWords).join("\n"),
      key = `${path}|gone|${hash(text)}`;
    out.push({
      kind: "gone",
      line,
      title: gone.find(heading)?.text ?? "",
      text,
      count: gone.reduce((sum, block) => sum + said(block).split("\n").length, 0),
      key,
      open: opened.has(key),
      change,
    });
  };
  let shown = 0,
    index = -1,
    running = false,
    changes = 0,
    hidden = 0;
  for (let i = 0; i < pieces.length; i++) {
    const entry = pieces[i],
      changed = !isSame(entry);
    if (entry.block) index++;
    // Full, with changes still to come: "more" counts them, and what's around them is in List too.
    if (shown >= CAPS.pieces && (i <= last || hidden)) {
      if (changed) hidden++;
      continue;
    }
    if (!near.has(i)) {
      let end = i;
      while (end + 1 < pieces.length && !near.has(end + 1)) end++;
      const first = lineAt(i),
        count = lineAt(end + 1) - first;
      const key = `${path}|${hash(entry.block ? said(entry.block) : entry.gone.map(said).join("\n"))}`,
        open = opened.has(key);
      if (count > 0) out.push({ kind: "fold", line: first, count, key, open, fresh: isNew || rewritten });
      for (let k = i; k <= end; k++) {
        if (k > i && pieces[k].block) index++;
        if (open && pieces[k].block) out.push({ kind: "piece", line: pieces[k].line, blocks, index, marks: [] });
      }
      // A mostly rewritten page folds what was removed too, so that gets a line of its own.
      const gone = pieces.slice(i, end + 1).flatMap((each) => each.gone ?? []);
      if (gone.length) removed(gone, first, false);
      i = end;
      running = false;
      continue;
    }
    const starts = changed && !running;
    if (starts) changes++;
    running = changed;
    shown++;
    if (entry.gone) {
      removed(entry.gone, lineAt(i), starts);
      continue;
    }
    const prose = entry.block?.kind === "text",
      shows = (text) => words(prose ? flowed(text) : text),
      old = tinted && entry.old ? shows(entry.old) : "";
    // A link that only goes somewhere else reads the same, so there's no old wording to show.
    const same = prose && old && shows(said(entry.block)).includes(old);
    if (old && !same)
      out.push({
        kind: "old",
        id: hash(old),
        line: entry.line,
        text: old,
        like: entry.block.kind,
        inset: Boolean(listOf(said(entry.block))),
        change: starts,
      });
    const marks = tinted && entry.state === "edited" ? entry.marks : [],
      cut = entry.block.kind === "table" ? cutTable(entry.block.text, marks) : null;
    const key = `${path}|table|${hash(entry.block.text)}`,
      whole = !cut || opened.has(key);
    out.push({
      kind: "piece",
      line: entry.line,
      blocks: whole ? blocks : blocks.map((block, k) => (k === index ? { ...block, text: cut.text } : block)),
      index,
      marks: whole ? marks : cut.marks,
      names: tinted ? (entry.names ?? []) : [],
      isNew: tinted && entry.state === "new",
      change: starts && (!old || same) && !(isNew && changes > 1),
    });
    if (cut) out.push({ kind: "fold", line: entry.line, count: cut.hidden, key, open: whole });
  }
  // The blue behind a new piece runs on to the next one that is.
  out.forEach((item, k) => {
    if (item.isNew) item.fresh = { above: Boolean(out[k - 1]?.isNew), below: Boolean(out[k + 1]?.isNew) };
  });
  // And the before is the one that has the pair, so it has what's said of either.
  out.forEach((item, k) => {
    const was = out.findLast((one, i) => i < k && one.kind === "piece");
    if (
      item.kind !== "piece" ||
      !item.blocks[item.index].side ||
      !item.blocks[item.index].nth ||
      !was?.blocks[was.index].side
    )
      return;
    was.pairFresh = was.fresh ?? item.fresh;
    if (item.change) [was.change, item.change] = [true, false];
  });
  if (hidden) out.push({ kind: "more", line: out.findLast((item) => item.line)?.line ?? 1, changes: hidden });
  return out;
}

// The headings the changes sit under, for the file's line in the summary.
function sectionsOf(pieces) {
  const out = [];
  let over = null;
  for (const entry of pieces) {
    if (heading(entry.block)) over = entry.block.text;
    if (!isSame(entry) && over && !out.includes(over)) out.push(over);
  }
  return out;
}

// ---- a code file's changes

// What a line sits in, like the function around it: the nearest line above set in less that reads as
// a definition. Good for the languages that put a name there, and silent in the rest.
const NAMED = [
  /^(?:export\s+)?(?:default\s+)?(?:public\s+|private\s+|protected\s+|static\s+|abstract\s+|final\s+|pub(?:\([^)]*\))?\s+|async\s+|override\s+)*(?:function\*?|class|interface|enum|struct|trait|impl|def|fn|func|module|namespace|mixin|extension|type)\s+(?:\([^)]*\)\s*)?([\p{L}_$][\p{L}\p{N}_$]*)/u,
  /^(?:export\s+)?(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)?|[\p{L}_$][\p{L}\p{N}_$]*)\s*(?:=>|$)|^(?:export\s+)?(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*=.*[[{(]$/u,
  /^(?:static\s+|async\s+|get\s+|set\s+|override\s+|\*\s*)*([\p{L}_$][\p{L}\p{N}_$]*)\s*\([^;]*\)\s*(?::[^{;]+)?\{/u,
  /^(?:[\p{L}_$][\p{L}\p{N}_$<>,?[\]]*\s+)+([\p{L}_$][\p{L}\p{N}_$]*)\s*\([^;]*\)\s*(?:async\*?\s*)?\{/u,
  /^([\p{L}_][\p{L}\p{N}_-]*)\s*\(\)\s*\{/u,
  /^(?:test|it|describe)\(\s*(["'`])(.+?)\1/u,
];
const TOP_ONLY = 1; // A const inside a function is a detail of it.
const NOT_NAMES = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "else",
  "do",
  "try",
  "with",
  "function",
  "constructor",
]);
const FAR = 600; // How many lines up to look. The longest function in this repo is 220.
export function nameAbove(lines, at, own = lines[at - 1]) {
  const inset = (line) => line.length - line.trimStart().length;
  let least = Infinity;
  for (let n = at; n >= Math.max(1, at - FAR); n--) {
    const line = n === at ? own : lines[n - 1];
    if (!line?.trim()) continue;
    const set = inset(line);
    // The line itself can be the definition; above it, only one set further out holds it.
    if (n < at && set >= least) continue;
    least = Math.min(least, set);
    for (const [k, pattern] of NAMED.entries()) {
      if (k === TOP_ONLY && set) continue;
      const found = pattern.exec(line.trim().slice(0, 300)),
        name = found && (found[3] ?? found[2] ?? found[1]);
      if (name && name.length > 1 && !NOT_NAMES.has(name)) return name;
    }
    if (!set) return null;
  }
  return null;
}

// A line that only explains or wires things up: a comment or an import.
const ASIDE =
  /^\s*(?:\/\/|\/?\*|#(?!\w*(?:if|define|else|endif))|<!--|--\s|import\b|from\s+\S+\s+import\b|export\s+\*|using\s|use\s|package\s|$)/;
const blank = (row) => row?.kind === " " && !row.text.trim();
const changed = (row) => row?.kind === "+" || row?.kind === "-";

// A code file's changed parts, each { kind: "code", line, name, rows }, with a few lines around each
// change. Up to CAPS.codeLines show, and parts that only touch comments or imports get what room the
// rest leave, since the top of a file would otherwise take all of it. `cut` is how many of a part's
// changed lines are past its own share, and "more" how many are in parts not shown at all.
export function codeItems(rows, lines = null, { isNew = false } = {}) {
  const parts = [];
  let part = null,
    next = 1; // The new file's line each row is at, or would be.
  rows.forEach((row, i) => {
    if (row.kind === "@") {
      part = null;
      next = hunkRange(row.text)?.new.first ?? next;
      return;
    }
    if (row.number === undefined) return;
    if (row.kind !== "-") next = row.number;
    let near = changed(row);
    for (let d = 1; d <= CAPS.context && !near; d++) near = changed(rows[i - d]) || changed(rows[i + d]);
    if (!near) part = null;
    else {
      if (!part) parts.push((part = { kind: "code", line: next, at: null, rows: [], cut: 0 }));
      if (changed(row)) part.at ??= next;
      // What names the part: its first changed line with words, as it is now if it still is.
      if (changed(row) && row.text.trim())
        part.own ??=
          row.partner?.kind === "+"
            ? { at: row.partner.number, text: row.partner.raw ?? row.partner.text }
            : { at: next, text: row.raw ?? row.text };
      if (part.rows.length < CAPS.partLines || (parts.length === 1 && isNew && part.rows.length < CAPS.codeLines))
        part.rows.push(row);
      else if (changed(row)) part.cut++;
    }
    if (row.kind !== "-") next++;
  });
  const aside = (each) => each.rows.every((row) => !changed(row) || ASIDE.test(row.text)),
    shown = new Set();
  let room = CAPS.codeLines;
  for (const each of [...parts.filter((each) => !aside(each)), ...parts.filter(aside)]) {
    if (shown.size && each.rows.length > room) break;
    shown.add(each);
    room -= each.rows.length;
  }
  const names = [],
    out = [];
  let over = 0,
    overAt = null;
  for (const each of parts) {
    // A blank line at either end says nothing.
    while (blank(each.rows[0])) {
      each.rows.shift();
      each.line++;
    }
    while (blank(each.rows.at(-1))) each.rows.pop();
    each.name = lines && !isNew && each.own ? nameAbove(lines, each.own.at, each.own.text) : null;
    if (each.name && !aside(each) && !names.includes(each.name)) names.push(each.name);
    if (shown.has(each))
      out.push({ ...each, id: hash(each.rows.map((row) => row.kind + row.text).join("\n")), change: true });
    else {
      over += each.rows.filter(changed).length + each.cut;
      overAt ??= each.at;
    }
  }
  if (over) out.push({ kind: "more", line: overAt, lines: over });
  // A test's name is a sentence: good over its lines, too long to list.
  const short = names.filter((name) => !/\s/.test(name));
  return { items: out, sections: short.length || !names.length ? short : ["Tests"] };
}

// ---- every file's diff, from one answer

// Git quotes a name with a quote, a backslash or a control character in it, as C would.
const ESCAPED = {
  '"': '\\"',
  "\\": "\\\\",
  "\t": "\\t",
  "\n": "\\n",
  "\r": "\\r",
  "\x07": "\\a",
  "\b": "\\b",
  "\f": "\\f",
  "\v": "\\v",
};
const quoted = (name) =>
  /["\\\x00-\x1f\x7f]/.test(name)
    ? `"${name.replace(/["\\\x00-\x1f\x7f]/g, (c) => ESCAPED[c] ?? `\\${c.charCodeAt(0).toString(8).padStart(3, "0")}`)}"`
    : name;
const header = (file) =>
  `diff --git ${quoted(`a/${file.status === "A" ? file.path : (file.oldPath ?? file.path)}`)} ${quoted(`b/${file.path}`)}`;
// Each file's hunks, as lines by path, from a `git diff` of many. One with no text to show has none. Inside a hunk every line starts with a sign, so a header line can't be code.
// A file a link took the place of has two diffs under its one name, all of it removed and then the link added, so those join.
// `versions` gets what git calls a file's text before and after, since the same hunks can sit in other text, and whether it's a link.
export function splitDiff(output, files, versions = new Map()) {
  const named = new Map(files.map((file) => [header(file), file.path])),
    out = new Map();
  let path = null,
    lines = null,
    inHeader = true;
  for (const line of output.split("\n")) {
    if (line.startsWith("diff --git ")) {
      path = named.get(line) ?? null;
      lines = out.get(path) ?? [];
      inHeader = true;
      if (path !== null) out.set(path, lines);
      continue;
    }
    if (path !== null && inHeader && /^(index|new file mode|deleted file mode) /.test(line))
      versions.set(path, `${versions.get(path) ?? ""}${line}\n`);
    if (line.startsWith("@@")) inHeader = false;
    if (path !== null && !inHeader) lines.push(line);
  }
  // The answer's last newline isn't a line of the last file.
  if (!inHeader && lines?.at(-1) === "") lines.pop();
  return out;
}
// Whether a file is a link, or was one, from what splitDiff gave for it. A link reads as the file it leads to, whose words aren't its own.
export const isLink = (version) => / 1[26]0000$/m.test(version ?? "");
export const DIFF_FORMAT = ["--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/"];

// Why a file shows as one line, in words, or null when its changes show.
const ONE_LINE = {
  deleted: "Deleted",
  lockfile: "Lockfile",
  generated: "Generated file",
  large: "Too long to show here",
};
export const oneLine = (file) => ONE_LINE[hiddenReason(file)] ?? (file.status === "D" ? "Deleted" : null);
// The files with the most changed lines first, and by name where two have as many, for a list too long to show whole.
export function biggestFirst(files) {
  const size = (file) => (file.add ?? 0) + (file.del ?? 0),
    name = (file) => file.path.slice(file.path.lastIndexOf("/") + 1);
  return files
    .map((file) => ({ file, size: size(file), name: name(file) }))
    .sort((a, b) => b.size - a.size || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ file }) => file);
}
// The files whose changes go on the page, the first that fit.
export function shownHere(files) {
  let lines = 0;
  return files.slice(0, CAPS.files).filter((file) => {
    if (oneLine(file)) return false;
    lines += file.add + file.del;
    return lines <= CAPS.lines;
  });
}

const isMarkdown = (path) => /\.(?:md|mdx|markdown)$/i.test(path);

// What a file's line in the summary says after its name: where in it the changes are.
const NAMES = 2;
const listed = (names) => {
  const shown = names.slice(0, names.length === NAMES + 1 ? NAMES + 1 : NAMES),
    more = names.length - shown.length;
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length < 2 ? shown.join("") : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
};
const NO_TEXT = "No text changed";
export const UNREAD = "Couldn't be read";
export function fileNote(file, { sections = [], rewritten = false, noText = "" } = {}) {
  const one = oneLine(file);
  if (one) return one;
  if (file.status === "U") return "Has merge conflicts";
  const moved = file.oldPath && file.status !== "A" ? `Moved from ${file.oldPath}` : "",
    said = noText
      ? /\.(?:png|jpe?g|gif|webp|bmp|ico)$/i.test(file.path)
        ? "Image"
        : file.binary
          ? "Binary file"
          : moved && noText === NO_TEXT
            ? ""
            : noText
      : rewritten
        ? "Mostly rewritten"
        : file.status === "A"
          ? "New"
          : listed(sections);
  return [moved, said].filter(Boolean).join(". ");
}

// The least of each path that tells it from the others: its name, with as many folders as it takes.
export function shortNames(paths) {
  const names = paths.map((path) => path.slice(path.lastIndexOf("/") + 1));
  // Only files still sharing a name take another folder, since thousands can share "index.ts".
  for (let left = paths.map((_path, i) => i); left.length;) {
    const seen = new Map();
    for (const i of left) {
      const same = seen.get(names[i]);
      if (same) same.push(i);
      else seen.set(names[i], [i]);
    }
    left = [...seen.values()].flatMap((same) => (same.length > 1 ? same.filter((i) => names[i] !== paths[i]) : []));
    for (const i of left) {
      const start = paths[i].length - names[i].length;
      names[i] = paths[i].slice(start > 1 ? paths[i].lastIndexOf("/", start - 2) + 1 : 0);
    }
  }
  return names;
}

// ---- what the change does

// Commits as git gives them in COMMIT_FORMAT, newest first. Its trailers, like who it was written
// with, say nothing about the change.
export const COMMIT_FORMAT = "%H%x00%ct%x00%s%x00%b%x00%x01";
const TRAILER = /^[A-Z][\w-]*(?:-[\w]+)*: \S/;
export function parseCommits(stdout) {
  return stdout
    .split("\x01")
    .map((entry) => entry.replace(/^\n/, ""))
    .filter(Boolean)
    .map((entry) => {
      const [sha, time, subject, body = ""] = entry.split("\0"),
        parts = body
          .replace(/\r/g, "")
          .trim()
          .split(/\n{2,}/);
      while (
        parts.length &&
        parts
          .at(-1)
          .split("\n")
          .every((line) => TRAILER.test(line))
      )
        parts.pop();
      return {
        sha,
        at: Number(time) * 1000,
        title: subjectWords(subject),
        area: /^[a-z]+\(([^)]+)\)!?:\s/i.exec(subject)?.[1] ?? "",
        body: parts.join("\n\n"),
      };
    });
}
// "feat(panels): put each control on one row" as "Put each control on one row". Its `area` is "panels".
export function subjectWords(subject) {
  const [, breaks, rest] = /^[a-z]+(?:\([^)]*\))?(!)?:\s+(\S.*)$/i.exec(subject) ?? [null, null, subject];
  const said = rest.slice(0, 1).toUpperCase() + rest.slice(1);
  return breaks ? `Breaking: ${said}` : said;
}

// A pull request's words, without the comments and checklists a template leaves in.
export function pullText(body) {
  const text = String(body ?? "")
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  // Each of these ends at the next heading of its own level or a higher one.
  let skip = 0;
  const lines = text.split("\n"),
    prose = new Set(outsideCode(lines)),
    kept = lines.filter((line, i) => {
      const level = prose.has(i) ? (/^(#{1,6})\s/.exec(line)?.[1].length ?? 0) : 0;
      if (level && (!skip || level <= skip))
        skip = /^#+\s+(?:test plan|testing|checklist|how to test|how it was checked|screenshots?)\b/i.test(line)
          ? level
          : 0;
      return !skip;
    });
  return kept
    .join("\n")
    .replace(/^🤖 .*$/gm, "")
    .trim()
    .replace(/(?:^|\n)Checked: .*$/, "") // What ran, which a body's last line says, as a commit's does.
    .trim();
}

// The last thing a session said at the end of a turn, from the end of its transcript: { text, at }.
export function lastSaid(tail) {
  const lines = tail.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"end_turn"')) continue;
    let entry;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      continue;
    } // The first line of a tail is cut.
    if (entry.type !== "assistant" || entry.isSidechain || entry.message?.stop_reason !== "end_turn") continue;
    const text = (entry.message.content ?? [])
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n\n")
      .trim();
    if (text) return { text, at: Date.parse(entry.timestamp) || 0 };
  }
  return null;
}
// The outcome a session's message opens with: its first paragraphs, up to a list, heading or picture.
const SAID_MOST = 600; // About six lines of the page.
export function opening(text) {
  const out = [];
  let length = 0;
  for (const block of splitBlocks(text.replace(/\r/g, ""))) {
    if (
      block.kind !== "text" ||
      /^\s*(?:[-*+]|\d+[.)])\s|^\**Checks:/.test(block.text) ||
      length + block.text.length > SAID_MOST
    )
      break;
    out.push(block.text);
    length += block.text.length;
  }
  return out.join("\n\n") || text.slice(0, SAID_MOST).split("\n\n")[0];
}

// A branch's name in words, like "Header row" for "me/header-row", with a ticket's id as it is, or
// null for one that says nothing about the change.
function topicOf(branch) {
  const name = branch?.split("/").at(-1) ?? "",
    ticket = /^[A-Z][A-Z0-9]*-\d+/.exec(name)?.[0] ?? "";
  const rest = name.slice(ticket.length).replace(/[-_]+/g, " ").trim();
  if (!name || ["HEAD", "main", "master", "develop", "dev"].includes(name)) return null;
  return [ticket, rest.slice(0, 1).toUpperCase() + rest.slice(1)].filter(Boolean).join(" ");
}

// The summary: what the change does, in words somebody already wrote, and where they came from.
// A pull request says it for the whole branch, then the commits, then what the session said once it
// was done, which only counts when it's newer than the last commit. With none, only the files show.
export function summaryOf({
  compare,
  branch = undefined,
  commits = [],
  pull = null,
  said = null,
  session = null,
  loose = 0,
}) {
  const also = loose ? `, and ${count(loose, "file also has", "files also have")} uncommitted changes` : "";
  if (pull)
    return {
      title: pull.title,
      body: pullText(pull.body),
      commits: [],
      from: "pull",
      number: pull.number,
      url: pull.url,
      note: also,
    };
  if (commits.length === 1)
    return {
      title: commits[0].title,
      body: commits[0].body,
      commits: [],
      from: "commit",
      at: commits[0].at,
      note: also,
    };
  if (commits.length)
    return {
      title:
        compare === "unpushed"
          ? count(commits.length, "unpushed commit")
          : (topicOf(branch) ?? count(commits.length, "commit")),
      body: "",
      commits,
      from: "commits",
      note: also,
    };
  // Under Branch the page is about the branch, even while none of it is committed yet.
  const title =
    compare === "last"
      ? "The last commit"
      : compare === "unpushed"
        ? "Unpushed commits"
        : compare === "branch"
          ? (topicOf(branch) ?? "Changes on this branch")
          : "Uncommitted changes";
  if (said && session)
    return { title, body: opening(said.text), commits: [], from: "session", session, at: said.at, note: "" };
  return { title, body: "", commits: [], from: null, note: "" };
}

// ---- one file, from git's lines of its diff (null for an untracked one) and its text now

// A line past about six rows of the panel is made by a machine, like minified code, so its start is enough.
const LINE_MOST = 400;
const PAGE_MOST = 200000; // A longer Markdown file is a data dump, shown as its changed lines.
// What there is to say about a file: a `page` compared with its old self, or a code file's `items`.
export const readSection = (file, hunks, text) => toEnd(readSteps(file, hunks, text));
// `version` is what splitDiff gave for it, which says whether it's a link.
export function* readSteps(file, hunks, read, version) {
  const text = isLink(version) ? null : read;
  const now = text === null || text.includes("\0") ? null : splitLines(text),
    isNew = hunks === null || file.status === "A";
  if (hunks === null && now === null)
    return { note: fileNote(file, { noText: text === null ? UNREAD : "Binary file" }) };
  if (isNew && text === "") return { note: fileNote(file, { noText: "Empty" }) };
  if (hunks !== null && !hunks.length) return { note: fileNote(file, { noText: NO_TEXT }) };
  if (isMarkdown(file.path) && now && text.length <= PAGE_MOST) {
    const page = yield* compareSteps(isNew ? null : oldText(diffRows(hunks), now), now.join("\n"));
    // A comment or a blank line changed, which a page doesn't show.
    if (page.pieces.every(isSame) && !isNew) return { note: fileNote(file, { noText: "No visible text changed" }) };
    return { page, note: fileNote(file, page) };
  }
  const rows = diffRows(
    (hunks ?? [`@@ -0,0 +1,${now.length} @@`, ...now.map((line) => `+${line}`)]).map((line) =>
      line.length > LINE_MOST ? `${line.slice(0, LINE_MOST)}…` : line,
    ),
  );
  const { items, sections } = codeItems(rows, now, { isNew });
  return { items, note: fileNote(file, { sections }) };
}
