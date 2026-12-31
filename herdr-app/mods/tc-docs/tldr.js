// Where a doc's TL;DR is, however it was written: under a heading, after a bold or plain label, or on the
// same line as one. The page draws it as its summary, and a row's card shows its first points.
// And what a doc with no TL;DR opens with instead (`topOf`), so every doc has the same summary under its title.

import { SAYS } from "./shared/verdict.js";
import { questionsIn } from "./questions.js";

const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/,
  NOTE = String.raw`(?:[ \t]*\([^)\n]*\))?`; // A note after it, like "(30 seconds)".
const MARK = String.raw`(?:[ \t]*:|\.(?=[\s*_]|$)|[ \t]+[-–—](?=[ \t*_\n]|$))`; // What sets a label off from its words.
// It takes nothing past its own end, since what follows can open with code, a link, a price or a word in parentheses.
const LABEL = new RegExp(
  String.raw`^\s*(\*\*|__|[*_])?tl;?dr(?![a-z\d-])${NOTE}(${MARK})?(\1)?(?:${NOTE}(?=${MARK}|[ \t]*(?:\n|$)))?(${MARK})?`,
  "i",
);
const isHeading = ({ kind }) => kind === "h2" || kind === "h3";

// `skip` is how much of the text is the label, and `lead` the stars it opened and left open, as in
// "**TL;DR: all of it bold.**" Null when the words only mention one, like "TL;DR cards are next".
function labelOf(text) {
  const m = LABEL.exec(text);
  if (!m) return null;
  const [label, stars = "", inside, closed = "", after] = m,
    rest = text.slice(label.length),
    alone = /^[ \t]*(?:\n|$)/.test(rest);
  if (!alone && !inside && !after && !(closed && /^\s/.test(rest))) return null;
  return { skip: label.length + /^\s*/.exec(rest)[0].length, lead: closed ? "" : stars };
}

// The lines of a quote that opens with the label, as { from, to }, or null. They're taken out of the quote, since
// the card says as much. `outside` are the numbers of the lines that aren't code.
const QUOTED = /^ {0,3}> ?/;
export function quotedIn(lines, outside) {
  const at = new Set(outside),
    from = lines.findIndex(
      (line, i) =>
        at.has(i) &&
        QUOTED.test(line) &&
        !(i && QUOTED.test(lines[i - 1])) &&
        labelOf(unquoted(line).replace(/^#{1,6}\s+/, "")),
    );
  if (from < 0) return null;
  let to = from + 1;
  while (to < lines.length && QUOTED.test(lines[to])) to++;
  if (lines[to]?.trim()) return null; // Its last line can go on without a mark, and then it stays whole.
  return { from, to };
}
export const unquoted = (line) => line.replace(QUOTED, "");

// The pieces from `at`, its label's, up to `to`. Null without one.
// One after the first section sums up a part of the doc and stays there. `quote` is the pieces that were one
// quote, as { at, to }, and then only one that is all of it counts.
export function tldrOf(blocks, quote = null) {
  let at = -1,
    label = null;
  for (let i = 0; i < blocks.length && !label; i++)
    if (blocks[i].kind === "text" || isHeading(blocks[i])) [at, label] = [i, labelOf(blocks[i].text)];
  if (!label || blocks.slice(0, at).filter(isHeading).length > 1) return null;
  const own = blocks[at].text.slice(label.skip).trim(),
    words = (i) => blocks[i]?.kind === "text",
    item = (i) => words(i) && ITEM.test(blocks[i].text);
  // A question right under it stays on the page, where it can be answered, and so does a heading that names one.
  const asks = questionsIn({ blocks });
  if (asks.some((q) => q.at === at)) return null;
  const end = Math.min(
    ...asks.flatMap((q) => [q.at, q.options[0].at]).filter((i) => i > at),
    quote?.to ?? blocks.length,
  );
  let to = at + 1;
  // A heading's is all the text under it. A label's is what it says, or the paragraph after it, and then a list.
  if (isHeading(blocks[at]) || quote) while (to < end && words(to)) to++;
  else {
    if (!own && to < end && words(to) && !item(to)) to++;
    while (to < end && item(to)) to++;
  }
  if (quote && (at !== quote.at || to !== quote.to)) return null;
  return own || to > at + 1 ? { at, to, ...label } : null;
}

// ---- the summary at the top

const STANDS = /^where it stands\b/i,
  WHY = /^why/i,
  MOST = 90, // Words. A summary is read at a glance, and what's past that stays on the page, right under it.
  POINTS = 5;
const wordsIn = (text) => text.split(/\s+/).filter(Boolean).length;
// The pieces that sum a doc up, drawn right under its title and left out of the page: its TL;DR, or else what it opens with, under Where it
// stands or under no heading. As { at, to, skip, lead, first, why }: `first` says the result, `why` is why you have the doc, or -1, and
// `skip` and `lead` are as a TL;DR's. The heading over them isn't drawn, but it stays a heading, so comments find their place by it as before.
// Null for a doc that opens with something else, like a picture or a question. `isStep(i)` says which piece is what it asks you to do.
export function topOf(blocks, tldr, isStep = (_i) => false) {
  if (tldr) return { ...tldr, first: blocks[tldr.at].text.slice(tldr.skip).trim() ? tldr.at : tldr.at + 1, why: -1 };
  const heading = blocks.findIndex(({ kind }) => /^h\d$/.test(kind)),
    stands = heading >= 0 && STANDS.test(blocks[heading].text),
    at = stands ? heading : blocks.findIndex(({ kind }) => kind !== "front"),
    first = stands ? at + 1 : at,
    asked = new Set(questionsIn({ blocks }).flatMap((q) => [q.at, ...q.options.map((one) => one.at)]));
  const text = (i) => (blocks[i]?.kind === "text" ? blocks[i].text.trim() : ""),
    item = (i) => ITEM.test(text(i)) && !asked.has(i),
    isWhy = (i) => WHY.test(SAYS.exec(text(i))?.[1] ?? ""),
    // A line that only names what's under it stays with that, and so does a quote.
    says = (i) =>
      /[\p{L}\p{N}]/u.test(text(i)) && !/^(?:>|\*\*[^*]+\*\*$)|:$/.test(text(i)) && !asked.has(i) && !isStep(i);
  if (first < 0 || !says(first) || item(first) || SAYS.test(text(first))) return null;
  let to = first + 1,
    why = -1,
    left = MOST - wordsIn(text(first));
  // With no heading over it only the first paragraph is sure to sum the doc up, since what follows can be the whole doc.
  for (; stands && why < 0 && text(to); to++) {
    if (isWhy(to)) {
      why = to;
      continue;
    }
    let end = to;
    while (item(end)) end++;
    const isList = end > to;
    if (!isList) end++;
    left -= blocks.slice(to, end).reduce((sum, block) => sum + wordsIn(block.text), 0);
    // A paragraph right over a picture, a table or code is about that, and so is a list whose last item names it.
    const over = blocks[end] && blocks[end].kind !== "text" && !/^h\d$/.test(blocks[end].kind),
      about = over && (!isList || /:$/.test(text(end - 1)));
    if (left < 0 || about || (isList ? end - to > POINTS : !says(to))) break;
    to = end - 1;
  }
  return { at, to, skip: stands ? blocks[at].text.length : 0, lead: "", first, why };
}
export const inTop = ({ top }, i) => Boolean(top) && i >= top.at && i < top.to;
// Its pieces in the order they're drawn: why you have the doc comes last, whatever was written after it.
export const topOrder = ({ first, to, why }) => {
  const all = Array.from({ length: to - first }, (_, i) => first + i);
  return why < 0 ? all : [...all.filter((i) => i !== why), why];
};
// How much of a piece's text isn't drawn: its label, or the mark of a list on the one that says the result.
export const cutOf = ({ blocks, top }, i) =>
  i === top.at && top.skip ? top.skip : i === top.first ? (ITEM.exec(blocks[i].text)?.[0].length ?? 0) : 0;

// Where the first sentence of the result ends in its Markdown, with the space after it, or the end of all of it: the first line of a page is
// one sentence, however long a paragraph someone wrote. A date in front is no sentence, and one that ends inside a mark, a link or code isn't cut there.
const ENDS = /[.!?](?:["”’)*_~]|\[\^?\w+\])*\s+(?=["“‘([*_~]*[`\p{Lu}\p{N}])/gu,
  DATED = /^\W*(?:now|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d{1,2}(?:, [\d:]+ ?[ap]m)?)\W*$/i;
export function leadEnd(text) {
  for (const { index, 0: mark } of text.matchAll(ENDS)) {
    const end = index + mark.length,
      said = text.slice(0, end),
      // Without code, whose marks are only letters, and marks that touch no word.
      plain = said.replace(/(`+)(?:(?!`)[\s\S])+\1/g, "x").replace(/(?<=\s)[*_~]+(?=\s)/g, ""),
      count = (sign, words = plain) => words.split(sign).length - 1;
    if (DATED.test(said) || /(?:^|\s)(?:\d+|e\.g|i\.e|vs|Mrs?|Ms|Dr|(?:\p{Lu}\.)+\p{Lu})\.\s+$/u.test(said)) continue;
    if (count("*", plain.replaceAll("**", "")) % 2 || count("~~") % 2) continue;
    if (plain.match(/(?<![\p{L}\p{N}_])__?(?=\S)/gu)?.length !== plain.match(/(?<=\S)__?(?![\p{L}\p{N}_])/gu)?.length)
      continue;
    if (count("**") % 2 || count("`") % 2 || count("[") !== count("]") || count("(") !== count(")")) continue;
    return end;
  }
  return text.length;
}

// Its opening sentence, if it has one, and its items, each whole, in their own Markdown.
export function pointsIn(blocks, { at, to, skip, lead }) {
  const lines = [blocks[at].text.slice(skip), ...blocks.slice(at + 1, to).map((b) => b.text)].join("\n\n").split("\n"),
    items = [];
  for (const line of lines) {
    if (ITEM.test(line)) items.push(line.replace(ITEM, ""));
    else if (items.length && /^\s+\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`; // A wrapped item.
    else if (items.length && line.trim()) break; // What comes after the list.
  }
  const first = lines.findIndex((line) => ITEM.test(line)),
    [words = ""] = lines
      .slice(0, first < 0 ? undefined : first)
      .join("\n")
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  return { said: lead ? closing(words, lead) : words, items };
}
// Without the stars that closed what the label opened. Ones in code are its own.
function closing(words, lead) {
  let cut = false;
  return words.replace(new RegExp(`(\`+).*?\\1|${lead.replaceAll("*", "\\*")}`, "gs"), (m) => {
    if (cut || m[0] === "`") return m;
    cut = true;
    return "";
  });
}
