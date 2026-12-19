// What a doc says and how it reads: its title, verdict and blocks, what changed since it was
// last read, and where it goes on the Docs page. No host calls, so Node tests it directly.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The FNV hash in base 36: short, and only ever compared with itself.
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

// Markdown's inline marks off, the words kept.
export const plain = (s) => s
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/`([^`]+)`/g, "$1")
  .replace(/\*\*([^*]+)\*\*/g, "$1")
  .replace(/(^|[\s(])([*_])(\S(?:[^*_]*\S)?)\2(?=$|[\s.,;:!?)])/g, "$1$3")
  .trim();

// "Retro 2026-12-16" reads "Retro, December 16".
function dated(title, year) {
  const m = /^(.*?)[\s,(-]*\b(\d{4})-(\d{2})-(\d{2})\)?$/.exec(title);
  const month = m && MONTHS[Number(m[3]) - 1];
  if (!month) return title;
  const day = `${month} ${Number(m[4])}${Number(m[2]) === year ? "" : `, ${m[2]}`}`;
  return m[1] ? `${m[1]}, ${day}` : day;
}

export function titleFromFile(file, year = new Date().getFullYear()) {
  const name = file.replace(/\.md$/i, ""), date = /\d{4}-\d{2}-\d{2}$/.exec(name)?.[0] ?? "";
  const words = name.slice(0, name.length - date.length).replace(/[-_\s]+/g, " ").trim();
  return dated(capital(`${words} ${date}`.trim()), year);
}

// "needs you: pick one" is a needs verdict that says "Pick one".
function parseVerdict(raw) {
  // Bold around its first words, or around the whole line, isn't part of what it says.
  let s = raw.replace(/\s+/g, " ").trim().replace(/^\*\*(.+?)\*\*/, "$1");
  if ((s.match(/\*\*/g)?.length ?? 0) % 2) s = s.replace(/\*\*(?!.*\*\*)/, "");
  // The ask can also come second, like "done; needs you for one test".
  const needs = /(?:^|[;.] +)needs (?:you|tommy)\b[:;,.]?\s*(.*)$/i.exec(s);
  if (needs) return { kind: "needs", label: "Needs you", text: capital(needs[1]) };
  const word = /^(good|done|fixed|shipped|adopt|paused)\b(?:\s*([:;,.])\s*|$)?(.*)$/i.exec(s);
  if (!word) return { kind: "other", label: "Verdict", text: capital(s) };
  const alone = Boolean(word[2]) || !word[3];
  return { kind: word[1].toLowerCase() === "paused" ? "paused" : "good", label: capital(word[1].toLowerCase()), text: capital(alone ? word[3] : s) };
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
// The verdict sits under the title, so a later line that starts with the word is prose.
const VERDICT_WITHIN = 12;

export function parseDoc(file, text, year) {
  const all = String(text ?? "").replace(/\r/g, ""), front = /^\uFEFF?---\n[\s\S]*?\n---\n/.exec(all)?.[0] ?? "";
  const source = all.slice(front.length);
  const lines = source.split("\n");
  let title = null, verdict = null, fence = null;
  for (let i = 0; i < lines.length; i++) {
    const mark = FENCE.exec(lines[i])?.[1];
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) { fence = fence ? null : mark; continue; }
    if (fence) continue;
    if (title === null && /^# \S/.test(lines[i])) { title = dated(plain(lines[i].slice(2)), year ?? new Date().getFullYear()); lines[i] = ""; continue; }
    const v = verdict === null && i < VERDICT_WITHIN && /^\**verdict:?\**:?\s*(.*)$/i.exec(lines[i]);
    if (v && /^\**verdict\**:/i.test(lines[i].replace(/:\**/, ":"))) {
      let end = i + 1;
      while (end < lines.length && lines[end].trim()) end++;
      verdict = parseVerdict([v[1], ...lines.slice(i + 1, end)].join(" "));
      lines.fill("", i, end);
    }
  }
  const body = lines.join("\n");
  return {
    title: title || titleFromFile(file, year), verdict, body, hash: hash(source),
    minutes: Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 230)),
    blocks: splitBlocks(body),
    // A doc asks to fill the page with `wide: true`, or with Obsidian's `cssclasses: wide`.
    wide: /^(?:wide:\s*true|cssclasses:(?:.*|(?:\n\s*-.*)*?\n\s*-\s*.*)\bwide\b.*)$/im.test(front),
  };
}

const IMAGE = /!\[([^\]]*)\]\(<?([^)>]+?)>?(?:\s+"[^"]*")?\)/g;

// A run of text as its paragraphs and list items, each with what is indented under it, since the
// page sets the space between pieces and Herdr's own gaps are too tight to read by. HTML and link
// definitions need the text around them, so those stay together.
const ITEM = /^( {0,3})(?:[-*+]|(\d+)[.)])[ \t]/;
// Which kind of list a piece is an item of, so two items of one list can be told from two lists.
export const listOf = (text) => { const item = ITEM.exec(text); return item && (item[2] ? "numbers" : "bullets"); };
function paragraphs(text) {
  if (/^(?:<[a-z!/]|\[[^\]]+\]:)/im.test(text)) return [text];
  const out = [];
  let list = null, next = 0, edge = 0;
  for (const part of text.split(/\n(?:[ \t]*\n)+(?=\S)/)) {
    for (const [index, line] of part.split("\n").entries()) {
      const item = ITEM.exec(line), number = Number(item?.[2]);
      // One set further in than the list's last item belongs to that item.
      const kind = list && item?.[1].length > edge ? null : listOf(line);
      // Inside a paragraph, a bullet or a 1 starts a list, and any other number is a word.
      const starts = kind && (index === 0 || list || !item[2] || number === 1);
      if (!starts) {
        if (index === 0) { out.push(line); list = null; } else out[out.length - 1] += `\n${line}`;
        continue;
      }
      // An item alone shows the number it was written with, so a list whose numbers don't count
      // up, like one that writes 1 on every item, stays whole for Herdr to number.
      if (kind === "numbers" && list === "numbers" && number !== next) { out[out.length - 1] += `${index ? "\n" : "\n\n"}${line}`; next = NaN; continue; }
      out.push(line);
      list = kind; next = number + 1; edge = item[1].length;
    }
  }
  return out.map((piece) => piece.trimEnd());
}

// The doc in pieces the page can lay out on its own: headings (so the outline can jump to
// them), tables (one of many columns goes past the text), code, images (which markdown text can't draw), and
// the text between them. A piece's text is the doc's own, so a changed line can be found in it.
export function splitBlocks(body) {
  const blocks = [];
  let buf = [], kind = "text", fence = null;
  const push = () => {
    const text = buf.join("\n").replace(/^(?:[ \t]*\n)+/, "").trimEnd();
    if (text && kind === "text") for (const part of paragraphs(text)) blocks.push({ kind, text: part });
    else if (text) blocks.push({ kind, text });
    buf = []; kind = "text";
  };
  for (const line of body.split("\n")) {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      buf.push(line);
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) { fence = null; push(); }
      continue;
    }
    if (mark) { push(); kind = "code"; fence = mark; buf.push(line); continue; }
    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (heading) { push(); blocks.push({ kind: heading[1].length <= 2 ? "h2" : "h3", text: plain(heading[2]), line }); continue; }
    if (line.startsWith("|")) { if (kind !== "table") { push(); kind = "table"; } buf.push(line); continue; }
    if (kind === "table") push();
    // Code spans are blanked at the same length, so an image written as an example stays text.
    const images = [...line.replace(/`[^`]*`/g, (s) => " ".repeat(s.length)).matchAll(IMAGE)];
    if (!images.length) { buf.push(line); continue; }
    let from = 0;
    for (const m of images) {
      const before = line.slice(from, m.index).trim();
      if (before) buf.push(before);
      push();
      blocks.push({ kind: "image", alt: m[1], src: m[2].trim(), text: m[0] });
      from = m.index + m[0].length;
    }
    if (line.slice(from).trim()) buf.push(line.slice(from).trim());
  }
  push();
  return blocks;
}

// A table too dense for the text's column, which the page draws wider.
export const manyColumns = (block) => block.kind === "table" && block.text.split("\n", 1)[0].replace(/\\\|/g, "").split("|").length - 2 >= 6;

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
  const drop = new Map(), open = [];
  for (const m of marks) {
    const { run, tick, kept } = m.groups;
    if (!run) { if (!tick && !kept && !/^!?\[$|^\]\(/.test(m[0])) open.length = 0; continue; }
    const before = source[m.index - 1] ?? " ", after = source[m.index + run.length] ?? " ";
    const left = !BLANK.test(after) && (!SIGN.test(after) || BLANK.test(before) || SIGN.test(before));
    const right = !BLANK.test(before) && (!SIGN.test(before) || BLANK.test(after) || SIGN.test(after));
    const word = run[0] === "_", it = { kind: run[0], rest: run.length, front: 0, back: 0 };
    drop.set(m.index, it);
    if (right && (!word || !left || SIGN.test(after))) {
      for (let at; it.rest && (at = open.findLastIndex((o) => o.kind === it.kind)) >= 0;) {
        const from = open[at], n = Math.min(from.rest, it.rest);
        from.rest -= n; from.back += n; it.rest -= n; it.front += n;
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
  let text = "", spaced = false;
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
    const first = source.indexOf("\n") + 1, last = source.lastIndexOf("\n");
    add(first || source.length, FENCE.test(source.slice(last + 1)) && last >= first ? last : source.length);
  } else if (kind !== "text" && kind !== "table") add(0, source.length);
  else {
    let from = 0;
    const marks = [...source.matchAll(new RegExp(kind === "table" ? `${MARKS}|\\|` : MARKS, "gm"))], paired = pairs(source, marks);
    for (const m of marks) {
      add(from, m.index);
      const { tick, code, kept } = m.groups, end = m.index + m[0].length;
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
// letter typed searches them all again.
const searched = new WeakMap();
function partsOf(doc) {
  if (searched.has(doc)) return searched.get(doc);
  const parts = [{ piece: 0, in: "title", text: doc.title, kind: "plain" }];
  if (doc.verdict?.text) parts.push({ piece: 0, in: "verdict", text: doc.verdict.text, kind: "text" });
  doc.blocks.forEach((b, i) => { if (b.kind !== "image") parts.push({ piece: i + 1, in: "block", text: b.text, kind: b.kind }); });
  for (const part of parts) part.shown = shown(part.text, part.kind);
  searched.set(doc, parts);
  return parts;
}

// Every place the words are on the page, top to bottom, any case: `piece` is 0 for the header
// and a block's index plus one, and `from` and `to` are in that text's own source.
export function findIn(doc, words) {
  const want = blanksAsOne(words).split("").map(lower).join("");
  if (!want) return [];
  return partsOf(doc).flatMap((part) => {
    const { text, at } = part.shown, hits = [];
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
  const line = (h) => { const start = h.text.lastIndexOf("\n", h.from - 1) + 1, end = h.text.indexOf("\n", h.from); return [h.in, h.from - start, h.text.slice(start, end < 0 ? undefined : end)].join("|"); };
  const nearest = (list, far) => list.reduce((best, i) => (best < 0 || far(i) < far(best) ? i : best), -1);
  const was = old[at], read = line(was), all = hits.map((_h, i) => i);
  const same = all.filter((i) => line(hits[i]) === read), twins = old.map((_h, i) => i).filter((i) => line(old[i]) === read);
  if (same.length === twins.length) return same[twins.indexOf(at)];
  if (same.length) return nearest(same, (i) => Math.abs(i - at));
  if (hits.length === old.length) return at;
  return Math.max(0, nearest(all, (i) => Math.abs(hits[i].piece - was.piece) * 1e6 + Math.abs(hits[i].from - was.from)));
}

// Plain words as Markdown that draws them unchanged.
export const literal = (s) => s.replace(/[!-/:-@[-`{-~]/g, "\\$&");

// About how far down its block an offset is drawn, from 0 to 1. A row of code or a table is
// one line each; text wraps, so its paragraphs and list items count by their length.
const LINE = 80;
export function shareAbove(block, offset) {
  const before = block.text.slice(0, offset).split("\n").length - 1, lines = block.text.split("\n");
  if (block.kind === "code") return (Math.max(0, before - 1) + 0.5) / Math.max(1, lines.length - 2);
  if (block.kind === "table") return (Math.max(0, before - (before > 1 ? 1 : 0)) + 0.5) / Math.max(1, lines.length - 1);
  let above = 0, total = 0, chars = 0, start = 0, hit = 0;
  const rows = () => Math.ceil(chars / LINE);
  for (const line of lines) {
    const blank = !line.trim();
    if (blank || /^\s*(?:[-*+]|\d+[.)])\s/.test(line)) { total += rows() + (blank ? 0.5 : 0); chars = 0; }
    if (offset >= start && offset <= start + line.length) { above = total; hit = Math.floor((chars + offset - start) / LINE) + 0.5; }
    if (!blank) chars += line.length + 1;
    start += line.length + 1;
  }
  return Math.min(1, (above + hit) / Math.max(1, total + rows()));
}

// Each line as a short key, so what was last read can be kept without keeping the text.
export const lineKeys = (body) => [...new Set(body.split("\n").map((l) => l.trim()).filter(Boolean).map(hash))].join(" ");

// With more than this share of a doc's text new, marking it all says nothing about where to look.
// Of 22 times a doc in the plans folder was saved again after a break, 19 changed 6 to 52% of the
// text and 3 were rewrites, at 77 to 98%. This sits in the gap between them.
const REWRITTEN = 2 / 3;

// The lines that weren't there when `before` was taken, how many runs of them there are, and
// whether they're most of the text, by length, since a paragraph is one line and so is a list item.
export function changedLines(body, before) {
  const lines = new Set();
  if (before == null) return { lines, parts: 0, rewritten: false };
  const known = new Set(before.split(" "));
  let parts = 0, run = false, all = 0, changed = 0;
  for (const line of body.split("\n").map((l) => l.trim())) {
    if (!line) continue;
    const fresh = !known.has(hash(line));
    all += line.length;
    if (fresh) { lines.add(line); changed += line.length; }
    if (fresh && !run) parts++;
    run = fresh;
  }
  return { lines, parts, rewritten: changed > all * REWRITTEN };
}

// The report HQ's script files when a worker ends: report-<name>.md, titled "Report: <name>".
export const isReport = (doc) => /(?:^|\/)report-[^/]+\.md$/.test(doc.key) && doc.title.startsWith("Report: ");

// `state` is { since, seen: { key: hash last read, or null once marked unread by hand }, opened: { key: true }, done: { key: verdict marked done } }.
// One marked read from the list and never opened is new again when it's saved, not changed.
// A worker's report counts as read until it's opened, since HQ already passed on what it says.
export function statusOf(doc, state) {
  const seen = state.seen[doc.key];
  if (seen === null) return "unread";
  if (isReport(doc) && !state.opened[doc.key]) return "read";
  if (seen !== undefined) return seen === doc.hash ? "read" : state.opened[doc.key] ? "changed" : "new";
  return doc.at > state.since ? "new" : "read";
}

export const needsYou = (doc, state) => doc.verdict?.kind === "needs" && state.done[doc.key] !== doc.verdict.text;

export function groupDocs(docs, state) {
  const groups = { needs: [], updated: [], rest: [] };
  for (const d of [...docs].sort((a, b) => b.at - a.at)) {
    groups[needsYou(d, state) ? "needs" : statusOf(d, state) === "read" ? "rest" : "updated"].push(d);
  }
  return groups;
}

// Every doc as the list's last part shows it, newest first: a task's folder with all its docs in
// one row, and a doc with no other beside it as its own. A folder named with a session's id
// isn't a task's, so its docs stand alone too.
export function byTask(docs) {
  const folders = Map.groupBy([...docs].sort((a, b) => b.at - a.at), (doc) => (taskName(doc) ? doc.path.slice(0, doc.path.lastIndexOf("/")) : doc.path));
  return [...folders].map(([path, inside]) => (inside.length > 1 ? { folder: path, name: inside[0].task, docs: inside, at: inside[0].at } : { folder: null, docs: inside, at: inside[0].at }));
}

// A task's name as the list shows it, or null for a folder a program named with a session's id.
export const taskName = (doc) => (doc.task && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.test(doc.task) ? doc.task : null);

export function brief(text, max = 150) {
  if (text.length <= max) return text;
  const head = text.slice(0, max + 1), stop = [...head.matchAll(/[.!?](?=\s)/g)].at(-1);
  if (stop) return head.slice(0, stop.index + 1);
  return `${head.slice(0, Math.max(head.lastIndexOf(" "), 1)).replace(/[\s,;:]+$/, "")}…`;
}

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (at, now) => Math.round((midnight(new Date(now)) - midnight(new Date(at))) / 86400000);

// Docs under the day they were saved, as [name, docs] for each name that has any, keeping their order.
const SPANS = [["Today", 0], ["Yesterday", 1], ["Last 7 days", 7], ["Last 30 days", 30], ["Older", Infinity]];
export function byDay(docs, now = Date.now()) {
  const named = docs.map((doc) => [SPANS.find(([, days]) => daysAgo(doc.at, now) <= days)[0], doc]);
  return SPANS.map(([name]) => [name, named.filter((n) => n[0] === name).map((n) => n[1])]).filter(([, of]) => of.length);
}

// Every way a person would write the day a doc was saved.
function dayWords(at, now) {
  const d = new Date(at), days = daysAgo(at, now), [month, date, year] = [d.getMonth(), d.getDate(), d.getFullYear()], two = (n) => String(n).padStart(2, "0");
  return `${MONTHS[month]} ${date} ${LONG_DAYS[d.getDay()]} ${month + 1}/${date} ${year}-${two(month + 1)}-${two(date)} ${days <= 0 ? "today" : days === 1 ? "yesterday" : ""}`.toLowerCase();
}

// The docs that hold every word of `query`, in the title, the file name, its folder, the verdict, the day,
// the status or the text, best first and then newest. One found by its text brings the line.
// It runs on every draw, over every doc, and Herdr stops a draw that takes too long, so it reads
// the source as it is and leaves findIn to the doc that gets opened.
const lowered = new WeakMap();
export function searchDocs(docs, query, state, now = Date.now()) {
  const words = query.toLowerCase().split(/\s+/).map((w) => w.replace(/^[,.;:!?()"']+|[,.;:!?()"']+$/g, "")).filter(Boolean);
  if (!words.length) return [];
  return docs.map((doc) => {
    if (!lowered.has(doc)) lowered.set(doc, doc.body.toLowerCase());
    const { verdict } = doc, title = doc.title.toLowerCase(), body = lowered.get(doc), status = statusOf(doc, state);
    const about = [doc.path.slice(doc.path.lastIndexOf("/") + 1), doc.task, verdict?.text, verdict?.kind !== "needs" && verdict?.label, needsYou(doc, state) && "needs you", status !== "read" && `unread ${status}`, dayWords(doc.at, now)]
      .filter(Boolean).join(" ").toLowerCase();
    const scores = words.map((w) => (has(title, w) ? 8 : has(about, w) ? 4 : body.includes(w) ? 1 : 0)), weakest = Math.min(...scores);
    if (!weakest) return null;
    const asked = words.join(" "), inText = weakest === 1;
    // The weakest word counts most, so "dec 2" finds December 2 before a title with "December" in it.
    const score = weakest * 2 + scores.reduce((a, b) => a + b, 0) / words.length + (title.includes(asked) ? 8 : body.includes(asked) ? 1 : 0);
    return { doc, score, inText, place: inText ? placeOf(doc.body, body, [asked, words[scores.indexOf(1)]]) : null };
  }).filter(Boolean).sort((a, b) => b.score - a.score || b.doc.at - a.doc.at);
}

// Whether `text` holds `word`, with a number matched whole: 2 isn't in 12 or 2026.
function has(text, word) {
  const digit = (c) => c >= "0" && c <= "9";
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (!(digit(word[0]) && digit(text[i - 1])) && !(digit(word.at(-1)) && digit(text[i + word.length]))) return true;
  }
  return false;
}

// The line that shows the first of `words` the page really shows, starting a few words before
// it. One inside a link's address is passed over.
function placeOf(body, low, words) {
  for (const word of words) {
    for (let at = low.indexOf(word), tries = 0; at >= 0 && tries < 5; at = low.indexOf(word, at + 1), tries++) {
      const top = body.lastIndexOf("\n", at - 1) + 1, end = body.indexOf("\n", at), space = at - top > 40 ? body.indexOf(" ", at - 40) : -1;
      const start = space >= 0 && space < at ? space + 1 : at - top > 40 ? at : top;
      const line = plain(body.slice(start, Math.min(end < 0 ? body.length : end, start + 300)).replace(/^\s*(?:#+|[-*+]|\d+[.)]|>|\|)\s+/, ""));
      if (line.toLowerCase().includes(word)) return `${start > top ? "…" : ""}${line}`;
    }
  }
  return null;
}

export function when(at, now = Date.now()) {
  const d = new Date(at), n = new Date(now), hour = d.getHours();
  const time = `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
  const days = daysAgo(at, now);
  if (days <= 0) return time;
  if (days === 1) return `Yesterday ${time}`;
  if (days < 7) return `${DAYS[d.getDay()]} ${time}`;
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}${d.getFullYear() === n.getFullYear() ? "" : `, ${d.getFullYear()}`}`;
}

// One "<ms since the epoch> <bytes> <path>" line per file.
export const parseListing = (out) => out.split(/\r?\n/).map((l) => /^(\d+) (\d+) (.+\.md)$/i.exec(l)).filter(Boolean)
  .map((m) => ({ at: Number(m[1]), size: Number(m[2]), path: m[3].replace(/\\/g, "/") }));

// A link or image source as a full path, from the folder of the doc that holds it; null for
// anything with a web address or that isn't a path.
export function resolvePath(target, from) {
  let t = target.replace(/^file:\/\/\/?(?=[a-z]:)/i, "").replace(/^file:\/\//i, "");
  if (/^[a-z][a-z0-9+.-]+:/i.test(t)) return null;
  try { t = decodeURIComponent(t); } catch { /* a literal % in a name */ }
  t = t.replace(/\\/g, "/");
  const parts = (/^([a-z]:)?\//i.test(t) ? t : `${from.slice(0, from.lastIndexOf("/"))}/${t}`).split("/"), out = [];
  for (const p of parts) {
    if (p === "..") { if (out.length > 1) out.pop(); }
    else if (p !== ".") out.push(p);
  }
  return out.join("/");
}

// The heading a link that starts with a hash sign names, by GitHub's rule, or -1.
export function sectionAt(blocks, link) {
  let want = link.slice(1);
  try { want = decodeURIComponent(want); } catch { /* a literal % */ }
  return blocks.findIndex((b) => (b.kind === "h2" || b.kind === "h3") && b.text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-") === want.toLowerCase());
}

const same = (a, b) => (/^[a-z]:/i.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b);

// The known doc a link points at, or null.
export function docLink(url, from, known) {
  const path = resolvePath(url.replace(/#.*$/, ""), from);
  return (path && known.find((k) => same(k, path))) ?? null;
}

// An image's size in pixels from the start of its file, or null for a kind it can't read.
// Herdr gives an image no height until it has decoded it, so the page reserves the space.
export function imageSize(b) {
  const ascii = (at, n) => String.fromCharCode(...b.slice(at, at + n));
  const be = (at) => b[at] * 256 + b[at + 1], le = (at) => b[at] + b[at + 1] * 256;
  const size = (width, height) => (width > 0 && height > 0 ? { width, height } : null);
  if (ascii(1, 3) === "PNG") return size(be(16) * 65536 + be(18), be(20) * 65536 + be(22));
  if (ascii(0, 3) === "GIF") return size(le(6), le(8));
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const kind = ascii(12, 4);
    if (kind === "VP8X") return size(1 + le(24) + b[26] * 65536, 1 + le(27) + b[29] * 65536);
    if (kind === "VP8 ") return size(le(26) & 0x3fff, le(28) & 0x3fff);
    if (kind === "VP8L") return size(1 + (le(21) & 0x3fff), 1 + (b[22] >> 6) + b[23] * 4 + (b[24] & 15) * 1024);
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: step over its segments to the frame header, any of C0 to CF but the three that aren't one.
    for (let at = 2; at + 8 < b.length && b[at] === 0xff; at += 2 + be(at + 2)) {
      const mark = b[at + 1];
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return size(be(at + 7), be(at + 5));
    }
  }
  return null;
}
