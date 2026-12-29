// Prices in Markdown, for Herdr, which takes what's between any two dollar signs for math and draws it as it's written: a line with two
// prices lost its links and its bold. So a dollar sign that isn't one of a formula's gets a backslash before it, which Herdr leaves out as it
// draws. Only what's handed to Herdr changes, and a place in the words is told from one in those (`to`, `from`). No host calls.
//
// What's a formula goes by Pandoc's rule and a little more: no space inside either sign, no letter or digit right around them, and a number
// first only where it has an exponent or a command in it. What's left alone is code, HTML and a bare address, where a backslash would show.

import { LONG, RAW_BLOCK, codeSpans, isRaw, outsideCode, overSpans, rawAttribute } from "./markdown.js";

const hide = (s) => s.replace(/[^\n]/g, "\u0001");
const TAG = /<\/?[a-z!][^<>]*>/gi,
  ADDRESS = /(?<!\]\(<?)(?:https?:\/\/|www\.)(?:(?!\]\()[^\s<>])*/gi;
// As the words of a link an address is words like any other.
const hideAddress = (s, at, all) => (all.startsWith("](", at + s.length) ? s : hide(s));
// What starts a piece of its own without a blank line over it, so a backtick left open doesn't reach into it.
const STARTS = /^\s*(?:[-*+]\s|\d{1,9}[.)]\s|#{1,6}\s|[|>])/;
const FORMULA = /(?<![\\$\p{L}\p{N}])\$(?!\$)((?:[^$\\]|\\[^])+)\$(?![$\p{L}\p{N}])/gu,
  NOT_FIRST = /^[\s"'”’)\]*_.,;:!?/|-]/,
  NUMBER = /^\d(?!\w*[\\^])/,
  SUMS = /[\\^_=+<>]/, // One with a space in it has one of these too.
  MARKUP = /\]\(|\*\*|\u0001/;
const isFormula = (inside) =>
  !NOT_FIRST.test(inside) &&
  !/\s$/.test(inside) &&
  !NUMBER.test(inside) &&
  !MARKUP.test(inside) &&
  (!/\s/.test(inside) || SUMS.test(inside));
// One between double signs, in a line or on lines of its own.
const DOUBLE = /(?<![\\$\p{L}\p{N}])\$\$([^$]+)\$\$(?![$\p{L}\p{N}])/gu,
  BLOCK = /^\s*\$\$\s*$/;

// Where each dollar sign is that needs a backslash.
function pricesIn(text) {
  const lines = text.split("\n"),
    words = new Set(outsideCode(lines, null, true)),
    starts = [],
    out = [];
  for (let i = 0, at = 0; i < lines.length; at += lines[i++].length + 1) starts.push(at);
  const reads = (i) => words.has(i) && lines[i].trim() && lines[i].length < LONG;
  for (let from = 0, to; from < lines.length; from = to) {
    to = from + 1;
    if (!reads(from)) continue;
    if (BLOCK.test(lines[from])) {
      const end = lines.findIndex((line, i) => i > from && BLOCK.test(line));
      if (end > 0) {
        to = end + 1;
        continue;
      }
    }
    if (isRaw(lines[from])) {
      while (to < lines.length && lines[to].trim()) to++; // Markdown isn't read in it.
      continue;
    }
    while (
      to < lines.length &&
      reads(to) &&
      !STARTS.test(lines[to]) &&
      !BLOCK.test(lines[to]) &&
      !RAW_BLOCK.test(lines[to])
    )
      to++;
    const seen = overSpans(lines.slice(from, to).join("\n"), hide).replace(TAG, hide).replace(ADDRESS, hideAddress);
    const formulas = new Set();
    for (const { 0: all, 1: inside, index } of seen.matchAll(DOUBLE))
      if (SUMS.test(inside) && !MARKUP.test(inside))
        for (const at of [0, 1, all.length - 2, all.length - 1]) formulas.add(index + at);
    FORMULA.lastIndex = 0;
    for (let found; (found = FORMULA.exec(seen));) {
      const end = found.index + found[0].length - 1;
      if (isFormula(found[1])) formulas.add(found.index).add(end);
      else FORMULA.lastIndex = found.index + 1; // The sign that ends this one can open the next.
    }
    for (const { 0: marks, index } of seen.matchAll(/\\[^]|\$/g))
      if (marks === "$" && !formulas.has(index)) out.push(starts[from] + index);
  }
  return out;
}

const KEPT = 400,
  kept = new Map(),
  same = (at) => at;
// The words as Herdr should get them, with `to` for where a place in the words is in those and `from` for the way back.
export function dollars(words) {
  if (!words || words.indexOf("$") === words.lastIndexOf("$")) return { text: words, to: same, from: same };
  let known = kept.get(words);
  if (!known) {
    const at = pricesIn(words);
    let text = "",
      last = 0;
    for (const i of at) {
      text += `${words.slice(last, i)}\\`;
      last = i;
    }
    known = {
      text: text + words.slice(last),
      to: (place) => place + at.filter((i) => i < place).length,
      from: (place) => place - at.filter((i, n) => i + n < place).length,
    };
    kept.set(words, known);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  }
  return known;
}

// Code spans can cross lines but not paragraphs. A blank line in a list
// ends one paragraph, not the item. A raw table ends at its next blank line.
function codeIn(text) {
  const lines = text.split("\n"),
    outside = new Set(outsideCode(lines, null, true)),
    spans = [];
  let at = 0,
    start = -1,
    raw = false;
  const finish = () => {
    if (start < 0) return;
    for (const [from, to] of codeSpans(text.slice(start, at))) spans.push([start + from, start + to]);
    start = -1;
  };
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) {
      finish();
      raw = false;
    } else if (!outside.has(i)) {
      finish();
      if (!raw) spans.push([at, at + line.length]);
    } else if (RAW_BLOCK.test(line)) {
      finish();
      raw = true;
    } else if (!raw) {
      if (STARTS.test(line)) finish();
      if (start < 0) start = at;
    }
    at += line.length + 1;
  }
  finish();
  return spans;
}

// Only an anchor can keep attributes. Rebuild it from its destination and
// target, even in a raw HTML table. Keep the original entity escaping.
const FORMATTING =
  /<(\/?)(a|b|i|u|em|strong|s|del|ins|small|sub|sup|code|pre|kbd|p|div|span|blockquote|details|summary|table|thead|tbody|tfoot|tr|td|th|ul|ol|li|h[1-6]|br|hr)(?=[\s/>])((?:[^<>"']|"[^"]*"|'[^']*')*)>/iy;
const PASSIVE = /<(?:!----|https?:\/\/[^<>\s]+)>/iy;
function anchor(attributes) {
  // Herdr reads the HTML again. An entity can become a literal bracket on
  // the first read, so keep brackets URL-encoded through both.
  const to = rawAttribute(attributes, "href")
    .replace(/<|&(?:lt(?:;|(?![a-z0-9=]))|#(?:0*60(?!\d)|x0*3c(?![\da-f]));?)/gi, "%3C")
    .replace(/>|&(?:gt(?:;|(?![a-z0-9=]))|#(?:0*62(?!\d)|x0*3e(?![\da-f]));?)/gi, "%3E");
  if (!to || !/^(?:https?:\/\/|mailto:|[^:&\\\x00-\x1f]*(?:[/?#]|$))/i.test(to)) return "<a>";
  const href = to.replaceAll('"', "&quot;").replaceAll("![", "&#33;["),
    target = rawAttribute(attributes, "target");
  return `<a href="${href}"${/^[\w.-]+$/.test(target) ? ` target="${target}"` : ""}>`;
}
const DESTINATION = { "<": "", ">": "", " ": "%20", "(": "%28", ")": "%29" };
// The last step before TextView, also for measurements. pageOf can turn a
// picture it understands into a link or a separate piece. Neither that nor
// splitting, folding or weaving old words into a page is a privacy boundary.
export function forHerdr(words) {
  const drawn = dollars(words),
    { text } = drawn;
  if (!text || (!text.includes("<") && !text.includes("!["))) return drawn;
  const spans = codeIn(text),
    changes = [];
  let span = 0,
    safe = "",
    last = 0;
  const change = (at, put, length = 1, code = false) => {
    safe += text.slice(last, at);
    changes.push({ at, start: safe.length, length, size: put.length, code });
    safe += put;
    last = at + length;
  };
  for (const { 0: mark, index: at } of text.matchAll(/(?<=\]\()<[^<>\r\n!`\\]*>(?=\)|\s+["'(])|<|!(?=\[)/g)) {
    if (at < last) continue;
    while (span < spans.length && at >= spans[span][1]) span++;
    const code = span < spans.length && at >= spans[span][0];
    let before = at;
    while (text[before - 1] === "\\") before--;
    // In code or after an escaping backslash an entity would show literally.
    // Break the opener there too, even if the host sees a different boundary.
    if (code || (at - before) % 2) {
      change(at, mark[0] + "\u2060", 1, true);
      continue;
    }
    // An angle-quoted destination may look exactly like a tag. Write it
    // without the brackets, with spaces encoded, so the link still works.
    if (mark.length > 1) {
      for (const { 0: c, index: i } of mark.matchAll(/[<> ()]/g)) change(at + i, DESTINATION[c]);
      continue;
    }
    if (mark === "<") {
      PASSIVE.lastIndex = at;
      if (PASSIVE.test(text)) continue;
      FORMATTING.lastIndex = at;
      const tag = FORMATTING.exec(text);
      if (tag) {
        const [whole, slash, name, attrs] = tag;
        const put = !slash && name.toLowerCase() === "a" ? anchor(attrs) : `<${slash}${name}>`;
        if (put !== whole) change(at, put, whole.length);
        continue;
      }
    }
    change(at, mark === "<" ? "&lt;" : "&#33;");
  }
  if (!changes.length) return drawn;
  safe += text.slice(last);
  return {
    text: safe,
    to(place) {
      const at = drawn.to(place);
      let mapped = at;
      for (const c of changes) {
        if (at < c.at) break;
        if (at < c.at + c.length) return c.start + Math.min(at - c.at, c.size);
        mapped += c.size - c.length;
      }
      return mapped;
    },
    from(place) {
      let mapped = place;
      for (const c of changes) {
        if (place < c.start) break;
        if (place < c.start + c.size) return drawn.from(c.at + Math.min(place - c.start, c.length));
        mapped += c.length - c.size;
      }
      return drawn.from(mapped);
    },
    selected(found) {
      if (!found.text.includes("\u2060")) return found.text;
      // Selection omits Markdown delimiters. Count joiners in order so one
      // written by the author survives even when the positions differ.
      const inserted = new Set(changes.filter((c) => c.code).map((c) => c.start + 1));
      let at = found.range.start;
      return found.text.replace(/\u2060/g, (c) => {
        const next = safe.indexOf(c, at);
        at = next + 1;
        return inserted.has(next) ? "" : c;
      });
    },
  };
}
