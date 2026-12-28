// A piece with what it said before woven into its own Markdown: the old words crossed out right before the new ones, a line that's gone where it
// stood with its own bullet, and a table's old cells, rows and columns in the table. It's drawn as any other piece, so nothing here has to know
// where a letter lands. What was put in stands between two signs too thin to see, which is how a copy leaves it out again (`live`), and `to` says
// where a place in the piece is in the woven one. No host calls.

import { cellWords, shown } from "./shown.js";

export const EDGE = "\u200a"; // A mark before a comma only counts as one with a space before it, and this one is hardly any.
const JOIN = "\u2060"; // The same in a table, where a narrow column would break its line at any space. It has no width, and stands right at the words.
const SIGNS = /[\\`*_~[\]<&|]/g;
const escaped = (words) => words.replace(SIGNS, "\\$&");
const tick = (words) => (words.includes("`") ? `\`\` ${words} \`\`` : `\`${words}\``);

// Some words as they were written, for a place that's bold already or isn't.
function wordsOf(tokens, isBold) {
  const groups = [];
  for (const { word, code, strong } of tokens) {
    const last = groups.at(-1),
      its = { code, strong: strong && !isBold && !code };
    if (last && last.code === its.code && (last.strong === its.strong || !word.trim())) last.text += word;
    else groups.push({ ...its, text: word });
  }
  return groups
    .map(({ text, code, strong }) => {
      const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text.replace(/\s+/g, " "));
      if (!words) return before;
      const said = code ? tick(words) : escaped(words);
      return before + (strong ? `**${said}**` : said) + after;
    })
    .join("");
}
export const crossed = (words) => (words ? `~~${words}~~` : "");

// A line as it was written, crossed out: what makes its words bold, code or a link stays, so it keeps its shape.
export function crossedLine(body) {
  const inCode = /(`+)(?:[^`]|[^`][\s\S]*?[^`])\1(?!`)/g;
  let out = "",
    last = 0;
  const words = (part) =>
    part
      .replace(/~~/g, "")
      .replace(/!\[([^[\]]*)\]\([^()]*\)/g, "$1")
      .replace(/<(\u2060?(?:https?:\/\/[^\s<>]+|[\w.+-]+@[\w.\u2060-]+))>/g, "$1");
  for (const { 0: code, index } of body.matchAll(inCode)) {
    out += words(body.slice(last, index)) + code;
    last = index + code.length;
  }
  out += words(body.slice(last));
  return out
    .split(/(\n[ \t]*\n+)/)
    .map((part) => {
      const [, before, its, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
      return its ? before + crossed(its.replace(/(?: {2,}|\\)\n/g, "\n")) + after : part;
    })
    .join("");
}
// The same for words by themselves in a line or a cell, between two signs with no width, so they start right where the others do. Those stand at the
// first and the last letter, inside bold or a link: between "." and "**" one would leave the stars showing.
function signedLine(line) {
  const body = unsigned(line),
    words = cellWords(body);
  if (!words.length) return crossedLine(body);
  const [from, to] = [words[0].from, words.at(-1).to];
  return crossedLine(body.slice(0, from) + JOIN + body.slice(from, to) + JOIN + body.slice(to));
}
// One of a piece's lines as { lead, words }, crossed out. A paragraph of a quote past its first starts on the line under its lead, and each of its
// lines has the quote's sign, or it would stand outside.
function crossedRow({ lead, body, said }, asLine = crossedLine) {
  if (!said) return { lead, words: "" };
  const [, sign] = /^ {0,3}((?:>[ \t]?)+)$/.exec(lead) ?? [];
  if (!sign) return { lead, words: asLine(body) };
  const inside = `\n${sign.trimEnd()} `;
  return {
    lead: body.startsWith("\n") ? sign.trimEnd() + inside : lead,
    words: asLine(body.trimStart()).replaceAll("\n", inside),
  };
}
const SIGNED = /[\u200a\u2060]/;
// Old words that have such a sign of their own say the same without it, and it would be taken for one of ours.
const unsigned = (words) => words.replace(/\u200a/g, " ").replace(/\u2060/g, "");
// How far in an item's words stand, where a tab is as wide as `depth` has it. Its box is some of its words.
const widthOf = (lead) => lead.replace(/\[.\][ \t]*$/, "").replace(/\t/g, "    ").length;
// How far in each of some lines stands, right under `above`, the one over them that's there. With the line it was under gone, one can be too far
// in to be a list's at all, and Markdown would take it for code.
export function setIn(rows, above = null) {
  const over = above ? [{ was: above.depth, now: above.depth, words: widthOf(above.lead) }] : [];
  return rows.map(({ lead, depth, mark }) => {
    if (!mark) return lead;
    while (over.length && over.at(-1).was > depth) over.pop();
    const last = over.at(-1),
      isUnder = last && last.was < depth,
      fits = isUnder ? depth >= last.words && depth < last.words + 4 : Boolean(above) && !last,
      now = fits ? depth : isUnder ? last.words : (last?.now ?? 0),
      its = now === depth ? lead : " ".repeat(now) + lead.trimStart();
    if (last && !isUnder) over.pop();
    over.push({ was: depth, now, words: widthOf(its) });
    return its;
  });
}
// All of a piece that's gone, in the shape it had.
export const crossedText = (text) =>
  shown(text)
    .map((row) => crossedRow(row))
    .map(({ lead, words }) => lead + words)
    .join("\n");
export const crossedTable = (text) =>
  text
    .split("\n")
    .map((row, i) => (i === 1 ? row : `| ${cellsIn(row).map(crossedLine).join(" | ")} |`))
    .join("\n");
const cellsIn = (row) =>
  row
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

const sharedStart = (one, other) => {
  let n = 0;
  while (n < one.length && one[n] === other[n]) n++;
  // Half of "**" is no mark that both have.
  while (n && /[*_~]/.test(one[n - 1]) && (one[n] === one[n - 1] || other[n] === one[n - 1])) n--;
  return n;
};
// Where words can be put in before the word at `n` of a line, so no mark around one is broken: outside code and what's crossed out already,
// and on the outer side of a mark that opens right there.
const isShut = ({ code, struck }) => code || struck;
function spotAt(text, words, n, row) {
  let at = n;
  const same = (a, b) => a && b && a.open === b.open && isShut(a);
  while (at > 0 && at < words.length && same(words[at - 1], words[at])) at--;
  const prev = words[at - 1],
    next = words[at];
  if (!next) {
    // After the last word, and after what closes there.
    let to = prev ? prev.to : row.at + row.lead.length;
    if (isAddress(prev) && text[to] === ">") to++;
    if (prev) while (to < row.end && /[*_~`\])]/.test(text[to])) to = text[to] === "]" ? linkEnd(text, to) : to + 1;
    return { at: to, bold: false };
  }
  const start = isAddress(next) && text[next.from - 1] === "<" ? next.from - 1 : next.from,
    // Italics that open inside bold: "**" before it, "***" in it.
    isIn =
      prev?.open &&
      next.open.startsWith(prev.open) &&
      MARKS.exec(text.slice(0, start))[0] === next.open.slice(prev.open.length),
    both = isIn ? prev.open.length : prev ? sharedStart(prev.open, next.open) : 0,
    opens = next.open.slice(both),
    isThere = text.slice(start - opens.length, start) === opens;
  return {
    at: isThere ? start - opens.length : start,
    bold: isThere && /\*\*|__/.test(next.open.slice(0, both)),
  };
}
const MARKS = /[*_~]*$/;
// An address by itself, which can stand in "<" and ">".
const isAddress = (token) => /^https?:|^[\w.+-]+@/.test(token?.word ?? "");
const linkEnd = (text, at) => {
  const found = /^\]\((?:<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/.exec(text.slice(at));
  return at + (found?.[0].length ?? 1);
};

const lettersOf = (text) => text.replace(/[^\p{L}\p{N}]/gu, "");
// A woven piece, or null where the words out of its signs aren't those of the piece, since a copy of it would lose some or have old ones in it.
// It's shown as what it was over what it is then.
const LEADS = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+\[[ xX]\])?(?=[ \t])/gm,
  UNSEEN = /<!--[\s\S]*?-->|<\/?[a-z][a-z\d]*(?:\s[^<>]*)?\/?>|\]\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)/gi;
function sound(woven, text) {
  const said = (source) => lettersOf(source.replace(LEADS, "").replace(UNSEEN, "")),
    parts = woven.text.split(SIGNED);
  return parts.length % 2 && said(parts.map((part, i) => (i % 2 ? "" : part)).join("")) === said(text) ? woven : null;
}

// `puts` are { at, words, held }, with `held` where the old words are in each. Gives the text with them in it, where those are now, and where
// each place in the text went.
function putIn(text, puts) {
  const sorted = [...puts].sort((a, b) => a.at - b.at);
  let out = "",
    last = 0;
  const olds = [];
  for (const { at, words, held = [] } of sorted) {
    out += text.slice(last, at);
    for (const [from, to] of held) olds.push([from + out.length, to + out.length]);
    out += words;
    last = at;
  }
  out += text.slice(last);
  const by = (at, isEnd = false) =>
    sorted.reduce((sum, put) => (put.at < at || (!isEnd && put.at === at) ? sum + put.words.length : sum), at);
  return { text: out, olds, to: (at) => by(at), toEnd: (at) => by(at, true) };
}

// A piece of text with the old words of `parts` in it, or null with none of them to put in.
export function wovenText(text, parts) {
  // A whole item among a list's own would change the numbers under it.
  if (SIGNED.test(text) || parts.some(({ rows }) => rows?.some(({ mark, depth }) => mark && !depth))) return null;
  const rows = shown(text).map((row, i, all) => ({ ...row, end: all[i + 1] ? all[i + 1].at - 1 : text.length })),
    puts = [];
  for (const part of parts) {
    if (!part.was || part.advice) continue;
    if (part.rows) {
      // Under the last line there's no line of its own to stand before.
      const isLast = part.from >= text.length,
        held = [];
      let words = isLast ? "\n" : "";
      const leads = setIn(
          part.rows,
          rows.findLast(({ at }) => at < part.from),
        ),
        lines = part.rows.map((row, i) => crossedRow({ ...row, lead: leads[i] }, signedLine));
      for (const [i, { lead, words: its }] of lines.entries()) {
        if (i) words += "\n";
        const from = words.length + lead.length;
        words += lead + its;
        held.push([from + 2, words.length - 2]);
      }
      puts.push({ at: part.from, words: isLast ? words : `${words}\n`, held });
      continue;
    }
    const row = rows.findLast(({ at }) => at <= part.from),
      { words } = row,
      isLost = part.from === part.to || part.link,
      place = isLost
        ? words.findIndex(({ from }) => from >= part.to)
        : words.findIndex(({ from }) => from >= part.from),
      // Words that only went stand after the one before them, and so does an address after its link.
      n = place < 0 ? words.length : place,
      spot = spotAt(text, words, n, row),
      own = unsigned(part.old ? wordsOf(part.old, spot.bold) : escaped(part.was)),
      isFirst = n === 0,
      before =
        isLost && !isFirst && !/^[.,;:!?…)\]”’]/.test(part.was) && !/\s$/.test(text.slice(0, spot.at)) ? " " : "",
      after = !isLost || isFirst ? " " : "",
      said = crossed(own);
    if (!own.trim()) continue;
    puts.push({
      at: spot.at,
      words: EDGE + before + said + after + EDGE,
      held: [[1 + before.length + 2, 1 + before.length + said.length - 2]],
    });
  }
  return puts.length ? sound(putIn(text, puts), text) : null;
}

// Code with the lines that went, or that became others, over the ones there now. `rows` says which lines those are.
export function wovenCode(text, parts) {
  if (text.includes(EDGE)) return null;
  const puts = new Map();
  for (const { at, rows, over, was } of parts) {
    if (!was && !over) continue;
    const lines = puts.get(at) ?? [];
    if (rows) lines.unshift(...rows);
    else if (!lines.includes(over)) lines.push(over);
    puts.set(at, lines);
  }
  if (!puts.size) return null;
  // A line that's gone from the very end has no line under it.
  const isEnd = (at) => at >= text.length && !text.endsWith("\n");
  const woven = putIn(
    text,
    [...puts].map(([at, lines]) => {
      const all = lines.map((line) => line + EDGE).join("\n");
      return { at: Math.min(at, text.length), words: isEnd(at) ? `\n${all}` : `${all}\n` };
    }),
  );
  return {
    ...woven,
    rows: woven.text.split("\n").flatMap((line, i) => (line.endsWith(EDGE) ? [i] : [])),
  };
}

// A table with its old cells before the new ones, and the rows and columns that went where they stood. `marks` are its parts there.
export function* wovenTable(text, { a, b, from, columns, became, left, parts }) {
  if (SIGNED.test(text)) return null;
  const olds = [];
  const old = (cell) => {
    const words = cell?.text ? signedLine(cell.text) : "";
    if (words.startsWith("~~") && words.endsWith("~~")) olds.push([out.length + 2, out.length + words.length - 2]);
    return words;
  };
  // Each column that went stands after the one that was before it.
  const order = from.map((_, i) => ({ now: i }));
  for (const column of columns) {
    let after = -1;
    for (let k = column - 1; k >= 0 && after < 0; k--)
      after = order.findIndex(({ now, was }) => was === k || from[now] === k);
    order.splice(after + 1, 0, { was: column });
  }
  // And each row that went after the one that was over it.
  const under = new Map(),
    isLeft = new Set(left),
    rows = [];
  let over = null;
  for (const row of a)
    if (isLeft.has(row)) under.set(over, [...(under.get(over) ?? []), { was: row }]);
    else over = row;
  for (const row of b) {
    const was = became.get(row);
    rows.push({ now: row, was }, ...((was && under.get(was)) ?? []));
  }
  let out = "";
  const places = [], // [from, to, woven] for each cell that's there now.
    marks = [],
    partAt = new Map(parts.flatMap((part) => (part.row || part.rows ? [] : [[part.from, part]]))),
    newAt = new Map(parts.flatMap((part) => (part.row ? [[part.from, part]] : [])));
  const line = () => {
    out += "\n";
  };
  const rule = text.split("\n")[1] ?? "",
    aligned = cellsIn(rule);
  for (const [n, { now, was }] of rows.entries()) {
    if (n) line();
    if (n % 20 === 19) yield;
    out += "|";
    const start = out.length;
    for (const { now: i, was: k } of order) {
      out += " ";
      const cell = now?.cells[i];
      if (!now || i === undefined) out += old(was?.cells[k ?? from[i]]);
      else if (cell) {
        const at = now.at + cell.from,
          part = partAt.get(at);
        if (part?.was) out += `${old(was?.cells[from[i]])}${cell.text ? " " : ""}`;
        places.push([at, at + cell.text.length, out.length]);
        if (part) marks.push({ ...part, from: out.length, to: out.length + cell.text.length });
        out += cell.text;
      }
      out += " |";
    }
    const whole = now && newAt.get(now.at + (now.cells[0]?.from ?? 0));
    if (whole) marks.push({ ...whole, from: start + 1, to: out.length - 2 });
    if (!n) {
      line();
      out += `|${order.map(({ now: i }) => ` ${(i !== undefined && aligned[i]) || "---"} |`).join("")}`;
    }
  }
  const to = (at) => {
    const place = places.find(([from, to]) => at >= from && at <= to);
    return place ? place[2] + at - place[0] : out.length;
  };
  return sound({ text: out, marks, to, toEnd: to, olds }, text);
}

// Where the old words are in a woven piece, as the places of the two signs around each.
export function oldsIn(source) {
  const signs = [...source.matchAll(/[\u200a\u2060]/g)].map(({ index }) => index);
  return signs.flatMap((at, i) => (i % 2 ? [[signs[i - 1], at]] : []));
}
// What was selected in a woven piece, without the old words, as { text, isOld }. Where there's nothing else they're what was meant, and `isOld`
// says so. Herdr trims a selection, and one can start in the middle of some, so where it starts goes by its place in the `source`.
export function live({ text, range = null }, source) {
  const olds = oldsIn(source);
  let inOld = range
    ? olds.some(([from, to]) => range.start > from && range.start <= to)
    : SIGNED.test(text) && startsOld(text, olds, source);
  if (!inOld && !SIGNED.test(text)) return { text, isOld: false };
  const isFromOld = inOld,
    lines = [];
  for (const line of text.replace(/\u2060 ?/g, EDGE).split("\n")) {
    const had = inOld || line.includes(EDGE);
    let its = "";
    for (const letter of line)
      if (letter === EDGE) inOld = !inOld;
      else if (!inOld) its += letter;
    if (!had || its.trim()) lines.push(its);
  }
  const left = lines.join("\n");
  // The full stop after old words isn't what was meant by them.
  return leftOf(isFromOld && /^\s*[.,:;!?…]\s*$/.test(left) ? "" : left, text);
}
// Without its place, by whether its first words are some of those, and the rest of what's there.
const startsOld = (text, olds, source) => {
  const parts = text
      .replace(/\u2060 ?/g, EDGE)
      .split(EDGE)
      .map(lettersOf),
    lettersIn = (words) => lettersOf(words.replace(UNSEEN, "")),
    said = olds.map(([from, to]) => lettersIn(source.slice(from, to))),
    there = lettersIn(
      source
        .split(SIGNED)
        .filter((_, i) => i % 2 === 0)
        .join(""),
    ),
    fits = (first) =>
      parts.every((part, i) => (i % 2 === first ? said.some((old) => old.includes(part)) : there.includes(part)));
  return fits(0) && !fits(1);
};
const leftOf = (left, text) =>
  left.trim() ? { text: left, isOld: false } : { text: text.replace(/[\u200a\u2060]/g, ""), isOld: true };
// The same for code, where each line that went ends with the sign.
export function liveCode({ text, range = null }, source) {
  const lines = text.split("\n"),
    olds = source.split("\n").map((line) => line.endsWith(EDGE)),
    first = range ? source.slice(0, range.start).split("\n").length - 1 : -1;
  return leftOf(lines.filter((line, i) => !(range ? olds[first + i] : line.endsWith(EDGE))).join("\n"), text);
}
