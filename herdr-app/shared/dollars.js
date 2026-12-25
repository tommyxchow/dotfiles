// Prices in Markdown, for Herdr, which takes what's between any two dollar signs for math and draws it as it's written: a line with two
// prices lost its links and its bold. So a dollar sign that isn't one of a formula's gets a backslash before it, which Herdr leaves out as it
// draws. Only what's handed to Herdr changes, and a place in the words is told from one in those (`to`, `from`). No host calls.
//
// What's a formula goes by Pandoc's rule and a little more: no space inside either sign, no letter or digit right around them, and a number
// first only where it has an exponent or a command in it. What's left alone is code, HTML and a bare address, where a backslash would show.

import { LONG, RAW_BLOCK, isRaw, outsideCode, overSpans } from "./markdown.js";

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
