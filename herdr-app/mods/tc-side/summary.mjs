// What a pull request's description or a commit's message says it does, in its first real paragraph, for the activity log.
// badge.mjs cuts a description to it, and bin/activity.mjs a commit's message.

// Markdown as the words it shows.
export const plain = (markdown) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)| \(\[[^\]]+\]\([^()]*\)\)/g, "")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/(\*\*|__|`)(.+?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
// Cut after a whole word.
export const cut = (text, most) =>
  text.length <= most
    ? text
    : `${text
        .slice(0, most)
        .replace(/\s+\S*$/, "")
        .replace(/[,;:]$/, "")}…`;
// A message without its blocks of code.
export const uncoded = (message) => message.replace(/\r/g, "").replace(/^(```|~~~)[^]*?^\1.*$/gm, "");

export const STORY_MAX = 600;
const HEADING = /^#{1,6} .*$/m,
  ABOUT = /^#{1,6} +(?:description|summary)\b.*$/im;
// A table, a quote, a picture or a rule, none of which is a paragraph, and a list's item.
const NO_WORDS = /^\s*(?:\||>|!\[|(?:-{3,}|\*{3,})$)/,
  ITEM = /^\s*(?:[-*+]|\d+[.)]) +/;
// "Closes ABC-123, #12." or "Ticket: ABC-123" on a line of its own says nothing of the work. Each ends where a
// space, a comma or the line does, since one that can be read two ways makes a long line take minutes.
const CLOSES =
  /^(?:ticket|close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s(?:\s|,|(?:and|[\w./-]*#\d+|[A-Z][A-Z0-9]*-\d+|https?:\/\/[^\s,]+)(?=[\s,]|\.?$))+\.?$/i;

// Some Markdown as its headings, paragraphs, lists and the rest, each { kind, parts }: a paragraph's lines, or a list's items.
function blocksIn(text) {
  const blocks = [];
  let open = false; // Whether the last one goes on, with no blank line since.
  const begin = (kind, line) => {
    blocks.push({ kind, parts: [line] });
    open = kind !== "heading";
  };
  for (const line of text.split("\n")) {
    const last = blocks.at(-1);
    if (!line.trim()) open = false;
    else if (HEADING.test(line)) begin("heading", line);
    else if (NO_WORDS.test(line)) begin("other", line);
    else if (ITEM.test(line)) {
      if (last?.kind === "list") {
        last.parts.push(line.replace(ITEM, ""));
        open = true;
      } else begin("list", line.replace(ITEM, ""));
    }
    // A sentence that wraps onto its ticket keeps it.
    else if (
      CLOSES.test(plain(line)) &&
      !(open && last.kind === "words" && /^[a-z]/.test(line) && !/[.!?:]$/.test(last.parts.at(-1).trim()))
    )
      continue;
    else if (last?.kind === "list" && (open || /^\s/.test(line))) last.parts.push(`${last.parts.pop()}\n${line}`);
    else if (open) last.parts.push(line);
    else begin("words", line);
  }
  return blocks;
}

// "This adds:" says nothing without its list, so that comes with it. With no list after it, that sentence is left out.
function firstIn(text) {
  const blocks = blocksIn(text);
  for (const [i, { kind, parts }] of blocks.entries()) {
    const words = kind === "words" ? plain(parts.join("\n")) : "",
      next = blocks[i + 1];
    if (words && !words.endsWith(":")) return words;
    if (words && next?.kind === "list")
      return `${words} ${next.parts.map((item) => plain(item).replace(/\.$/, "")).join("; ")}.`;
    const before = /^(.*[.!?])\s+["'(]?[A-Z\d]/.exec(words)?.[1];
    if (before) return before;
  }
  return "";
}

// The first paragraph under its Description or Summary heading, else the first there is, or "" with none.
export function summaryIn(description) {
  const text = uncoded(description ?? "").replace(/<!--[^]*?-->/g, ""),
    [, about = ""] = text.split(ABOUT);
  return cut(firstIn(about.split(HEADING)[0]) || firstIn(text), STORY_MAX);
}
