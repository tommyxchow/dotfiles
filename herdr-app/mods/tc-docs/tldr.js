// Where a doc's TL;DR is, however it was written: under a heading, after a bold or plain label, or on the
// same line as one. The page draws it in the card at the top, and a row's card shows its first points.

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
