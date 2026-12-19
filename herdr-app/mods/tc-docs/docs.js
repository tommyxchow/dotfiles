// What a doc says and how it reads: its title, verdict and blocks, what changed since it was
// last read, and where it goes on the Docs page. No host calls, so Node tests it directly.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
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

// The doc in pieces the page can lay out on its own: headings (so the outline can jump to
// them), tables (drawn wider than prose), code, images (which markdown text can't draw), and
// the text between them. A piece's text is the doc's own, so a changed line can be found in it.
export function splitBlocks(body) {
  const blocks = [];
  let buf = [], kind = "text", fence = null;
  const push = () => {
    const text = buf.join("\n").replace(/^(?:[ \t]*\n)+/, "").trimEnd();
    if (text) blocks.push({ kind, text });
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

// Each line as a short key, so what was last read can be kept without keeping the text.
export const lineKeys = (body) => [...new Set(body.split("\n").map((l) => l.trim()).filter(Boolean).map(hash))].join(" ");

// The lines that weren't there when `before` was taken, and how many runs of them there are.
export function changedLines(body, before) {
  const lines = new Set();
  if (before == null) return { lines, parts: 0 };
  const known = new Set(before.split(" "));
  let parts = 0, run = false;
  for (const line of body.split("\n").map((l) => l.trim())) {
    if (!line) continue;
    const fresh = !known.has(hash(line));
    if (fresh) lines.add(line);
    if (fresh && !run) parts++;
    run = fresh;
  }
  return { lines, parts };
}

// `state` is { since, seen: { key: hash last read }, done: { key: verdict marked done } }.
export function statusOf(doc, state) {
  const seen = state.seen[doc.key];
  if (seen !== undefined) return seen === doc.hash ? "read" : "changed";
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

export function brief(text, max = 150) {
  if (text.length <= max) return text;
  const head = text.slice(0, max + 1), stop = [...head.matchAll(/[.!?](?=\s)/g)].at(-1);
  if (stop) return head.slice(0, stop.index + 1);
  return `${head.slice(0, Math.max(head.lastIndexOf(" "), 1)).replace(/[\s,;:]+$/, "")}…`;
}

export function when(at, now = Date.now()) {
  const d = new Date(at), n = new Date(now), hour = d.getHours();
  const time = `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
  const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(n) - midnight(d)) / 86400000);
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
