// Markdown as the pieces a page draws, for every mod that shows it (page.js draws them). No host
// calls, so Node tests it directly.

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

// Plain words as Markdown that draws them unchanged.
export const literal = (s) => s.replace(/[!-/:-@[-`{-~]/g, "\\$&");

export const FENCE = /^ {0,3}(`{3,}|~{3,})/;

// The header block some files open with, and the rest.
export function splitFront(text) {
  const all = String(text ?? "").replace(/\r/g, ""), front = /^\uFEFF?---\n[\s\S]*?\n---(?:\n|$)/.exec(all)?.[0] ?? "";
  return { front, source: all.slice(front.length) };
}

// The header block as a piece of two columns, or none. What is set further in under a name, like a
// list, goes in that name's one cell. `skip` is names only a page reads, like how wide to draw it.
export function frontBlock(front, skip = []) {
  const rows = [];
  for (const line of front.split("\n").slice(1)) {
    const named = /^([^\s:#-][^:]*):(?:\s+(.*))?$/.exec(line), last = rows.at(-1), more = line.trim();
    if (named) rows.push({ name: named[1].trim(), value: (named[2] ?? "").trim(), list: !named[2]?.trim() });
    else if (last && more && !/^(?:#|---$)/.test(more)) last.value += (last.value ? (last.list ? ", " : " ") : "") + more.replace(/^-\s+/, "");
  }
  const shown = rows.filter((row) => !skip.includes(row.name.toLowerCase()))
    .map(({ name, value }) => [name, value.replace(/^[>|][+-]?\s+/, "").replace(/^(["'])(.*)\1$/, "$2").replace(/^\[(.*)\]$/, "$1")]).filter(([, value]) => value);
  return shown.length ? [{ kind: "front", rows: shown, text: "" }] : [];
}

// Each line outside a code fence, as its index.
export function* outsideCode(lines) {
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const mark = FENCE.exec(lines[i])?.[1];
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) fence = fence ? null : mark;
    else if (!fence) yield i;
  }
}

// Any Markdown file as a page: its title when it opens with one, and its pieces. A picture on the
// web is a link with its words, since nothing is fetched just by opening a file, and one that is
// itself a link, like a README's badges, keeps the link.
const LINKED = /`[^`]*`|\[!\[([^\]]*)\]\(([^)]*)\)\]\(([^)]*)\)|!\[([^\]]*)\]\((https?:[^)]*)\)/gi;
export function pageOf(text) {
  const { front, source } = splitFront(text), lines = source.split("\n"), first = lines.findIndex((line) => line.trim());
  let title = null;
  for (const i of outsideCode(lines)) {
    if (i === first && /^# \S/.test(lines[i])) { title = plain(lines[i].slice(2).replace(/\s+#+\s*$/, "")); lines[i] = ""; }
    else if (lines[i].includes("![")) {
      lines[i] = lines[i].replace(LINKED, (all, alt, src, to, words, url) => url ? `[${words || "Image"}](${url})` : !to ? all : /^https?:/i.test(src) ? `[${alt || "Image"}](${to})` : `![${alt}](${src})`);
    }
  }
  const body = lines.join("\n");
  return { title, blocks: [...frontBlock(front), ...splitBlocks(body)], body, above: front.split("\n").length - 1 };
}

// The piece a line of the file is in, counted from 1, or -1 for the title. Pieces stand in the
// file's order, so each is looked for after the one before it.
export function pieceAt({ blocks, body, above }, line) {
  const lines = body.split("\n"), want = line - 1 - above, front = blocks[0]?.kind === "front" ? 0 : -1;
  let next = 0, found = front;
  for (const [i, block] of blocks.entries()) {
    if (i === front) continue;
    const own = (block.line ?? block.text).split("\n"), first = own[0].trim();
    let at = next;
    while (at < lines.length && !lines[at].includes(first)) at++;
    if (at === lines.length) continue;
    if (at > want) break;
    found = i; next = at + own.length - 1;
    if (lines[next]?.trim() === own.at(-1).trim()) next++; // Else a picture shares that line.
  }
  return found;
}

// What a section's link copies: enough for a person to know it and for a session to open it.
export const sectionLink = (title, section, path) => `${title}, section "${section}": ${path}`;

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
