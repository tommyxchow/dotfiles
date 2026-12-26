// What a piece of a doc says on the page, apart from how it's written: each line with its bullet, number or box, and the words as they show,
// each with where it stands in the Markdown. Two versions are compared by these, so bold alone is no change and no sign of Markdown is ever
// taken for a word. No host calls.

import { readRuns } from "./shared/word-boxes.js";

const WORD = "(?:(?<![\\p{L}\\p{N}])[-−+](?=[$€£]?\\p{N}))?[$€£]?[\\p{L}\\p{N}]+(?:['’.,:/_-][\\p{L}\\p{N}]+)*%?",
  // An address, a word with what holds it together, like "don't", "1,200", "12/24", "$65" or "-5%", any space, and any other sign.
  WORDS = new RegExp(
    `https?:\\/\\/[^\\s<>]*[^\\s<>.,:;!?'")\\]*_]|[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+|${WORD}|\\s+|[^\\s]`,
    "gu",
  ),
  // In code a sign is as long as it goes, like "!==".
  IN_CODE = new RegExp(`${WORD}|\\s+|[=!<>&|+*/%^~-]+|[^\\s]`, "gu");
// One sign is a word of its own in Japanese and Chinese, which have no spaces, and so is an emoji with all that's joined to it.
const MORE = /[\u2e80-\u9fff\u{1f000}-\u{1faff}\u200d]/u,
  EACH = new RegExp(
    `(?:\\p{RI}{2}|\\p{Extended_Pictographic}[\\ufe0f\\u{1f3fb}-\\u{1f3ff}]*(?:\\u200d\\p{Extended_Pictographic}[\\ufe0f\\u{1f3fb}-\\u{1f3ff}]*)*)|[\\p{scx=Hani}\\p{scx=Hira}\\p{scx=Kana}]|${WORDS.source}`,
    "gu",
  );
const ITEM = /^([ \t]*)(?:([-*+])|(\d{1,9})([.)]))(?:[ \t]+(?:\[([ xX])\](?=[ \t]))?[ \t]*|$)/,
  QUOTE = /^ {0,3}(?:>[ \t]?)+/,
  TAG = /<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/gi,
  ADDRESS = /<(https?:\/\/[^\s<>]+|[\w.+-]+@[\w.-]+)>/g, // One in signs of its own, which don't show.
  NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const ESCAPED = /[!-/:-@[-`{-~]/;
const sameMark = (word) => word.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

// Its lines: an item's own and one for each under it, and else all of it as one. Each has where it starts (`at`), its `lead` as it's written,
// how deep it's set in, its `mark` ("-", "1" or null), whether its box is ticked (null with none), and its words from `from` on, as they're
// written, with `src` for where each letter is.
function rowsOf(text, isCell) {
  const rows = [],
    isQuote = !isCell && QUOTE.test(text);
  let isList = isCell ? false : null,
    at = 0;
  for (const whole of text.split("\n")) {
    const quote = isQuote ? (QUOTE.exec(whole)?.[0].length ?? 0) : 0,
      line = whole.slice(quote),
      item = ITEM.exec(line);
    isList ??= Boolean(item);
    let last = rows.at(-1);
    const starts = !last || (isList && item) || (isQuote && !line.trim() && last.body);
    if (starts) {
      const lead = item && isList ? item[0] : "",
        box = lead && item[5] ? item[5] !== " " : null;
      last = {
        at,
        lead: whole.slice(0, quote) + lead,
        depth: lead ? item[1].replace(/\t/g, "    ").length : 0,
        mark: lead ? (item[2] ? "-" : "1") : null,
        number: lead && item[3] ? Number(item[3]) : null,
        box,
        body: "",
        src: [],
      };
      rows.push(last);
      const from = quote + lead.length;
      for (let i = from; i < whole.length; i++) last.src.push(at + i);
      last.body = whole.slice(from);
    } else {
      const inset = quote + /^[ \t]*/.exec(line)[0].length;
      last.body += `\n${whole.slice(inset)}`;
      last.src.push(at + quote - (quote ? 0 : 1));
      for (let i = inset; i < whole.length; i++) last.src.push(at + i);
    }
    at += whole.length + 1;
  }
  return rows;
}

// The letters of a line as they show, each { c, from, to, run }.
function lettersOf({ body, src }) {
  // What shows nowhere, though it's no mark of ours: a picture among the words says what's in its brackets, and an address loses its own.
  const runs = readRuns(body.replace(/!(?=\[)/g, "\v").replace(ADDRESS, "\v$1\v")),
    letters = [];
  for (const run of runs) {
    const { text, cuts, open } = run,
      isCode = open.endsWith("`"),
      tags = isCode || !text.includes("<") ? [] : [...text.matchAll(TAG)];
    let cut = 0;
    for (let i = 0; i < text.length; i++) {
      while (cuts[cut + 1] && cuts[cut + 1][0] <= i) cut++;
      const place = (k) => src[cuts[cut][1] + k - cuts[cut][0]] ?? src.at(-1) + 1;
      if (text[i] === "\v") continue;
      const tag = tags.find(({ index }) => index === i);
      if (tag) {
        if (/^<br/i.test(tag[0])) letters.push({ c: " ", from: place(i), to: place(i) + tag[0].length, run });
        i += tag[0].length - 1;
        continue;
      }
      const named = !isCode && text[i] === "&" ? /^&(amp|lt|gt|quot|nbsp);/.exec(text.slice(i, i + 7)) : null;
      if (named) {
        letters.push({ c: NAMED[named[1]], from: place(i), to: place(i) + named[0].length, run });
        i += named[0].length - 1;
        continue;
      }
      const skips = !isCode && text[i] === "\\" && ESCAPED.test(text[i + 1] ?? "") ? 1 : 0,
        from = place(i);
      i += skips;
      if (!isCode && text[i] === "\\" && text[i + 1] === "\n") continue; // A line that ends where it's told to.
      letters.push({ c: text[i], from, to: from + skips + 1, run });
    }
  }
  return letters;
}

// Those as words: { word, key, from, to, struck, code, strong, open, url }. `key` is what two of them are compared by.
function tokensIn(row) {
  const letters = lettersOf(row),
    said = letters.map(({ c }) => c).join(""),
    out = [];
  for (const { 0: word, index } of said.matchAll(MORE.test(said) ? EACH : WORDS)) {
    const first = letters[index],
      { open, url } = first.run,
      struck = open.includes("~~"),
      isSpace = !word.trim();
    out.push({
      word,
      key: isSpace ? " " : `${struck ? "~" : ""}${sameMark(word)}`,
      from: first.from,
      to: letters[index + word.length - 1].to,
      struck,
      code: open.endsWith("`"),
      strong: /\*\*|__/.test(open),
      open, // The marks it stands in, from the outermost.
      url: url === word ? null : url, // One written out is its own words.
    });
  }
  while (out.length && !out[0].word.trim()) out.shift();
  while (out.length && !out.at(-1).word.trim()) out.pop();
  return out;
}

const KEPT = 600,
  read = new Map();
// A piece's lines, each with its `words` and `said`, its words as one string. Read once.
export function shown(text) {
  let rows = read.get(text);
  if (!rows) {
    rows = rowsOf(text).map((row) => {
      const words = tokensIn(row);
      return {
        ...row,
        words,
        from: words[0]?.from ?? row.at + row.lead.length,
        to: words.at(-1)?.to ?? row.at + row.lead.length,
        said: saidBy(words),
        key: `${row.box ? "x " : ""}${words.map(({ key, url }) => (url ? `${key}<${url}>` : key)).join("")}`,
      };
    });
    read.set(text, rows);
    if (read.size > KEPT) read.delete(read.keys().next().value);
  }
  return rows;
}
export const saidBy = (words) =>
  words
    .map(({ word }) => word)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
// The words of a table's cell, where a dash is a dash.
export const cellWords = (text) => (text ? rowsOf(text, true).flatMap(tokensIn) : []);
// All that a piece says, on one line.
export const says = (text) =>
  shown(text)
    .map(({ said }) => said)
    .filter(Boolean)
    .join(" ");
// The words of code, which has no Markdown in it.
export function codeWords(text) {
  let at = 0;
  return (text.match(IN_CODE) ?? []).map((word) => ({
    word,
    key: word,
    from: at,
    to: (at += word.length),
    struck: false,
    code: true,
    strong: false,
    open: "",
    url: null,
  }));
}
