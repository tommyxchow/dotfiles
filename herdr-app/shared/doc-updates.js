// What was new in a doc each time it was saved, read from its own words, so nobody writes a list of updates and nothing piles up in the doc.
// bin/docs-history.mjs, which keeps every version, has it worked out as it saves one, and the page draws it (tc-docs/updates.js).
//
// An update is one line: what the session wrote under "What changed", where that's new, or else the sentence the doc opens with. No Herdr imports,
// so Node runs it too.

import { sentences } from "./gist.js";
import { outsideCode, plain, withoutComments } from "./markdown.js";
import { SAYS, paragraphEnd, verdictAt } from "./verdict.js";

export const UPDATES = "docs-updates.jsonl"; // In the history's folder, ~/.local/state/docs-history.
export const VERSION = 1; // Another one is worked out again from the history.
const LONGEST = 180, // Letters, about three lines of a row. A sentence past that is cut at a word.
  MOST = 200, // Of one doc. The oldest go first, and git still has them.
  FEW = 3, // What a doc keeps once the file is full, which is what its page opens with.
  FULL = 800_000, // Letters of the whole file. Herdr reads no file over 1 MiB, and the few that take more than a byte fit in what's left.
  SAME = 0.6; // More than this much of two lines has to be the same words for the newer to be the older put another way.

const STANDS = /^#{2,3}\s+where it stands\b/i,
  HEADING = /^#{1,6}\s/,
  TLDR = /^\s*(?:#{2,3}\s+)?[*_]*tl;?dr\b[*_]*(?:\s*\([^)]*\))?[*_]*:?[*_]*\s*/i,
  ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
// A label that says when, or that it's the news, which the row says by itself: "December 30, 9:27pm." and "Now:".
const LABEL =
  /^(?:(?:now|new|update|today|yesterday)(?:, [\w:, ]{1,24})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d{1,2}(?:, [\d:]+ ?[ap]m)?)\s*[.:]\s+/i;

const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1);
// The first sentence of some Markdown as plain words, or "" without one.
export function firstOf(text) {
  const words = plain(text.replace(/\s+/g, " ")).replace(/\*\*/g, "").trim(),
    said = capital(words.replace(LABEL, "")),
    [first = ""] = sentences(said);
  if (first.length <= LONGEST) return first.replace(/(?<!\.)[.:]$/, "");
  return `${first.slice(0, LONGEST).replace(/[\s,;:]+\S*$/, "")}…`;
}

// What a doc opens with, as { news, result }: what it says changed, and the paragraph that says how it is now, as the summary at its top has it
// (`topOf` in tc-docs/tldr.js).
export function openingOf(text) {
  const lines = withoutComments(text.split(/\r?\n/));
  let news = "",
    before = "",
    result = "",
    heads = 0, // Past the title.
    under = false, // The heading or label that says how it stands was the last thing there.
    done = 0;
  for (const i of outsideCode(lines)) {
    if (i < done || !lines[i].trim() || result || heads > 1) continue;
    const line = lines[i];
    if (/^# \S/.test(line) && !heads) continue;
    const its = verdictAt(lines, i);
    if (its) {
      done = its.end;
      continue;
    }
    const label = TLDR.exec(line);
    if (label) {
      if (HEADING.test(line)) heads++;
      const own = line.slice(label[0].length);
      under = true;
      if (own.trim()) result = [own, ...lines.slice(i + 1, paragraphEnd(lines, i))].join(" ");
      continue;
    }
    if (HEADING.test(line)) {
      heads++;
      under = STANDS.test(line) && heads === 1;
      continue;
    }
    done = paragraphEnd(lines, i);
    const says = SAYS.exec(line),
      words = [says ? says[2] : line.replace(ITEM, ""), ...lines.slice(i + 1, done)].join(" ");
    if (says) {
      if (/^what/i.test(says[1]) && !heads) news ||= words;
    } else if (/^\s*(?:>|\||!\[)/.test(line)) under = false;
    else if (under) result = words;
    else if (!heads) before ||= words;
  }
  return { news: firstOf(news), result: firstOf(result || before) };
}

const wordsIn = (words) => new Set(words.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
// Whether two lines say the same thing in nearly the same words, as "Three tests are left" and "Two tests are left".
export function isSame(one, other) {
  const [a, b] = [wordsIn(one), wordsIn(other)],
    both = [...a].filter((word) => b.has(word)).length;
  return both / (a.size + b.size - both || 1) > SAME;
}
// What was being done, and not what came of it. The page's own first line says what's being done now, so an older one is no news.
const DOING = /^(?:now,? )?(?:just started\b|I['’]m |I am |(?!(?:no|every|some|any)thing\b)[a-z]+ing\b(?!s))/i,
  LOOKS = /^(?:now,? )?(?:just|I|[a-z]+ing (?:how|what|which|whether|why))\b/i,
  CAME = /^[^,:;]*\s(?:is|are|was|were|has|have|now|no longer)\s/i; // "Opening a doc is faster" is what came of it.
const UNDER_WAY =
  /\b(?:is|are) (?:still |now |both )?(?:being|running|reading)\b|\bin (?:its |a |the |deep |final |last )*(?:review|checks?)\b|(?:n['’]t|\bnot|\bnothing (?:is|here is)) live(?: yet)?\b/i;
export const isDoing = (says) => UNDER_WAY.test(says) || (DOING.test(says) && (LOOKS.test(says) || !CAME.test(says)));

// One doc's own record, brought up to a version of it that was saved `at`: { last, all }, and `all` the updates, the oldest first.
export function withVersion(record, text, at) {
  const last = openingOf(text),
    { last: was, all = [] } = record ?? {},
    says = last.news && last.news !== was?.news ? last.news : last.result !== was?.result ? last.result : "";
  if (!says) return { last, all };
  const again = all.length > 0 && isSame(all.at(-1).says, says);
  return { last, all: [...(again ? all.slice(0, -1) : all), { at, says }].slice(-MOST) };
}
// All docs' records after a save that changed some: `changed` is [{ file, text }], with no text for one that's gone. A doc that moved takes its own along.
export function withSave(docs, changed, at) {
  const next = { ...docs },
    gone = changed.filter(({ file, text }) => text === null && docs[file]);
  for (const { file } of gone) delete next[file];
  for (const { file, text } of changed) {
    if (text === null) continue;
    const { result } = next[file] ? {} : openingOf(text),
      moved = result && gone.find(({ file }) => docs[file].last.result === result);
    next[file] = withVersion(next[file] ?? (moved && docs[moved.file]), text, at);
  }
  return next;
}

// The file they're kept in: a line for each doc, [its path in ~/docs, its record], so a page takes apart only the one it draws. Past its limit the docs that
// had nothing new for the longest keep only their newest few, and then none, since Herdr reads no file over 1 MiB.
export function written(docs, most = FULL) {
  const lineOf = (file, record) => JSON.stringify([file, record]),
    lines = new Map(Object.entries(docs).map(([file, record]) => [file, lineOf(file, record)])),
    newest = (file) => docs[file].all.at(-1)?.at ?? 0;
  let size = [...lines.values()].reduce((sum, line) => sum + line.length + 1, 0);
  const oldest = size > most ? [...lines.keys()].sort((a, b) => newest(a) - newest(b)) : [];
  for (const file of oldest) {
    if (size <= most) break;
    const short = lineOf(file, { ...docs[file], all: docs[file].all.slice(-FEW) });
    size -= lines.get(file).length - short.length;
    lines.set(file, short);
  }
  for (const file of oldest) {
    if (size <= most) break;
    size -= lines.get(file).length + 1;
    lines.delete(file);
  }
  return `${[VERSION, ...lines.values()].join("\n")}\n`;
}
// Each doc's line by its path, or null for a file of another version.
export function linesIn(text) {
  const [version, ...lines] = text.split("\n");
  if (version !== String(VERSION)) return null;
  return new Map(
    lines.filter(Boolean).map((line) => [JSON.parse(line.slice(1, /^\["(?:[^"\\]|\\.)*"/.exec(line)[0].length)), line]),
  );
}
export const recordIn = (line) => JSON.parse(line)[1];

// What a page shows of a doc's updates, the newest first. `now` is what it says itself at the top, which isn't said twice.
export function updatesFor(record, now = []) {
  const said = now.map(firstOf).filter(Boolean);
  return record.all.filter(({ says }) => !said.some((one) => one === says || isSame(one, says))).reverse();
}
