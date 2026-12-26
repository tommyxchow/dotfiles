// A piece with what it said before woven into its own Markdown: the old words crossed out right before the new ones, a line that's gone where it
// stood with its own bullet, and a table's old cells, rows and columns in the table. It's drawn as any other piece, so nothing here has to know
// where a letter lands. What was put in stands between two hair spaces, which is how a copy leaves it out again (`without`), and `to` says where
// a place in the piece is in the woven one. No host calls.

import { shown } from "./shown.js";

export const EDGE = "\u200a"; // A mark before a comma only counts as one with a space before it, and this one is hardly any.
const JOIN = "\u2060"; // The same in a table, where a narrow column would break its line at any space. It has no width, and stands inside the marks.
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
  const words = (part) => part.replace(/~~/g, "").replace(/!\[([^[\]]*)\]\([^()]*\)/g, "$1");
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
// One of a piece's lines as { lead, words }, crossed out. A paragraph of a quote past its first starts on the line under its lead, and each of its
// lines has the quote's sign, or it would stand outside.
function crossedRow({ lead, body, said }) {
  if (!said) return { lead, words: "" };
  const [, sign] = /^ {0,3}((?:>[ \t]?)+)$/.exec(lead) ?? [];
  if (!sign) return { lead, words: crossedLine(body) };
  const inside = `\n${sign.trimEnd()} `;
  return {
    lead: body.startsWith("\n") ? sign.trimEnd() + inside : lead,
    words: crossedLine(body.trimStart()).replaceAll("\n", inside),
  };
}
// Crossed words by themselves in a line or a cell, told apart by a sign with no width, so they start right where the others do.
const within = (said) => (said.startsWith("~~") ? `~~${JOIN}${said.slice(2, -2)}${JOIN}~~` : said);
const SIGNED = /[\u200a\u2060]/;
// All of a piece that's gone, in the shape it had.
export const crossedText = (text) =>
  shown(text)
    .map(crossedRow)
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
    if (prev) while (to < row.end && /[*_~`\])]/.test(text[to])) to = text[to] === "]" ? linkEnd(text, to) : to + 1;
    return { at: to, bold: false };
  }
  const both = prev ? sharedStart(prev.open, next.open) : 0,
    opens = next.open.slice(both),
    isThere = text.slice(next.from - opens.length, next.from) === opens;
  return {
    at: isThere ? next.from - opens.length : next.from,
    bold: isThere && /\*\*|__/.test(next.open.slice(0, both)),
  };
}
const linkEnd = (text, at) => {
  const found = /^\]\((?:<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/.exec(text.slice(at));
  return at + (found?.[0].length ?? 1);
};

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
  if (SIGNED.test(text)) return null;
  const rows = shown(text).map((row, i, all) => ({ ...row, end: all[i + 1] ? all[i + 1].at - 1 : text.length })),
    puts = [];
  for (const part of parts) {
    if (!part.was || part.advice) continue;
    if (part.rows) {
      // Under the last line there's no line of its own to stand before.
      const isLast = part.from >= text.length,
        held = [];
      let words = isLast ? "\n" : "";
      part.rows.map(crossedRow).forEach(({ lead, words: its }, i) => {
        if (i) words += "\n";
        const from = words.length + lead.length;
        words += lead + within(its);
        held.push([from + 2, words.length - 2]);
      });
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
      own = part.old ? wordsOf(part.old, spot.bold) : escaped(part.was),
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
  return puts.length ? putIn(text, puts) : null;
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
export function wovenTable(text, { a, b, from, columns, became, left, parts }) {
  if (SIGNED.test(text)) return null;
  const old = (cell) => (cell?.text ? within(crossedLine(cell.text)) : "");
  // Each column that went stands after the one that was before it.
  const order = from.map((_, i) => ({ now: i }));
  for (const column of columns) {
    let after = -1;
    for (let k = column - 1; k >= 0 && after < 0; k--)
      after = order.findIndex(({ now, was }) => was === k || from[now] === k);
    order.splice(after + 1, 0, { was: column });
  }
  const rows = [...b.map((row) => ({ now: row, was: became.get(row) }))];
  for (const row of left) {
    const at = a.indexOf(row);
    let after = 0;
    for (let k = at - 1; k >= 0; k--) {
      const found = rows.findIndex(({ was }) => was === a[k]);
      if (found >= 0) {
        after = found;
        break;
      }
    }
    rows.splice(after + 1, 0, { was: row });
  }
  let out = "";
  const places = [], // [from, to, woven] for each cell that's there now.
    marks = [];
  const line = () => {
    out += "\n";
  };
  const rule = text.split("\n")[1] ?? "",
    aligned = cellsIn(rule);
  for (const [n, { now, was }] of rows.entries()) {
    if (n) line();
    out += "|";
    const start = out.length;
    for (const { now: i, was: k } of order) {
      out += " ";
      const cell = now?.cells[i];
      if (!now || i === undefined) out += old(was?.cells[k ?? from[i]]);
      else if (cell) {
        const at = now.at + cell.from,
          part = parts.find((part) => part.from === at && !part.row && !part.rows);
        if (part?.was) out += `${old(was?.cells[from[i]])}${cell.text ? " " : ""}`;
        places.push([at, at + cell.text.length, out.length]);
        if (part) marks.push({ ...part, from: out.length, to: out.length + cell.text.length });
        out += cell.text;
      }
      out += " |";
    }
    const whole = now && parts.find((part) => part.row && part.from === now.at + (now.cells[0]?.from ?? 0));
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
  return { text: out, marks, to, toEnd: to, olds: [] };
}

// What was selected without the old words in it, and just as it is where nothing else is, since then those are what's meant. `isOld` says that
// it starts in the middle of some.
export function without(words, isOld = false) {
  if (!isOld && !SIGNED.test(words)) return words;
  const lines = [];
  let inOld = isOld;
  for (const line of words
    .replace(/~~\u2060/g, EDGE)
    .replace(/\u2060(?:~~)? ?/g, EDGE)
    .split("\n")) {
    const had = inOld || line.includes(EDGE);
    let its = "";
    for (const letter of line)
      if (letter === EDGE) inOld = !inOld;
      else if (!inOld) its += letter;
    if (!had || its.trim()) lines.push(its);
  }
  const said = lines.join("\n");
  return /[^\s|]/.test(said) ? said : words.replace(/~~|[\u200a\u2060]/g, "");
}
// The same for code, where each line that went ends with the mark.
export function withoutRows(words) {
  const said = words.split("\n").filter((line) => !line.endsWith(EDGE));
  return said.some((line) => line.trim()) ? said.join("\n") : words.replaceAll(EDGE, "");
}
