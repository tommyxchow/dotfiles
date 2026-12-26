// What a doc says and how it reads: its title, verdict and blocks, what changed since it was
// last read, and where it goes on the Docs page. No host calls, so Node tests it directly.

import {
  FENCE,
  hash,
  plain,
  splitFront,
  frontBlock,
  outsideCode,
  withoutComments,
  splitBlocks,
  codeOf,
  imagesIn,
  resolvePath,
  wordCount,
  withCode,
} from "./shared/markdown.js";
import { curlyHeading } from "./shared/quotes.js";
import { aboutOf } from "./about.js";
import { quotedIn, tldrOf, unquoted } from "./tldr.js";
import { askedAt } from "./shared/doc-answers.js";
import { newReplies } from "./shared/doc-comments.js";
import { DOC_FOLDERS, isToday } from "./shared/docs-page.js";
import { frontIn } from "./shared/today-front.js";
import { day, daysAgo } from "./shared/format.js";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "Retro 2026-12-16" reads "Retro, December 16".
function dated(title, year) {
  const m = /^(.*?)[\s,(-]*\b(\d{4})-(\d{2})-(\d{2})\)?$/.exec(title);
  const month = m && MONTHS[Number(m[3]) - 1];
  if (!month) return title;
  const day = `${month} ${Number(m[4])}${Number(m[2]) === year ? "" : `, ${m[2]}`}`;
  return m[1] ? `${m[1]}, ${day}` : day;
}

export function titleFromFile(file, year = new Date().getFullYear()) {
  const name = file.replace(/\.md$/i, ""),
    date = /\d{4}-\d{2}-\d{2}$/.exec(name)?.[0] ?? "";
  const words = name
    .slice(0, name.length - date.length)
    .replace(/[-_\s]+/g, " ")
    .trim();
  return dated(capital(`${words} ${date}`.trim()), year);
}

// What a verdict asks for, or null when it asks nothing. The ask can come second, like "done; needs you for
// one test", "good, with two picks that need you" or "live, but question 3 needs you". A part that says nothing
// needs you, or that something shows what does, like "Home shows who needs you", isn't an ask. A doc wrongly on your list is
// a click to clear and one wrongly off it is never seen, so anything else counts. Its words are what's asked, or the
// whole verdict where taking "needs you" out would break the sentence or leave two asks reading the same.
const ASK = /\bneeds? (?:(?:you|tommy)\b(?!'s|’s)[:;,.]?\s*|(?=your\b|tommy['’]s\b))/gi;
const PART = /[;:.,()–]\s+|\s*—\s*|\s(?:and|but|so|though|yet)\s+/g,
  LEAD = /^(?:(?:and|but|so|though|yet|it|this|still|also|now|then|only|just|which|that|what)\s+)+/i,
  AFTER = /^(?:$|(?:before|by|for|to|on|in|at|with)\b)/i;
const NOT_ASKED =
  /\b(?:no|not|none|nothing|nobody|never|neither|nor|without|\w+n['’]t|who|whoever|where|how|any\w*|every\w*|says?)\b|\w\W+what(?:ever)?\b/i;
function askIn(s) {
  for (const m of s.matchAll(ASK)) {
    const before = s.slice(0, m.index),
      part = before.slice([...before.matchAll(PART)].reduce((_, cut) => cut.index + cut[0].length, 0));
    if (NOT_ASKED.test(part)) continue;
    const what = part
        .trimStart()
        .replace(LEAD, "")
        .replace(/\s+(?:that|which)\s*$/i, " "),
      rest = s.slice(m.index + m[0].length).trim();
    const apart = what.trim() ? AFTER.test(rest) && !/\b(?:it|this|they)\s*$/i.test(what) : rest || !before.trim();
    return apart ? `${what}${rest}`.trim() : s;
  }
  return null;
}

// "needs you: pick one" is a needs verdict that says "Pick one".
function parseVerdict(raw) {
  // Bold around its first words, or around the whole line, isn't part of what it says.
  let s = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\*\*(.+?)\*\*/, "$1");
  if ((s.match(/\*\*/g)?.length ?? 0) % 2) s = s.replace(/\*\*(?!.*\*\*)/, "");
  const ask = askIn(s);
  if (ask !== null) return { kind: "needs", label: "Needs you", text: capital(ask) };
  const word = /^(good|done|fixed|shipped|applied|adopt|paused)\b(?:\s*([:;,.])\s*|$)?(.*)$/i.exec(s);
  if (!word) return { kind: "other", label: "Verdict", text: capital(s) };
  const alone = Boolean(word[2]) || !word[3];
  return {
    kind: word[1].toLowerCase() === "paused" ? "paused" : "good",
    label: capital(word[1].toLowerCase()),
    text: capital(alone ? word[3] : s),
  };
}

// Who a line hands words to, like "Paste this into the `nav` session:" or "Tell `nav`:", as
// { session, sure }, or null for one that doesn't. `session` is null for "this session", the one the doc
// is from. Only a line that says "session" is `sure`, since "Run this in `~/app`:" names a folder.
const ASKS =
  /^(?:(?:first|then|next|now|or|and|to [^,`]+),? )?(?:answer|ask|copy|enter|give|paste|prompt|reply|run|say|send|start|tell|type)\b/i;
const HANDS =
    /\b(?:in|into|to|with|ask|give|prompt|send|tell)\s+(?:the\s+|your\s+)?`([^`\n]+)`(\s+session\b)?(?!\s+(?:branch|checkout|directory|file|folder|repo|repository|space|tab|worktree)\b)/i,
  OWN = /\b(?:in|into|to)\s+(?:this|the same) session\b/i;
const asSentences = (text) =>
  text
    .replace(/\*\*/g, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
    .trim()
    .split(/(?<=[.!?])\s+/);
export function handsTo(text) {
  const line = asSentences(text).at(-1);
  if (!ASKS.test(line)) return null;
  const [, session, says] = HANDS.exec(line) ?? [];
  return session ? { session, sure: Boolean(says) } : OWN.test(line) ? { session: null, sure: true } : null;
}

// The step a doc asks for when it isn't a lettered question, written as the first thing under the
// verdict: "Type `yes` in the `nav` session.", "Run `pnpm dev`.", or a line that ends in a colon and
// the code block under it, which is its block `at`. A sentence that only starts like one, or that
// asks for more than one, stays prose.
const STEP =
  /^\**(?:(type) `([^`\n]+)` in (?:(this) session|(?:the )?`([^`\n]+)`( session)?)|(run) `([^`\n]+)`)\.?\**\.?$/i;
export function stepOf(blocks) {
  const from = blocks.findIndex((b) => b.kind !== "front"),
    first = blocks[from],
    block = blocks[from + 1];
  if (first?.kind !== "text") return null;
  const [, type, words, own, session, says, run, command] = STEP.exec(first.text.trim()) ?? [];
  if (type) return { kind: "type", words, session: own ? null : session, sure: Boolean(own || says) };
  if (run) return { kind: "run", words: command };
  const [line, more] = asSentences(first.text);
  if (block?.kind !== "code" || more || !/:$/.test(line) || !ASKS.test(line)) return null;
  const to = handsTo(first.text),
    { code } = codeOf(block);
  if (!code.trim()) return null;
  return to
    ? { kind: "type", words: code, session: to.session, sure: to.sure, at: from + 1 }
    : /\brun\b/i.test(line)
      ? { kind: "run", words: code, at: from + 1 }
      : null;
}

// What a session writes over a doc's first section for the line at its top: why you have it, and what changed in it since.
// And what's in it for a quiet moment, which only the Inbox's "Reads" says (reads.js).
const SAYS = /^\*\*(why you have this|what changed|worth a read)(?::\*\*|\*\*:)\s+(\S.*)$/i;
// Where a paragraph ends: at an empty line, or at one that starts something else, so a list or a heading right under it stays in the page.
// A line that starts with any number but 1 is a sentence that wrapped there, as Markdown has it.
const ENDS = /^\s*(?:$|#{1,6}\s|(?:[-*+]|1[.)])\s|>|\||`{3}|~{3})/;
const paragraphEnd = (lines, i) => {
  let end = i + 1;
  while (end < lines.length && !ENDS.test(lines[end]) && !SAYS.test(lines[end])) end++;
  return end;
};

// The verdict sits under the title, so a later line that starts with the word is prose.
const VERDICT_WITHIN = 12;

// The doc with a TL;DR written inside a quote taken out of it, or null without one.
function outOfQuote(top, lines) {
  const quote = quotedIn(lines, outsideCode(lines));
  if (!quote) return null;
  const { from, to } = quote,
    own = lines.slice(from, to).map(unquoted),
    [before, inside, after] = [lines.slice(0, from), own, lines.slice(to)].map((some) => splitBlocks(some.join("\n")));
  const at = top.length + before.length,
    blocks = [...top, ...before, ...inside, ...after],
    tldr = tldrOf(blocks, { at, to: at + inside.length });
  return tldr && { body: [...lines.slice(0, from), ...own, ...lines.slice(to)].join("\n"), blocks, tldr };
}
export function parseDoc(...args) {
  const work = readingDoc(...args);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
// The same in parts, so a very long doc can be read over a few steps (store.js).
export function* readingDoc(file, text, year) {
  const { front, source } = splitFront(text),
    lines = withoutComments(source.split("\n"));
  const kept = frontIn(source);
  yield;
  let title = null,
    titled = null, // With its quote marks as they're drawn, when only its Markdown can tell which are in code.
    verdict = null,
    early = true;
  const says = {};
  for (const i of outsideCode(lines)) {
    if (title === null && /^# \S/.test(lines[i])) {
      const written = lines[i].slice(2),
        now = year ?? new Date().getFullYear();
      title = dated(plain(written), now);
      if (withCode(written)) titled = dated(curlyHeading({ written }), now);
      lines[i] = "";
      continue;
    }
    const v = verdict === null && i < VERDICT_WITHIN && /^\**verdict:?\**:?\s*(.*)$/i.exec(lines[i]);
    if (v && /^\**verdict\**:/i.test(lines[i].replace(/:\**/, ":"))) {
      const end = paragraphEnd(lines, i);
      verdict = parseVerdict([v[1], ...lines.slice(i + 1, end)].join(" "));
      lines.fill("", i, end);
      continue;
    }
    if (/^#{1,6}\s/.test(lines[i]) && !/^#+\s+\W*tl;?dr\b/i.test(lines[i])) early = false;
    const [, name, first] = (early && SAYS.exec(lines[i])) || [],
      key = name && (/^why/i.test(name) ? "why" : /^worth/i.test(name) ? "read" : "news");
    if (!key || says[key]) continue;
    const end = paragraphEnd(lines, i);
    says[key] = [first, ...lines.slice(i + 1, end)].map((line) => line.trim()).join(" ");
    lines.fill("", i, end);
  }
  yield;
  const top = frontBlock(front, ["wide", "cssclasses"]),
    quoted = outOfQuote(top, lines);
  yield;
  const body = quoted?.body ?? lines.join("\n"),
    blocks = quoted?.blocks ?? [...top, ...splitBlocks(body)];
  yield;
  const tldr = quoted?.tldr ?? tldrOf(blocks);
  yield;
  const words = wordCount(body);
  // It's drawn in the card at the top, so its heading is no section of the page.
  if (tldr) blocks[tldr.at] = { ...blocks[tldr.at], kind: "text" };
  return {
    title: title || titleFromFile(file, year),
    ...(titled && { titled }),
    verdict,
    step: verdict?.kind === "needs" ? stepOf(blocks) : null,
    body,
    hash: hash(source),
    ...(kept && { front: kept }), // What Today's front page is drawn from (today-front.js).
    words,
    minutes: Math.max(1, Math.round(words / 230)),
    blocks,
    tldr,
    why: says.why ?? "",
    news: says.news ?? "",
    read: says.read ?? "",
    // A doc asks to fill the page with `wide: true`, or with Obsidian's `cssclasses: wide`.
    wide: /^(?:wide:\s*true|cssclasses:(?:.*|(?:\n\s*-.*)*?\n\s*-\s*.*)\bwide\b.*)$/im.test(front),
  };
}

// ---- finding words in a doc

const lower = (c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c); // An offset has to stay one.
const BLANK = /\s/;
const blanksAsOne = (s) => s.replace(/\s+/g, " ").trim();

// What Markdown doesn't draw as written: a rule line, bullets, quote marks and checkboxes,
// code ticks, an escape, a link's address, and a table's bars. A run of stars, underscores or
// tildes is only drawn away in a pair, so `pairs` settles those.
const RULE = String.raw`^[ \t]*(?:(?:\|[ \t]*:?-+|:?-{3,}):?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?|\*{3,}|_{3,})[ \t]*$`;
const MARKS = String.raw`${RULE}|^[ \t]*(?:(?:[-*+]|>)[ \t]+)+(?:\[[ xX]\][ \t]+)?|(?<tick>\x60+)(?<code>[^\x60]|[^\x60](?:.|\n(?![ \t]*\n))*?[^\x60])\k<tick>(?!\x60)|\\(?<kept>[!-/:-@[-\x60{-~])|!?\[(?=[^\]]*\]\([^)]*\))|\]\([^)]*\)|(?<run>\*+|_+|~~)|\n[ \t]*(?=\n|\d+[.)][ \t])`;

// How many characters of each run of marks, by where it starts, are drawn away from its front
// and its back. A run opens or closes as Markdown has it, and pairs only inside one paragraph,
// item or cell, so the stars in `src/**` and the one in `_private` stay words.
const SIGN = /[\p{P}\p{S}]/u;
function pairs(source, marks) {
  const drop = new Map(),
    open = [];
  for (const m of marks) {
    const { run, tick, kept } = m.groups;
    if (!run) {
      if (!tick && !kept && !/^!?\[$|^\]\(/.test(m[0])) open.length = 0;
      continue;
    }
    const before = source[m.index - 1] ?? " ",
      after = source[m.index + run.length] ?? " ";
    const left = !BLANK.test(after) && (!SIGN.test(after) || BLANK.test(before) || SIGN.test(before));
    const right = !BLANK.test(before) && (!SIGN.test(before) || BLANK.test(after) || SIGN.test(after));
    const word = run[0] === "_",
      it = { kind: run[0], rest: run.length, front: 0, back: 0 };
    drop.set(m.index, it);
    if (right && (!word || !left || SIGN.test(after))) {
      for (let at; it.rest && (at = open.findLastIndex((o) => o.kind === it.kind)) >= 0;) {
        const from = open[at],
          n = Math.min(from.rest, it.rest);
        from.rest -= n;
        from.back += n;
        it.rest -= n;
        it.front += n;
        open.length = from.rest ? at + 1 : at;
      }
    }
    if (it.rest && left && (!word || !right || SIGN.test(before))) open.push(it);
  }
  return drop;
}

// A piece's words as the page shows them, lowercase with each run of blanks as one, and where
// in the source each character is.
function shown(source, kind) {
  let text = "",
    spaced = false;
  const at = [];
  const add = (from, to) => {
    for (let i = from; i < to; i++) {
      const blank = BLANK.test(source[i]);
      if (blank && spaced) continue;
      spaced = blank;
      text += blank ? " " : lower(source[i]);
      at.push(i);
    }
  };
  if (kind === "code") {
    const first = source.indexOf("\n") + 1,
      last = source.lastIndexOf("\n");
    add(first || source.length, FENCE.test(source.slice(last + 1)) && last >= first ? last : source.length);
  } else if (kind !== "text" && kind !== "table") add(0, source.length);
  else {
    let from = 0;
    const marks = [...source.matchAll(new RegExp(kind === "table" ? `${MARKS}|\\|` : MARKS, "gm"))],
      paired = pairs(source, marks);
    for (const m of marks) {
      add(from, m.index);
      const { tick, code, kept } = m.groups,
        end = m.index + m[0].length;
      if (code) add(m.index + tick.length, end - tick.length);
      else if (kept) add(end - 1, end);
      else if (paired.has(m.index)) add(m.index + paired.get(m.index).front, end - paired.get(m.index).back);
      else if (m[0][0] === "\n") add(m.index, end);
      from = end;
    }
    add(from, source.length);
  }
  return { text, at };
}

// A doc's pieces that can hold words, worked out once for each version of it, since every
// letter typed searches them all again. Herdr cuts off work at about 50ms, and a very long doc takes several
// times that, so it's read a slice at a time.
const searched = new WeakMap(),
  SLICE = 12_000; // In characters, which is well under 10ms.
// Whether Find can search `doc`. The first ask reads one slice, which is all of most docs, and `readMore` the next.
export function readyToFind(doc) {
  if (!searched.has(doc)) readMore(doc);
  return searched.get(doc).done === searched.get(doc).parts.length;
}
export function readMore(doc) {
  if (!searched.has(doc)) searched.set(doc, { parts: partsIn(doc), done: 0 });
  const read = searched.get(doc),
    { parts } = read;
  for (let left = SLICE; read.done < parts.length && left > 0; read.done++) {
    const part = parts[read.done];
    left -= part.text.length + 20;
    part.shown = shown(part.text, part.kind);
    if (part.piece !== doc.tldr?.at + 1) continue; // The card at the top leaves out its label.
    const { text, at } = part.shown,
      from = at.findIndex((i) => i >= doc.tldr.skip);
    part.shown = from < 0 ? { text: "", at: [] } : { text: text.slice(from), at: at.slice(from) };
  }
  return read.done === parts.length;
}
function partsIn(doc) {
  const parts = [{ piece: 0, in: "title", text: doc.title, kind: "plain" }];
  if (doc.verdict?.text) parts.push({ piece: 0, in: "verdict", text: verdictIn(doc.verdict).text, kind: "text" });
  for (const name of ["why", "news"]) if (doc[name]) parts.push({ piece: 0, in: name, text: doc[name], kind: "text" }); // The page shows one of them.
  const page = doc.blocks
    .map((b, i) => ({ piece: i + 1, in: "block", text: b.text, kind: b.kind }))
    .filter(({ kind }) => kind !== "image" && kind !== "front");
  // The TL;DR is in the card at the top, so it comes before a line written over it.
  const inCard = ({ piece }) => piece > doc.tldr?.at && piece <= doc.tldr.to;
  parts.push(...page.filter(inCard), ...page.filter((part) => !inCard(part)));
  return parts;
}

// Every place the words are on the page, top to bottom, any case: `piece` is 0 for the header
// and a block's index plus one, and `from` and `to` are in that text's own source. None in a doc that isn't read yet.
export function findIn(doc, words) {
  const want = blanksAsOne(words).split("").map(lower).join("");
  if (!want || !readyToFind(doc)) return [];
  return searched.get(doc).parts.flatMap((part) => {
    const { text, at } = part.shown,
      hits = [];
    for (let i = text.indexOf(want); i >= 0; i = text.indexOf(want, i + want.length)) {
      hits.push({ piece: part.piece, in: part.in, text: part.text, from: at[i], to: at[i + want.length - 1] + 1 });
    }
    return hits;
  });
}

// Which of a changed doc's matches is the one that was being looked at, `old[at]`: the same spot
// in a line that reads the same, else the same one in order when none came or went, else the
// nearest.
export function sameMatch(hits, old, at) {
  const line = (h) => {
    const start = h.text.lastIndexOf("\n", h.from - 1) + 1,
      end = h.text.indexOf("\n", h.from);
    return [h.in, h.from - start, h.text.slice(start, end < 0 ? undefined : end)].join("|");
  };
  const nearest = (list, far) => list.reduce((best, i) => (best < 0 || far(i) < far(best) ? i : best), -1);
  const was = old[at],
    read = line(was),
    all = hits.map((_h, i) => i);
  const same = all.filter((i) => line(hits[i]) === read),
    twins = old.map((_h, i) => i).filter((i) => line(old[i]) === read);
  if (same.length === twins.length) return same[twins.indexOf(at)];
  if (same.length) return nearest(same, (i) => Math.abs(i - at));
  if (hits.length === old.length) return at;
  return Math.max(
    0,
    nearest(all, (i) => Math.abs(hits[i].piece - was.piece) * 1e6 + Math.abs(hits[i].from - was.from)),
  );
}

// About how far down its block an offset is drawn, from 0 to 1. A row of code or a table is
// one line each; text wraps, so its paragraphs and list items count by their length.
const LINE = 80;
export function shareAbove(block, offset) {
  const before = block.text.slice(0, offset).split("\n").length - 1,
    lines = block.text.split("\n");
  if (block.kind === "code") return (Math.max(0, before - 1) + 0.5) / Math.max(1, lines.length - 2);
  if (block.kind === "table") return (Math.max(0, before - (before > 1 ? 1 : 0)) + 0.5) / Math.max(1, lines.length - 1);
  let above = 0,
    total = 0,
    chars = 0,
    start = 0,
    hit = 0;
  const rows = () => Math.ceil(chars / LINE);
  for (const line of lines) {
    const blank = !line.trim();
    if (blank || /^\s*(?:[-*+]|\d+[.)])\s/.test(line)) {
      total += rows() + (blank ? 0.5 : 0);
      chars = 0;
    }
    if (offset >= start && offset <= start + line.length) {
      above = total;
      hit = Math.floor((chars + offset - start) / LINE) + 0.5;
    }
    if (!blank) chars += line.length + 1;
    start += line.length + 1;
  }
  return Math.min(1, (above + hit) / Math.max(1, total + rows()));
}

// A line's sentences, as [from, to]. A dot after one letter or a list's number, like "a." or "12.", ends none.
const sentences = (line) =>
  [...line.matchAll(/\S.*?(?:(?<!\b\w|^\W*\d+)[.!?](?=["')\]*_`]*\s)["')\]*_`]*|$)/g)].map((m) => [
    m.index,
    m.index + m[0].trimEnd().length,
  ]);
// A piece of a doc by a short key. It goes over each letter, which for a doc of 45,000 took 10ms at every save, though a save changes a line or
// two, so those of long ones are remembered.
const keyed = new Map(),
  SHORT = 24,
  LONG = 5000, // Hardly any, and each would hold on to that much text.
  KEPT_KEYS = 4000;
export const forgetPieces = () => keyed.clear();
export function pieceHash(text) {
  if (text.length < SHORT || text.length > LONG) return hash(text);
  let key = keyed.get(text);
  if (key === undefined) {
    if (keyed.size >= KEPT_KEYS) keyed.clear();
    keyed.set(text, (key = hash(text)));
  }
  return key;
}
const said = (text) => `~${pieceHash(text)}`; // Apart from the lines' keys, so a line cut from a longer one still counts as changed.

// A line with a picture in it is a few pieces on the page: the words before it, the picture and the words after.
function cutAtPictures(line) {
  const words = [],
    pictures = [];
  let from = 0;
  for (const m of imagesIn(line)) {
    words.push(line.slice(from, m.index).trim());
    from = m.index + m[0].length;
    pictures.push(line.slice(m.index, from));
  }
  return { words: [...words, line.slice(from).trim()].filter(Boolean), pictures };
}
const CUT = "!",
  pieceKey = (piece) => said(`${CUT}${piece}`); // The first says the keys below have these.

// Each line as a short key, and each of its sentences and of the pieces a picture cuts it into as another, so
// what was last read can be kept without keeping the text.
export const lineKeys = (body) =>
  [
    ...new Set([
      CUT,
      ...body
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .flatMap((l) => {
          const { words, pictures } = cutAtPictures(l);
          return [
            pieceHash(l),
            ...words.flatMap((w) => sentences(w).map(([from, to]) => said(w.slice(from, to)))),
            ...(pictures.length ? [...words, ...pictures].map(pieceKey) : []),
          ];
        }),
    ]),
  ].join(" ");

// How many of its pictures are new since `before`, the keys of the version last on screen, or all of them for a doc that never was.
export function newPictures(body, before) {
  const known = new Set(before?.split(" "));
  if (before && !known.has(CUT)) return 0; // Kept before pictures were.
  return new Set([...imagesIn(body)].map(([picture]) => picture).filter((picture) => !known.has(pieceKey(picture))))
    .size;
}

// Of the new lines with a picture in them, the words that are new, and the pieces that stayed.
function cutLines(lines, known) {
  const fresh = new Set(),
    stayed = new Set();
  if (known.has(CUT))
    for (const line of lines) {
      const { words, pictures } = cutAtPictures(line),
        all = [...words, ...pictures],
        kept = all.filter((piece) => known.has(pieceKey(piece)));
      if (!pictures.length) continue;
      for (const piece of kept) stayed.add(piece);
      for (const piece of words) if (!stayed.has(piece)) fresh.add(piece);
    }
  return { fresh, stayed };
}

// Where each piece of the page changed since `before`: null when it didn't, and an empty list when all of
// it is new, or it only lost something, which leaves nothing in it to mark. Otherwise [from, to] in its text for each new sentence, or each new
// line of code or of a table. `before` from a doc read before sentences were kept can't say which are new.
export function changedPieces(blocks, lines, before) {
  if (!lines.size) return [];
  const known = new Set(before?.split(" ")),
    sentencesKept = before?.includes("~"),
    cut = cutLines(lines, known);
  return blocks.map((block) => changedIn(block, lines, known, sentencesKept, cut));
}
// The lines many code blocks and tables share, like a fence, a closing brace or a rule, which say nothing
// about whether this one is new. A table's header row is left out below for the same reason.
const FRAME = /^(?:`{3,}.*|~{3,}.*|[^\p{L}\p{N}]+)$/u;
function changedIn(block, lines, known, sentencesKept, cut) {
  if (block.line !== undefined) return lines.has(block.line.trim()) ? [] : null;
  if (block.kind === "image")
    return !cut.stayed.has(block.text) && [...lines].some((l) => l.includes(block.text)) ? [] : null;
  if (!block.text) return null;
  const prose = block.kind === "text",
    all = block.text.split("\n"),
    news = all.map((line) => lines.has(line.trim()) || (prose && cut.fresh.has(line.trim()))),
    fresh = [];
  if (!news.includes(true)) return null; // Before any is cut into sentences, which is slow, and most of a doc is as it was.
  let at = 0,
    kept = false;
  for (const [i, line] of all.entries()) {
    const isNew = news[i],
      parts = prose ? sentences(line) : line.trim() && !FRAME.test(line.trim()) ? [[0, line.length]] : [];
    for (const [from, to] of parts) {
      if (isNew && !(prose && known.has(said(line.slice(from, to))))) fresh.push([at + from, at + to]);
      else if (block.kind !== "table" || at) kept = true;
    }
    at += line.length + 1;
  }
  if (kept && !fresh.length && (!prose || sentencesKept)) return null;
  return kept && (!prose || sentencesKept) ? fresh : [];
}

// With more than this share of a doc's text new, marking it all says nothing about where to look.
// Of 22 times a doc in the plans folder was saved again after a break, 19 changed 6 to 52% of the
// text and 3 were rewrites, at 77 to 98%. This sits in the gap between them.
export const REWRITTEN = 2 / 3;

// The lines that weren't there when `before` was taken, how many runs of them there are, and
// whether they're most of the text, by length, since a paragraph is one line and so is a list item.
export function changedLines(body, before) {
  const lines = new Set();
  if (before == null) return { lines, parts: 0, rewritten: false };
  const known = new Set(before.split(" "));
  let parts = 0,
    run = false,
    all = 0,
    changed = 0;
  for (const line of body.split("\n").map((l) => l.trim())) {
    if (!line) continue;
    const fresh = !known.has(pieceHash(line));
    all += line.length;
    if (fresh) {
      lines.add(line);
      changed += line.length;
    }
    if (fresh && !run) parts++;
    run = fresh;
  }
  return { lines, parts, rewritten: changed > all * REWRITTEN };
}

// The report HQ's script files when a worker ends: report-<name>.md, titled "Report: <name>".
export const isReport = (doc) => /(?:^|\/)report-[^/]+\.md$/.test(doc.key) && doc.title.startsWith("Report: ");

// A report that's no news of its own: its task has a doc, which says it better, or it's only a line or
// two, like "CI passed". The shortest real one of 28 on 12/20 had 177 words, and the one note 45.
const THIN = 100;
export function findRepeats(docs) {
  const told = new Set(docs.filter((doc) => taskName(doc) && !isReport(doc)).map((doc) => doc.task));
  for (const doc of docs) doc.repeats = isReport(doc) && (told.has(doc.task) || doc.words < THIN);
}

// A file in a repo's own docs folder, which is there for the agents that work on it.
const GUIDES = `~/${DOC_FOLDERS.at(-1)}/`.toLowerCase();
export const isGuide = (doc) => doc.key.toLowerCase().startsWith(GUIDES);

// A doc that says it has nothing for the person: shipped, answered, parked, or written for agents.
// One with no verdict says no such thing, so a doc from any session still counts as news.
// "Adopt" is an answer, so it's read like any other until it says "Applied".
const NOTHING = /^nothing (?:is )?(?:left )?for you\b/i;
const asksNothing = ({ kind, text }) =>
  kind === "other" && (NOTHING.test(plain(text)) || plain(text).search(ALONE) >= 0);
const finished = new WeakMap(); // Kept for each doc, since every draw of the list asks it of them all.
export function isFinished(doc) {
  if (!finished.has(doc)) {
    const { verdict } = doc;
    const says =
      verdict &&
      (verdict.kind === "paused" || (verdict.kind === "good" && verdict.label !== "Adopt") || asksNothing(verdict));
    finished.set(doc, isGuide(doc) || Boolean(says));
  }
  return finished.get(doc);
}

// `state` is { since, seen: { key: hash last read, or null once marked unread by hand }, opened: { key: hash last on screen }, done: { key: verdict marked done } }.
// One marked read from the list and never opened is new again when it's saved, not changed.
// A worker's report counts as read until it's opened, since HQ already passed on what it says, and one
// that only repeats a doc or a finished doc always does, unless it's marked unread by hand.
export function statusOf(doc, state) {
  const seen = state.seen[doc.key];
  if (seen === null || newReplies()[doc.key]) return "unread"; // A reply under a comment is news in a doc you've read too.
  // Its session sent it as finished, so it's news until it's read, whatever its verdict says.
  if (state.sent?.[doc.key]) return seen === doc.hash ? "read" : state.opened[doc.key] ? "changed" : "new";
  if (isFinished(doc) || doc.repeats || isToday(doc)) return "read";
  if (isReport(doc) && !state.opened[doc.key]) return "read";
  if (seen !== undefined) return seen === doc.hash ? "read" : state.opened[doc.key] ? "changed" : "new";
  return doc.at > state.since ? "new" : "read";
}

// One that nobody has had on screen or marked read. Its row never looks read, though its verdict can keep it out of Unread.
export const isUnopened = (doc, state) =>
  !state.opened[doc.key] &&
  state.seen[doc.key] === undefined &&
  doc.at > state.since &&
  !doc.repeats &&
  !isToday(doc) &&
  !isGuide(doc) &&
  !isReport(doc);
// How its mark stands in a list. What counts as unread goes by `statusOf`.
export const looksOf = (doc, state) => (isUnopened(doc, state) ? "new" : statusOf(doc, state));

export const needsYou = (doc, state) => doc.verdict?.kind === "needs" && state.done[doc.key] !== doc.verdict.text;

// Those that need you, the last to ask first.
export const lastAsked = (docs) =>
  docs
    .map((doc) => [askedAt(doc), doc])
    .sort(([a], [b]) => b - a)
    .map(([, doc]) => doc);

export function groupDocs(docs, state) {
  const groups = { needs: [], updated: [], rest: [] };
  for (const d of [...docs].sort((a, b) => b.at - a.at)) {
    groups[needsYou(d, state) ? "needs" : statusOf(d, state) === "read" ? "rest" : "updated"].push(d);
  }
  groups.needs = lastAsked(groups.needs);
  return groups;
}

const folders = new WeakMap(); // Kept for each doc, like its gist.
function folderOf(doc) {
  if (!folders.has(doc)) folders.set(doc, taskName(doc) ? doc.path.slice(0, doc.path.lastIndexOf("/")) : doc.path);
  return folders.get(doc);
}
// Every doc as the list's last part shows it, newest first: a task's folder with all its docs in
// one row, and a doc with no other beside it as its own. A folder named with a session's id
// isn't a task's, so its docs stand alone too.
export function byTask(docs) {
  const tasks = Map.groupBy(
    [...docs].sort((a, b) => b.at - a.at),
    folderOf,
  );
  return [...tasks].map(([path, inside]) =>
    inside.length > 1
      ? { folder: path, name: inside[0].task, docs: inside, at: inside[0].at }
      : { folder: null, docs: inside, at: inside[0].at },
  );
}

// A task's name as the list shows it, or null for a folder a program named with a session's id.
export const taskName = (doc) =>
  doc.task && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.test(doc.task) ? doc.task : null;

// The doc that says what a task's folder is about: the one that needs you, or else its newest. A
// worker's report only repeats the folder's name.
export const faceOf = (docs, state) =>
  docs.find((d) => needsYou(d, state)) ?? docs.find((d) => !isReport(d)) ?? docs[0];

// A verdict as its page says it, { label, text }. "Good" grades the doc and leaves open what it means for you, so it reads as
// Home's own words for that, without a "nothing for you" after them that says it twice. One that asks only by number says it's a question.
export const BARE_ASK = /^(?:(?:please )?answer )?(?:questions? )?\d+(?:(?:,? (?:and|or) |, ?| to |-|–)\d+)*\.?$/i;
export function verdictIn(verdict) {
  const { kind, label, text } = verdict;
  if (label === "Good" || asksNothing(verdict)) return { label: "Nothing needs you", text: withoutNothing(text) };
  const said = plain(text);
  return { label, text: kind === "needs" && BARE_ASK.test(said) ? numbered(said) : text };
}
// The phrase goes whole, with bold that's only around it, or the words stay as written. Bold that ends in it closes after its last word.
function withoutNothing(text) {
  const bare = text.replace(
    /(\*\*|__)(nothing (?:needs you|(?:is )?(?:left )?for you)(?: now| here)?[.:;]?)\1/gi,
    "$2",
  );
  const cut = bare.replace(TWICE, (match, before, next) =>
    /\S[*_]$/.test(match) ? before.trimEnd() + next : before + next.toUpperCase(),
  );
  return cut === bare ? text : cut.trim();
}
// "21" as "Question 21", and "41 and 42" as "Questions 41 and 42".
export function numbered(text) {
  const bare = text.replace(/^(?:please )?(?:answer )?(?:questions? )?|\.$/gi, "");
  return `${/^\d+$/.test(bare) ? "Question" : "Questions"} ${bare}`;
}

// What a row says under a doc's title. A doc that needs you has a red dot, so a "Nothing for you" that
// says no more than that is left out, down every row of the list. One with a comma after it, or a word
// that turns it, like "nothing for you; but CI is red", says more and keeps its words.
const saysNothing = (phrase) =>
    new RegExp(
      `(^|[.!?] )nothing (?:${phrase})(?: now| here)?\\s*(?:[.:;]+(?!\\s*(?:until|till|unless|but|except|other than|apart from|if|though|although|once|when|after|before|only|yet|however|as long as|pending)\\b)\\s*|$)(.?)`,
      "gi",
    ),
  FOR_YOU = "(?:is )?(?:left )?for you",
  ALONE = saysNothing(FOR_YOU);
const TWICE = saysNothing(`needs you|${FOR_YOU}`); // Under "Nothing needs you", either says it again.
// Words for a row, without the emoji they start with, like a review's ❌: Windows draws one wider than any letter, in colors
// of its own, and the words after it say the same. The doc itself keeps it. Signs that are text, like ©, stay.
const LEADS =
  /^(?:(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[⚠✔✖☑ℹ])[\uFE0F\u200D]*(?:[\s:]|[-–—](?=\s))*)+/u;
// Text that's still Markdown can open with the marks of bold or code. They stay, unless they were around the emoji alone.
export function withoutLead(text) {
  const marks = /^[*_`]*/.exec(text)[0],
    rest = text.slice(marks.length),
    bare = rest.replace(LEADS, "");
  if (bare === rest) return text;
  const alone = marks && bare.startsWith(marks),
    says = alone ? bare.slice(marks.length).replace(/^[\s:]+/, "") : bare;
  return `${alone ? "" : marks}${says.charAt(0).toUpperCase()}${says.slice(1)}`;
}
// What that emoji said, for the ones that say how something came out: "wrong", "careful" or "good", or null. A row draws it as
// an icon of ours, in the color that has everywhere else.
/** @type {[string, RegExp][]} */
const SIGNS = [
  ["wrong", /^[*_`]*(?:❌|✖|⛔|🚫|🔴)/u],
  ["careful", /^[*_`]*(?:⚠|🟠|🟡)/u],
  ["good", /^[*_`]*(?:✅|✔|☑|🟢)/u],
];
export const signIn = (text) => SIGNS.find(([, starts]) => starts.test(text))?.[0] ?? null;
// Kept for each doc, since the list draws often and a doc saved again is a new one.
const gists = new WeakMap();
export function gist(doc) {
  if (!gists.has(doc)) gists.set(doc, says(doc));
  return gists.get(doc);
}
function says({ verdict }) {
  if (!verdict) return "";
  const text = withoutLead(plain(verdict.text)),
    good = verdict.kind === "good" || (verdict.kind !== "needs" && asksNothing({ kind: "other", text }));
  return good ? text.replace(ALONE, (_, before, next) => before + next.toUpperCase()).trim() : text || verdict.label;
}

// The name of a doc's session, unless its title has it word for word, so the two can always be matched.
export function beside(doc, name) {
  const words = name?.toLowerCase(),
    said = words && doc.title.toLowerCase().split(words);
  return name && !said.some((after, i) => i && !/[\w-]$/.test(said[i - 1]) && !/^[\w-]/.test(after)) ? name : null;
}

export function brief(text, max = 150) {
  if (text.length <= max) return text;
  const head = text.slice(0, max + 1),
    stop = [...head.matchAll(/[.!?](?=\s)/g)].at(-1);
  if (stop) return head.slice(0, stop.index + 1);
  return `${head.slice(0, Math.max(head.lastIndexOf(" "), 1)).replace(/[\s,;:]+$/, "")}…`;
}

// Docs under the day they were saved, as [name, docs] for each name that has any, keeping their order.
/** @type {[string, number][]} */
const SPANS = [
  ["Today", 0],
  ["Yesterday", 1],
  ["Last 7 days", 7],
  ["Last 30 days", 30],
  ["Older", Infinity],
];
const startOf = (now, daysBack) => {
  const day = new Date(now);
  day.setDate(day.getDate() - daysBack);
  return day.setHours(0, 0, 0, 0);
};
/** @template {{ at: number }} T
 * @param {T[]} docs
 * @returns {[string, T[]][]} */
export function byDay(docs, now = Date.now()) {
  // Where each span starts is worked out once, since a list of a thousand docs asks on every draw and the calendar is slow.
  const spans = SPANS.map(([name, days]) => ({ name, from: days < Infinity ? startOf(now, days) : -Infinity, of: [] }));
  for (const doc of docs) spans.find(({ from }) => doc.at >= from).of.push(doc);
  return spans.filter(({ of }) => of.length).map(({ name, of }) => [name, of]);
}

// What the bar under the search box draws, from groupDocs: every doc that needs you and every
// unread one, as the list has them. Null without both, since the title or a heading already
// says one alone. The rest of today's docs aren't counted: that number was always high and
// asked for nothing.
export function tally({ needs, updated }) {
  return needs.length && updated.length ? { needs: needs.length, unread: updated.length } : null;
}

// Every way a person would write the day a doc was saved.
export function dayWords(at, now) {
  const d = new Date(at),
    days = daysAgo(at, now),
    [month, date, year] = [d.getMonth(), d.getDate(), d.getFullYear()],
    two = (n) => String(n).padStart(2, "0");
  return `${MONTHS[month]} ${date} ${LONG_DAYS[d.getDay()]} ${month + 1}/${date} ${year}-${two(month + 1)}-${two(date)} ${days <= 0 ? "today" : days === 1 ? "yesterday" : ""}`.toLowerCase();
}

// The docs that hold every word of `query`, in the title, the file name, its folder, the verdict, the day,
// the status or the text, best first and then newest. One found by its text brings the line.
// It runs on every draw, over every doc, and Herdr stops a draw that takes too long. So what a doc says is made ready once,
// it reads the source as it is, and a row finds its line only when it's drawn.
export const searchWords = (query) =>
  query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[,.;:!?()"']+|[,.;:!?()"']+$/g, ""))
    .filter(Boolean);
const readied = new WeakMap(); // Kept for each doc, for the day it is.
export function readyToSearch(doc, now = Date.now(), today = startOf(now, 0)) {
  const kept = readied.get(doc);
  if (kept?.today === today) return kept;
  const { verdict } = doc,
    about = [
      aboutOf(doc).kind.one,
      doc.path.slice(doc.path.lastIndexOf("/") + 1),
      doc.task,
      verdict?.text,
      doc.why,
      doc.news,
      verdict && verdict.kind !== "needs" && verdict.label,
      dayWords(doc.at, now),
    ];
  const ready = {
    today,
    title: doc.title.toLowerCase(),
    about: about.filter(Boolean).join(" ").toLowerCase(),
    body: kept?.body ?? doc.body.toLowerCase(),
    holds: kept?.holds ?? new Map(),
  };
  readied.set(doc, ready);
  return ready;
}
// Whether a doc's text has `words`. The last few answers are kept, since the same search draws again and again, and a
// draw that's cut off then goes on where it was.
function holds({ body, holds }, words) {
  if (!holds.has(words)) {
    if (holds.size === 20) holds.clear();
    holds.set(words, body.includes(words));
  }
  return holds.get(words);
}
export function searchDocs(docs, query, state, now = Date.now()) {
  const words = searchWords(query);
  if (!words.length) return [];
  const today = startOf(now, 0),
    asked = words.join(" "),
    nothing = words.some((w) => w.length > 3 && "nothing".startsWith(w));
  // What it says that changes without a save. Few words are in any of that, so most searches never ask.
  const standing = words.filter((w) => "nothing needs you unread new changed".includes(w));
  const stands = (doc) => {
    const status = statusOf(doc, state);
    return [
      nothing && doc.verdict && doc.verdict.kind !== "needs" && verdictIn(doc.verdict).label.toLowerCase(),
      needsYou(doc, state) && "needs you",
      status !== "read" && `unread ${status}`,
    ]
      .filter(Boolean)
      .join(" ");
  };
  return docs
    .map((doc) => {
      const ready = readyToSearch(doc, now, today),
        { title, about, body } = ready;
      let said = null;
      const scores = words.map((w) =>
          has(title, w)
            ? 8
            : has(about, w) || (standing.includes(w) && has((said ??= stands(doc)), w))
              ? 4
              : holds(ready, w)
                ? 1
                : 0,
        ),
        weakest = Math.min(...scores);
      if (!weakest) return null;
      const inText = weakest === 1;
      // The weakest word counts most, so "dec 2" finds December 2 before a title with "December" in it.
      const score =
        weakest * 2 +
        scores.reduce((a, b) => a + b, 0) / words.length +
        (title.includes(asked) ? 8 : holds(ready, asked) ? 1 : 0);
      return {
        doc,
        score,
        inText,
        get place() {
          return inText ? placeOf(doc.body, body, [asked, words[scores.indexOf(1)]]) : null;
        },
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || b.doc.at - a.doc.at);
}

// Where `text` next holds `word`, with a number matched whole: 2 isn't in 12 or 2026.
function indexOfWord(text, word, from = 0) {
  const digit = (c) => c >= "0" && c <= "9";
  for (let i = text.indexOf(word, from); i >= 0; i = text.indexOf(word, i + 1)) {
    if (!(digit(word[0]) && digit(text[i - 1])) && !(digit(word.at(-1)) && digit(text[i + word.length]))) return i;
  }
  return -1;
}
export const has = (text, word) => indexOfWord(text, word) >= 0;

// The parts of `text` that are a searched word, as [from, to], in order and never overlapping.
export function spotsOf(text, words) {
  const low = text.toLowerCase(),
    found = [];
  if (low.length !== text.length) return []; // A letter that lowercases to two would move every place after it.
  for (const word of words)
    for (let at = indexOfWord(low, word); at >= 0; at = indexOfWord(low, word, at + word.length))
      found.push([at, at + word.length]);
  return found
    .sort((a, b) => a[0] - b[0])
    .reduce((all, [from, to]) => {
      const last = all.at(-1);
      if (last && from <= last[1]) last[1] = Math.max(last[1], to);
      else all.push([from, to]);
      return all;
    }, []);
}

// Where the paragraph, list item, heading or table row around `at` starts and ends, since a file can
// wrap one over several lines.
const BLOCK = /^\s*(?:$|#+\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~)/,
  ALONE_ON_LINE = /^\s*(?:#+\s|\||```|~~~)/;
function around(body, at) {
  const endOf = (from) => {
    const end = body.indexOf("\n", from);
    return end < 0 ? body.length : end;
  };
  let top = body.lastIndexOf("\n", at - 1) + 1,
    end = endOf(at);
  while (top > 0 && !BLOCK.test(body.slice(top, endOf(top)))) {
    const above = body.lastIndexOf("\n", top - 2) + 1,
      line = body.slice(above, top - 1);
    if (!line.trim() || ALONE_ON_LINE.test(line)) break;
    top = above;
  }
  if (!ALONE_ON_LINE.test(body.slice(top, end)))
    while (end < body.length && !BLOCK.test(body.slice(end + 1, endOf(end + 1)))) end = endOf(end + 1);
  return [top, end];
}

// The words that show the first of `words` the page really shows, starting a little before it. One
// inside a link's address is passed over. They lose their marks before they're cut, since a cut through
// bold words would leave their stars, and only the part of a huge paragraph around the word is read.
const AROUND = 1000;
function placeOf(body, low, words) {
  for (const word of words) {
    for (
      let at = indexOfWord(low, word), tries = 0;
      at >= 0 && tries < 5;
      at = indexOfWord(low, word, at + 1), tries++
    ) {
      const [top, end] = around(body, at),
        from = Math.max(top, at - AROUND);
      const line = plain(
          body
            .slice(from, Math.min(end, at + AROUND))
            .replace(/\n\s*/g, " ")
            .replace(/^\s*(?:#+|[-*+]|\d+[.)]|>|\|)\s+/, ""),
        ),
        hit = indexOfWord(line.toLowerCase(), word);
      if (hit < 0) continue;
      const space = hit > 40 ? line.indexOf(" ", hit - 40) : -1,
        start = hit <= 40 ? 0 : space >= 0 && space < hit ? space + 1 : hit;
      return `${start || from > top ? "…" : ""}${line.slice(start, start + 300)}`;
    }
  }
  return null;
}

// When a doc was saved, with its time, and the same mid-sentence, as in "Updated yesterday 3:40pm".
export const when = (at, now = Date.now()) => day(at, { now, time: true });
export const whenIn = (at) => day(at, { time: true, within: true });

// One "<ms since the epoch> <bytes> <path>" line per file.
export const parseListing = (out) =>
  out
    .replaceAll("\r\n", "\n")
    .split("\n")
    .map((l) => /^(\d+) (\d+) (.+\.md)$/i.exec(l))
    .filter(Boolean)
    .map((m) => ({ at: Number(m[1]), size: Number(m[2]), path: m[3].replace(/\\/g, "/") }));

const same = (a, b) => (/^[a-z]:/i.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b);

// The known doc a link points at, or null.
export function docLink(url, from, known) {
  const path = resolvePath(url.replace(/#.*$/, ""), from);
  return (path && known.find((k) => same(k, path))) ?? null;
}
