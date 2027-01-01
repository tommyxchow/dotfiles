// Markdown as the pieces a page draws, for every mod that shows it (page.js draws them). No host
// calls, so Node tests it directly.

// The FNV hash in base 36: short, and only ever compared with itself.
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

// How much of the start of some words is only the mark that joined them to what came before, as in ", then live", for where
// they start a line of their own. ".5px" is a word.
export const joining = (text) => /^[).,;:]+(?:\s+|$)/.exec(text)?.[0].length ?? 0;

// `text.split(pattern)` for a long one, with a pattern that has `g` and no groups. Herdr's script engine tries a split's pattern
// again at each letter, which takes about seven times as long as finding them all at once.
export const splitAt = (text, pattern) =>
  text.includes("\0") ? text.split(pattern) : text.replace(pattern, "\0").split("\0");
// How many words a text has, the same way.
export const wordCount = (text) =>
  text
    .replace(/[^\S ]/g, " ")
    .split(" ")
    .filter(Boolean).length;

// Markdown's inline marks off, the words kept.
export const plain = (s) =>
  s
    .replace(/!?\[([^[\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[\s(])([*_])(\S(?:[^*_]*\S)?)\2(?=$|[\s.,;:!?)])/g, "$1$3")
    .trim();

// For a heading or title with both code and quote marks in it, `written`: what's code there can't be told once it's plain, and
// marks in it are drawn as they are (quotes.js).
export const withCode = (written) => (/`/.test(written) && /["']/.test(written) ? { written } : null);

// Plain words as Markdown that draws them unchanged.
export const literal = (s) => s.replace(/[!-/:-@[-`{-~]/g, "\\$&");
// The same for a heading, whose words the outline shows as they're written, so only what would be a mark there gets one: not the _ in a_b or the & in R&D.
export const literalHeading = (s) =>
  s.replace(/[\\`*[\]<>~]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|&(?=#?\w+;)/gu, "\\$&");

export const FENCE = /^ {0,3}(`{3,}|~{3,})/;

// The header block some files open with, and the rest. Text between two rules that gives nothing a
// name isn't one.
export function splitFront(text) {
  const all = String(text ?? "").replace(/\r/g, ""),
    found = /^\uFEFF?---\n[\s\S]*?\n---(?:\n|$)/.exec(all)?.[0] ?? "";
  const front = found.split("\n").some((line) => NAMED.test(line)) ? found : "";
  return { front, source: all.slice(front.length) };
}
const NAMED = /^([^\s:#-][^:]*):(?:\s+(.*))?$/;

// The header block as a piece of two columns, or none. What is set further in under a name, like a
// list, goes in that name's one cell. `skip` is names only a page reads, like how wide to draw it.
export function frontBlock(front, skip = []) {
  const rows = [];
  for (const line of front.split("\n").slice(1)) {
    const named = NAMED.exec(line),
      last = rows.at(-1),
      more = line.trim();
    if (named) rows.push({ name: named[1].trim(), value: (named[2] ?? "").trim(), list: !named[2]?.trim() });
    else if (last && more && !/^(?:#|---$)/.test(more))
      last.value += (last.value ? (last.list ? ", " : " ") : "") + more.replace(/^-\s+/, "");
  }
  const shown = rows
    .filter((row) => !skip.includes(row.name.toLowerCase()))
    .map(({ name, value }) => [
      name,
      value
        .replace(/^[>|][+-]?\s+/, "")
        .replace(/^(["'])(.*)\1$/, "$2")
        .replace(/^\[(.*)\]$/, "$1"),
    ])
    .filter(([, value]) => value);
  return shown.length ? [{ kind: "front", rows: shown, text: "" }] : [];
}

// A standalone fence ends at most three spaces in. Lists and quotes have their own inset.
const closing = (line) => /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)?.[1];
const depth = (lead) => lead.split(">").length - 1;
const fenceEnd = (line, quotes = 0) => {
  const [, lead, mark] = /^([\s>]*)(`{3,}|~{3,})\s*$/.exec(line) ?? [];
  return mark && depth(lead) <= quotes ? mark : undefined;
};
const ends = (mark, fence) => Boolean(mark) && mark[0] === fence[0] && mark.length >= fence.length;
// A fence that starts on a bullet's own line, and how far in that bullet is. One that's never closed ends with
// its list, at a line no further in than the bullet, after a blank one.
const ITEM_FENCE = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)+(?:\[[ xX]\]\s+)?(`{3,}(?=[^`]*$)|~{3,})/,
  setIn = (line) => /^\s*/.exec(line)[0].length;
const pastItem = (line, edge, blank) => blank && Boolean(line.trim()) && setIn(line) <= edge;

// Says of each line in turn whether it's code: in a fence, wherever that is set in, quoted or on a
// bullet, or set in by 4 after a blank line. With `lists`, that's by 4 from the item it's in, so an item's second paragraph isn't.
function codeReader(lists = false) {
  let fence = null,
    inset = null,
    quoted = false,
    quotes = 0,
    edge = -1,
    blank = true,
    indented = false;
  const items = []; // How far in the words of each item are that this line is in.
  const inItem = (line) => {
    const lead = /^\s*/.exec(line)[0].replace(/\t/g, "    ").length;
    while (blank && items.length && lead < items.at(-1)) items.pop();
    const over = lead - (items.at(-1) ?? 0),
      mark = over < 4 && /^\s*((?:[-*+]|\d{1,9}[.)])\s+)/.exec(line)?.[1];
    if (!mark) return over >= 4;
    while (items.length && lead < items.at(-1)) items.pop();
    items.push(lead + mark.length);
    return false;
  };
  return (line) => {
    if (fence && !(quoted && !/^\s*>/.test(line)) && !pastItem(line, edge, blank)) {
      blank = !line.trim();
      const mark = inset === null ? fenceEnd(line, quotes) : closing(line.slice(Math.min(inset, lead(line))));
      if (ends(mark, fence)) fence = null;
      return true;
    }
    const open = /^(?:[\s>]|[-*+]\s|\d{1,9}[.)]\s)*(?:\[[ xX]\]\s+)?(`{3,}(?=[^`]*$)|~{3,})/.exec(line);
    fence = open?.[1] ?? null;
    // splitBlocks takes a list fence's inset off before checking the
    // remaining three spaces. A deeper example belongs to the draft.
    if (fence) inset = FENCE.test(line) ? 0 : (DEEP.exec(line)?.[1].length ?? null);
    edge = ITEM_FENCE.test(line) ? setIn(line) : -1;
    quoted = Boolean(open) && /^\s*>/.test(line);
    quotes = open ? depth(open[0]) : 0;
    const deep = lists && line.trim() ? inItem(line) : /^(?: {4}|\t)/.test(line);
    indented = !fence && deep && (blank || indented);
    blank = !line.trim();
    return Boolean(fence) || indented;
  };
}

// Each line that isn't code, as its index.
export function* outsideCode(lines, gone = null, lists = false) {
  const isCode = codeReader(lists);
  for (let i = 0; i < lines.length; i++) if (gone?.has(i) || !isCode(lines[i])) yield i;
}

// The code spans of a paragraph, as where each starts and ends: a run of backticks to the next as long.
export function codeSpans(line) {
  if (!line.includes("`")) return [];
  const runs = [...line.matchAll(/\\?(`+)/g)].map((m) => ({
    at: m.index + m[0].length - m[1].length,
    size: m[1].length,
    escaped: m[0][0] === "\\",
  }));
  const next = new Map(),
    closes = [];
  for (let i = runs.length - 1; i >= 0; i--) {
    closes[i] = next.get(runs[i].size);
    next.set(runs[i].size, i);
  }
  const spans = [];
  for (let i = 0; i < runs.length; i++) {
    if (runs[i].escaped || closes[i] === undefined) continue;
    spans.push([runs[i].at, runs[closes[i]].at + runs[closes[i]].size]);
    i = closes[i];
  }
  return spans;
}
export const overSpans = (line, put, spans = codeSpans(line)) => {
  let out = "",
    at = 0;
  for (const [from, to] of spans) {
    out += line.slice(at, from) + put(line.slice(from, to));
    at = to;
  }
  return out + line.slice(at);
};
// A line without where its links go, which a page doesn't show. One in a code span is shown as written.
export const withoutAddresses = (line) => {
  const spans = [];
  return overSpans(line, (s) => `\0${spans.push(s) - 1}\0`)
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/\0(\d+)\0/g, (_, n) => spans[n]);
};
const blanked = (line, spans = undefined) => overSpans(line, (s) => " ".repeat(s.length), spans);

// The lines with HTML comments blanked, since what they hide can be a heading or a picture. One in
// code, or that never closes, is only text. `gone` gets the lines that held nothing else.
export function withoutComments(lines, gone = new Set(), onComment = null) {
  const isCode = codeReader(),
    lastEnd = lines.findLastIndex((line) => line.includes("-->"));
  let inside = false;
  return lines.map((line, i) => {
    let rest = line;
    if (inside) {
      const end = line.indexOf("-->");
      if (end < 0) {
        gone.add(i);
        return "";
      }
      rest = line.slice(end + 3);
      inside = false;
    } else if (isCode(line) || !line.includes("<!--")) return line;
    else onComment?.(line, i);
    const seen = blanked(rest);
    let kept = "",
      at = 0;
    for (let start; (start = seen.indexOf("<!--", at)) >= 0;) {
      const short = /^-?>/.exec(rest.slice(start + 4, start + 6))?.[0]; // `<!-->` is a whole comment.
      const end = short ? start + 4 + short.length : rest.indexOf("-->", start + 4) + 3;
      if (end < 3 && lastEnd <= i) break;
      kept += rest.slice(at, start);
      at = end;
      if (end < 3) {
        inside = true;
        at = rest.length;
        break;
      }
    }
    kept += rest.slice(at);
    if (line.trim() && !kept.trim()) gone.add(i);
    return kept;
  });
}

// What a page's lines need before they are split into pieces. Anything else stays as it was written.
// - A picture written as HTML, as most READMEs center theirs, is written as Markdown, and the tags that only place it go.
// - A link or picture by name gets its address, since the line that has it is often in another piece.
// - A picture on the web is a link with its words, since nothing is fetched just by opening a file,
//   and one that is itself a link, like a README's badges, keeps the link.
// A line past LONG is data, not writing, and is too slow to search.
export const LONG = 4000,
  LABEL_MAX = 1001; // Markdown's own limit on a name, and its brackets.
const NAME = /^ {0,3}\[([^[\]^][^[\]]*)\]:\s+(?:<([^<>]*)>|([^\s<]\S*))(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*$/;
const nameKey = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();
const address = (to) => {
  const bare = to.replace(/^<(.*)>$/, "$1");
  return /[\s()]/.test(bare) ? `<${bare}>` : bare;
};
const ADDRESS = String.raw`(?:<[^<>]*>|(?:[^()<>\s]|\([^()<>\s]*\))*)`,
  TITLED = String.raw`(?:\s+"[^"]*")?`;
const BADGE = new RegExp(String.raw`\[!\[([^[\]]*)\]\((${ADDRESS})${TITLED}\)\]\((${ADDRESS})${TITLED}\)`, "g");
const PICTURE = new RegExp(String.raw`!\[([^[\]]*)\]\((${ADDRESS})${TITLED}\)`, "g");
const NAMED_BADGE = new RegExp(String.raw`\[!\[([^[\]]+)\]\((${ADDRESS})${TITLED}\)\](?=\[)`, "g");
const WORDLESS = new RegExp(String.raw`!\[\]\((${ADDRESS})${TITLED}\)`, "g");
const onWeb = (url) => /^<?https?:/i.test(url);

function namesIn(lines, code) {
  const names = new Map();
  for (let i = 0, free = true; i < lines.length; i++) {
    const named = free && !code.has(i) && lines[i].length < LONG ? NAME.exec(lines[i]) : null;
    // Right under a paragraph it's part of it.
    free = Boolean(named) || !lines[i].trim() || /^#{1,6}\s/.test(lines[i]);
    if (!named) continue;
    const name = nameKey(named[1]);
    if (!names.has(name)) names.set(name, named[2] ?? named[3]);
    lines[i] = "";
  }
  return names;
}

function linked(line, names) {
  let out = line;
  if (names.size) {
    out = out
      .replace(/!\[([^[\]]*)\](?:\[([^[\]]*)\])?(?![[(:])/g, (all, words, name) => {
        const to = names.get(nameKey(name || words));
        return to === undefined ? all : `![${words}](${address(to)})`;
      })
      .replace(/\[(!\[[^[\]]*\]\([^()]*\))\]\[([^[\]]+)\]/g, (all, picture, name) => {
        const to = names.get(nameKey(name));
        return to === undefined ? all : `[${picture}](${address(to)})`;
      });
  }
  return out
    .replace(BADGE, (_all, alt, src, to) => (onWeb(src) ? `[${alt || "Image"}](${address(to)})` : `![${alt}](${src})`))
    .replace(NAMED_BADGE, (all, alt, src) => (onWeb(src) ? `[${alt}]` : all)) // Its name may be on the next line.
    .replace(PICTURE, (all, alt, src) => (onWeb(src) ? `[${alt || "Image"}](${address(src)})` : all));
}

const TAG = /<\/?([a-z][a-z0-9]*)(?=[\s/>])[^<>]*>/gi,
  PLACING = /^(?:p|div|center|picture|source)$/i;
// Tags after which Herdr reads no Markdown until a blank line, and any tag alone on its line, which only starts that where a paragraph would.
export const RAW_BLOCK =
  /^\s*<\/?(?:table|thead|tbody|tr|td|th|ul|ol|li|dl|dt|dd|details|summary|h[1-6]|section|article|header|footer|nav|main|aside|figure|figcaption|blockquote|pre|form|hr)(?=[\s/>])/i;
const RAW_LINE = /^\s*<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>\s*$/i;
export const isRaw = (line) => RAW_BLOCK.test(line) || RAW_LINE.test(line);
export function rawAttribute(tag, name) {
  for (const m of tag.matchAll(/\s([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/gi))
    if (m[1].toLowerCase() === name) return (m[2] ?? m[3] ?? m[4]).trim();
  return "";
}
const attribute = (tag, name) => rawAttribute(tag, name).replace(/&amp;/g, "&");
function pictures(line) {
  // A heading around nothing but a picture only places it.
  const wordless = !line.replace(TAG, "").trim();
  const placing = (name) => PLACING.test(name) || (wordless && /^h[1-6]$/i.test(name));
  return line
    .replace(TAG, (tag, name) => {
      const src = name.toLowerCase() === "img" && tag[1] !== "/" ? attribute(tag, "src") : "";
      return src ? `![${attribute(tag, "alt").replace(/[[\]]/g, "")}](${address(src)})` : placing(name) ? "" : tag;
    })
    .replace(/(<a\s[^<>]*>)\s*(!\[[^[\]]*\]\((?:<[^<>]*>|[^()<>]*)\))\s*<\/a>/gi, (all, tag, picture) => {
      const to = attribute(tag, "href");
      return to ? `[${picture}](${address(to)})` : picture;
    });
}

// A tag, or a link around a picture, that takes a few lines goes on its first, so it's seen whole.
const WITHIN = 12;
function joinTags(lines, code, spans) {
  for (let i = 0; i < lines.length; i++) {
    if (code.has(i) || !lines[i].includes("<") || lines[i].length >= LONG || spans.has(i)) continue;
    const join = (done) => {
      let whole = lines[i];
      for (let end = i + 1; end < Math.min(lines.length, i + WITHIN) && lines[end].trim() && !code.has(end); end++) {
        whole += " " + lines[end].trim();
        if (done(whole)) {
          lines.fill("", i, end + 1);
          lines[i] = whole;
          return;
        }
      }
    };
    const open = /<(?:img|a|source)(?:\s[^<>]*)?$/i.exec(lines[i]);
    if (open) join((whole) => whole.indexOf(">", open.index) >= 0);
    if (/^\s*<a\s[^<>]*>/i.test(lines[i]) && !/<\/a>/i.test(lines[i]))
      join((whole) => /^\s*<a\s[^<>]*>(?:\s*<\/?(?:img|picture|source)\b[^<>]*>)+\s*<\/a>\s*$/i.test(whole));
  }
}

// A heading is drawn as plain words: its links by name are their words, and its tags go. One that
// was only a picture is the picture.
function headingWords(line, names) {
  const [, marks, rest] = /^(#{1,6}\s+)(.*)$/.exec(line);
  const words = rest
    .replace(TAG, "")
    .replace(/(^|[^!])\[([^[\]]+)\](?:\[([^[\]]*)\])?(?![[(:])/g, (all, before, text, name) =>
      names.has(nameKey(name || text)) ? before + text : all,
    );
  return words.includes("![") && !words.replace(PICTURE, "").trim() ? words.trim() : marks + words;
}

function rewrite(lines, gone) {
  const code = new Set(lines.keys());
  for (const i of outsideCode(lines, gone)) code.delete(i);
  const names = namesIn(lines, code);
  const wrapped = wrappedSpans(lines, code);
  joinTags(lines, code, wrapped);
  const raw = new Set(code);
  let html = null; // Whether tags that only place things were just opened, or others that Markdown isn't read in.
  for (const [i, line] of lines.entries()) {
    if (gone.has(i)) {
      if (html === "raw") lines[i] = "<!---->";
      continue;
    } // A blank line would end the HTML.
    if (!line.trim()) {
      html = null;
      continue;
    }
    if (code.has(i) || !/[<[]/.test(line)) {
      if (html === "placed" && !code.has(i)) lines[i] = line.trim();
      continue;
    }
    const spans = []; // Code is as it was written.
    let out = overSpans(line, (s) => `\0${spans.push(s) - 1}\0`, wrapped.get(i));
    const found = [...out.matchAll(TAG)].map((m) => m[1]);
    if (found.length) {
      const drawn = pictures(out);
      if (html !== "raw" && isRaw(drawn)) html = "raw";
      if (html === "raw")
        out = out.replace(TAG, (tag, name) => {
          const src = name.toLowerCase() === "img" ? attribute(tag, "src") : "";
          return onWeb(src)
            ? `<a href="${src.replace(/"/g, "%22")}">${attribute(tag, "alt").replace(/[<>]/g, "") || "Image"}</a>`
            : tag;
        });
      else if (drawn !== out) {
        if (!out.replace(TAG, "").trim()) html = "placed";
        out = html ? drawn.trim() : drawn;
      }
    }
    const heading = /^#{1,6}\s+\S/.test(out);
    if (heading) out = out.replace(WORDLESS, (all, src) => (onWeb(src) ? "" : all)); // There's nothing to call it.
    if (html === "raw") raw.add(i);
    else out = linked(html === "placed" ? out.trim() : out, names);
    if (heading) out = headingWords(out, names);
    lines[i] = out.replace(/\0(\d+)\0/g, (all, n) => spans[n] ?? all);
  }
  resolveNames(lines, names, raw);
}

// The links by name in a paragraph, with their addresses written after their words. Herdr draws one
// by its name but gives no address when it's clicked. Brackets are matched over the whole
// paragraph, since a link's words can wrap, hold code, or hold brackets of their own.
function resolved(text, names) {
  const seen = blanked(text),
    open = [];
  let out = "",
    at = 0,
    link = -1; // Where the last link started, since one can't hold another.
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] === "\\") {
      i++;
      continue;
    }
    if (seen[i] === "[") {
      open.push(i);
      continue;
    }
    if (seen[i] !== "]" || !open.length) continue;
    const from = open.pop(),
      picture = seen[from - 1] === "!",
      words = i - from > LABEL_MAX ? "" : text.slice(from + 1, i);
    const label = seen[i + 1] === "[" && /^\[((?:[^[\]\\]|\\.)*)\]/.exec(text.slice(i + 1, i + 1 + LABEL_MAX));
    const to = link > from || seen[i + 1] === "(" ? undefined : names.get(nameKey((label && label[1]) || words));
    if (!picture && (to !== undefined || seen[i + 1] === "(")) link = from;
    if (picture && label) i += label[0].length; // Its name isn't a link of its own.
    if (picture || to === undefined) continue;
    // A name that wraps leaves its line breaks, so every line keeps its number.
    out += `${text.slice(at, i + 1)}(${address(to)})${label ? label[0].replace(/[^\n]/g, "") : ""}`;
    at = i + 1 + (label ? label[0].length : 0);
    i = at - 1;
  }
  return out + text.slice(at);
}
// What ends the paragraph before it without a blank line: a bullet, a heading, a table's row or a quote.
const STARTS = /^\s*(?:[-*+]\s|\d{1,9}[.)]\s|#{1,6}\s|[|>])/,
  QUOTE = /^\s*>[\s>]*/;
const starts = (line, above) => STARTS.test(QUOTE.test(above) ? line.replace(QUOTE, "") : line);
function* runsOf(lines, skip) {
  const reads = (i) =>
    i < lines.length && lines[i].trim() && !skip?.has(i) && !FENCE.test(lines[i]) && lines[i].length < LONG;
  for (let i = 0, end; i < lines.length; i = end) {
    for (end = i + 1; reads(i) && reads(end) && !starts(lines[end], lines[end - 1]); end++);
    if (reads(i)) yield [i, end];
  }
}
// A picture written inside inline code stays an example, even when the
// opening backticks are a line above. Give both passes the same boundaries.
function wrappedSpans(lines, skip = null) {
  const wrapped = new Map();
  if (!lines.some((line) => line.includes("`")) || !lines.some((line) => /<|!\[/.test(line))) return wrapped;
  for (const [start, end] of runsOf(lines, skip)) {
    if (end === start + 1) continue;
    const spans = codeSpans(lines.slice(start, end).join("\n"));
    for (let i = start, offset = 0, n = 0; i < end && n < spans.length; i++) {
      const length = lines[i].length,
        next = offset + length;
      const local = [];
      while (n < spans.length && spans[n][0] < next) {
        const [from, to] = spans[n];
        local.push([Math.max(0, from - offset), Math.min(length, to - offset)]);
        if (to > next) break;
        n++;
      }
      if (local.length) wrapped.set(i, local);
      offset = next + 1;
    }
  }
  return wrapped;
}
function resolveNames(lines, names, skip) {
  if (!names.size) return;
  for (const [i, end] of runsOf(lines, skip)) {
    resolved(lines.slice(i, end).join("\n"), names)
      .split("\n")
      .forEach((line, n) => {
        lines[i + n] = line;
      });
  }
}

// Resolve names and strip comments before cutting a preview. Their ends can be below the fold.
function pageLines(text) {
  const { front, source } = splitFront(text),
    gone = new Set(),
    lines = withoutComments(source.split("\n"), gone),
    first = lines.findIndex((line) => line.trim());
  const above = front.split("\n").length - 1,
    opens = first >= 0 && /^# \S/.test(lines[first]);
  rewrite(lines, gone);
  return { front, lines, first, opens, above };
}

// The title stays in the draft as a heading.
export function draftBlocks(text, limit = Infinity) {
  const { front, lines, above } = pageLines(text);
  const body = lines.slice(0, Math.max(0, limit - above)).join("\n");
  return [...frontBlock(front), ...splitBlocks(body)];
}

// Any Markdown file as a page: its title when it opens with one, and its pieces. `titleLine` is
// where the title is in the file, counted from 1.
export function pageOf(text) {
  const { front, lines, first, opens, above } = pageLines(text);
  const title =
    opens && /^# /.test(lines[first]) ? plain(lines[first].slice(2).replace(/\s+#+\s*$/, "")) || null : null;
  if (title) lines[first] = "";
  const body = lines.join("\n");
  return {
    title,
    titleLine: title ? first + 1 + above : null,
    blocks: [...frontBlock(front), ...splitBlocks(body)],
    body,
    above,
  };
}

// The line of the file each piece starts on, counted from 1. Pieces stand in the file's order, so
// each is looked for after the one before it.
export function pieceLines({ blocks, body, above }) {
  const lines = body.split("\n");
  let next = 0,
    last = 1;
  return blocks.map((block) => {
    if (block.kind === "front") return last;
    const own = (block.line ?? block.text).split("\n"),
      first = own[0].trim();
    let at = next;
    while (at < lines.length && !lines[at].includes(first)) at++;
    if (at === lines.length) return last;
    next = at + own.length - 1;
    if (lines[next]?.trim() === own.at(-1).trim()) next++; // Else a picture shares that line.
    return (last = at + 1 + above);
  });
}

// What Copy takes from a doc or a section of it: enough for a person to know it and for a session to open it.
export const pageLink = (title, path) => `${title}: ${path}`;
export const sectionLink = (title, section, path) => `${title}, section "${section}": ${path}`;
// Words selected in a doc, on one line, so they can go in the middle of a sentence. Long ones keep how they start and
// end, which is enough to find them by. Not a line number: Docs never shows one, and the next save moves it.
// A quote mark in them is a single one, so the line's own still show where they end.
const AT_MOST = 140,
  FROM_START = 80,
  FROM_END = 40;
const single = (words) => words.replaceAll('"', "'");
export function inShort(words) {
  const all = [...single(words).replace(/\s+/g, " ").trim()];
  if (all.length <= AT_MOST) return all.join("");
  const starts = all
      .slice(0, FROM_START)
      .join("")
      .replace(/(?<=.{40}) \S*$/, ""),
    ends = all
      .slice(-FROM_END)
      .join("")
      .replace(/^\S{0,20} /, "");
  return `${starts.trim()} … ${ends.trim()}`;
}
export const quoteLink = (words, path, section = null) =>
  `"${inShort(words)}" (${path}${section ? `, "${single(section)}"` : ""})`;

const IMAGE = /!\[([^[\]]*)\]\((?:<([^<>]*)>|((?:[^()<>]|\([^()<>]*\))+?))(?:\s+"[^"]*")?\)/g;

// The pictures in a line, as their matches. Code spans are blanked at the same length, so one written as an example stays text.
export const imagesIn = (line, spans = undefined) =>
  line.includes("![") && line.length < LONG ? [...blanked(line, spans).matchAll(IMAGE)] : [];
// A table as it's drawn, and where `at` in its own text is there. A cell can't have a picture, and Herdr drew one as a "!" before its link, so
// it's only the link, to press. A space stands for the "!", and one with no words gets NAMELESS, which moves what comes after it. A row at a
// time, since `imagesIn` leaves a very long text alone and a lone backtick reaches no further than its row.
const NAMELESS = "Image",
  drawnTables = new WeakMap();
export function drawnTable(block) {
  if (!drawnTables.has(block)) {
    const moved = []; // Where each one with no words begins them.
    let start = 0;
    const rows = block.text.split("\n").map((row) => {
      const images = imagesIn(row);
      for (const { index, 1: alt } of images) if (!alt) moved.push(start + index + 2);
      start += row.length + 1;
      return images.reduceRight(
        (out, { index, 1: alt }) => `${out.slice(0, index)} [${alt ? "" : NAMELESS}${out.slice(index + 2)}`,
        row,
      );
    });
    const text = rows.join("\n");
    drawnTables.set(block, {
      block: text === block.text ? block : { ...block, text },
      at: (at) => at + NAMELESS.length * moved.filter((one) => one <= at).length,
    });
  }
  return drawnTables.get(block);
}

// A run of text as its paragraphs and list items, each with what is indented under it, since the
// page sets the space between pieces and Herdr's own gaps are too tight to read by. HTML and link
// definitions need the text around them, so those stay together.
const ITEM = /^( {0,3})(?:[-*+]|(\d+)[.)])[ \t]/;
// Which kind of list a piece is an item of, so two items of one list can be told from two lists.
export const listOf = (text) => {
  const item = ITEM.exec(text);
  return item && (item[2] ? "numbers" : "bullets");
};
function paragraphs(text) {
  if (/^(?:<[a-z!/]|\[[^\]]+\]:)/im.test(text)) return [text];
  const out = [];
  let list = null,
    next = 0,
    edge = 0;
  for (const part of splitAt(text, /\n(?:[ \t]*\n)+(?=\S)/g)) {
    for (const [index, line] of part.split("\n").entries()) {
      const item = ITEM.exec(line),
        number = Number(item?.[2]);
      // One set further in than the list's last item belongs to that item.
      const kind = list && item?.[1].length > edge ? null : listOf(line);
      // Inside a paragraph, a bullet or a 1 starts a list, and any other number is a word.
      const starts = kind && (index === 0 || list || !item[2] || number === 1);
      if (!starts) {
        if (index === 0) {
          out.push(line);
          list = null;
        } else out[out.length - 1] += `\n${line}`;
        continue;
      }
      // An item alone shows the number it was written with, so a list whose numbers don't count
      // up, like one that writes 1 on every item, stays whole for Herdr to number.
      if (kind === "numbers" && list === "numbers" && number !== next) {
        out[out.length - 1] += `${index ? "\n" : "\n\n"}${line}`;
        next = NaN;
        continue;
      }
      out.push(line);
      list = kind;
      next = number + 1;
      edge = item[1].length;
    }
  }
  return out.map((piece) => piece.trimEnd());
}

// The doc in pieces the page can lay out on its own: headings (so the outline can jump to
// them), tables, code, images (which markdown text can't draw), and
// the text between them. A piece's text is the doc's own, so a changed line can be found in it.
// A code block under a list item can be set in by more than a fence outside one may be, by what its item is
// and up to 3 more. Its lines, and the item's lines after it, lose that, or alone they'd read as plain code. One set in
// further is an example of a fence, and it and the lines as far in under it lose only what their item is set in by, so
// it stays one. One that starts on its item's own line stays with the item, since only Herdr can draw it there.
// Pictures on lines of their own with no empty line between them are a group, and each has its place in it as `nth`, from 0. Several on
// one line aren't, since those are meant to be seen side by side, but for two that each start with their name, like `![Before: …](a.png)
// ![After: …](b.png)`. Those are a pair, with that name as `side`, and Docs lays one over the other. Two badges from the web never are.
const SIDE = /^\s*([^:]{1,24}?)\s*(?::\s|:?\s*$)/,
  PLAINLY = /^(?:before|after)$/i;
function sidesOf(line, images) {
  if (images.length !== 2 || images.reduce((rest, [all]) => rest.replace(all, ""), line).trim()) return null;
  const names = images.map(([, alt, set, src]) => {
    const name = SIDE.exec(alt)?.[1] ?? "";
    return (alt.includes(":") || PLAINLY.test(name)) && isFile(set ?? src) ? plain(name) : "";
  });
  return names.every(Boolean) && names[0] !== names[1] ? names : null;
}
const isFile = (src) => !/^\s*(?:[a-z][a-z\d+.-]+:|\/\/)/i.test(src);
const DEEP = /^( {4,})(`{3,}|~{3,})/,
  LIST_ITEM = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+)\S/;
const lead = (line) => /^ */.exec(line)[0].length;
export function splitBlocks(body, onTable = null) {
  const blocks = [];
  let buf = [],
    kind = "text",
    fence = null,
    itemFence = null,
    edge = 0,
    items = [],
    inset = 0,
    example = false,
    resumed = false,
    lines = 0,
    tableAt = -1,
    pictured = -1; // The last line that was only a picture.
  const push = () => {
    const raw = buf.join("\n").replace(/^(?:[ \t]*\n)+/, "");
    // Until the closing fence is written even the last spaces are part of what Copy takes.
    const text = fence ? raw : raw.trimEnd();
    if (text && kind === "text") for (const part of paragraphs(text)) blocks.push({ kind, text: part });
    else if (text) {
      const block = { kind, text };
      if (kind === "table") onTable?.(block, tableAt);
      blocks.push(block);
    }
    buf = [];
    kind = "text";
  };
  // Herdr treats a bare carriage return as a line ending too. Don't let
  // it see a fence close on a line the splitter never saw.
  const source = body.split(/\r\n?|\n/),
    wrapped = body.includes("![") ? wrappedSpans(source) : null;
  for (const whole of source) {
    lines++;
    if (itemFence && pastItem(whole, edge, !buf.at(-1).trim())) itemFence = null;
    const inCode = fence || itemFence,
      deep = !inCode && DEEP.exec(whole),
      under = deep && items.findLast((at) => at <= deep[1].length);
    if (!inCode && whole.trim()) {
      const fenced = deep && deep[1].length - under <= 3;
      if (fenced) inset = deep[1].length;
      else if (lead(whole) < inset) inset = 0;
      example =
        !fenced && Boolean(deep || (example && lead(whole) >= (items.findLast((at) => at <= lead(whole)) ?? 0) + 4));
      const item = example ? undefined : LIST_ITEM.exec(whole)?.[1].length;
      // Past a code block in it, a list goes on with words, and "2." right after words isn't an item.
      if (item && resumed && items.length && kind === "text") {
        push();
        resumed = false;
      }
      items = items.filter((at) => at <= lead(whole));
      if (!items.length) resumed = false; // The list has ended.
      if (item) items.push(item);
    }
    const cut = example ? Math.min(inset, items.at(-1) ?? 0) : inset,
      line = cut ? whole.slice(Math.min(cut, lead(whole))) : whole,
      mark = FENCE.exec(line)?.[1];
    if (itemFence) {
      buf.push(line);
      if (ends(fenceEnd(line), itemFence)) itemFence = null;
      continue;
    }
    if (fence) {
      buf.push(line);
      if (ends(closing(line), fence)) {
        fence = null;
        push();
        resumed = items.length > 0;
      }
      continue;
    }
    if (mark) {
      push();
      kind = "code";
      fence = mark;
      buf.push(line);
      continue;
    }
    // Marks at the end close a heading only after a space, so "Learn C#" keeps its own.
    const heading = /^(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
    if (heading) {
      push();
      blocks.push({
        kind: heading[1].length <= 2 ? "h2" : "h3",
        text: plain(heading[2]),
        line,
        ...withCode(heading[2]),
      });
      continue;
    }
    if (line.startsWith("|")) {
      if (kind !== "table") {
        push();
        kind = "table";
        tableAt = lines - 1;
      }
      buf.push(line);
      continue;
    }
    if (kind === "table") push();
    itemFence = ITEM_FENCE.exec(line)?.[1] ?? null;
    if (itemFence) {
      edge = setIn(whole);
      buf.push(line);
      continue;
    }
    const spans = wrapped?.get(lines - 1),
      removed = whole.length - line.length;
    const images = imagesIn(
      line,
      removed && spans ? spans.map(([a, b]) => [Math.max(0, a - removed), b - removed]) : spans,
    );
    if (!images.length) {
      buf.push(line);
      continue;
    }
    const alone = images.length === 1 && line.trim() === images[0][0].trim(),
      above = alone && pictured === lines - 1 ? blocks.at(-1) : null,
      sides = sidesOf(line, images);
    if (above) above.nth ??= 0;
    if (alone) pictured = lines;
    let from = 0;
    for (const m of images) {
      const before = line.slice(from, m.index).trim();
      if (before) buf.push(before);
      push();
      blocks.push({
        kind: "image",
        alt: m[1],
        src: (m[2] ?? m[3]).trim(),
        text: line.slice(m.index, m.index + m[0].length),
        ...(above && { nth: above.nth + 1 }),
        ...(sides && { nth: images.indexOf(m), side: sides[images.indexOf(m)] }),
      });
      from = m.index + m[0].length;
    }
    if (line.slice(from).trim()) buf.push(line.slice(from).trim());
  }
  push();
  return blocks;
}

// Where a picture is from: a paragraph right under it that's only a link to the web. It's the last line of the picture's own words, small and on
// its left edge. A badge from the web over a link isn't one.
const ONLY_LINK = /^\[(?:[^[\]\\]|\\.)+\]\(https?:\/\/[^\s]+\)\.?$/;
export const isSource = (blocks, index) => {
  const { kind, text } = blocks[index] ?? {},
    above = blocks[index - 1];
  return (
    kind === "text" &&
    above?.kind === "image" &&
    !/^\s*(?:https?:)?\/\//i.test(above.src) &&
    ONLY_LINK.test(text.trim())
  );
};
// A code piece as its language, "" for none or for one that only says it's words, the `file` its first line
// names, like ```js title="nav.js" or ```js src/nav.js, or "", whether it `reads` as words rather than code, its code
// without the fences and without what they're set in by, and how many of its characters come after the opening fence.
// Every draw asks, so each piece is read once. `id` is the same for the same text, and `longest` is its
// longest line in letters, where a tab takes four and a wide one two.
const WORDS = /^(?:text|txt|plain|plaintext|markdown|md)$/i;
const TITLE = /(?:^|\s)(?:title|filename)=(?:"([^"]+)"|'([^']+)'|([^\s"']+))/,
  FILE = /^\S+\s+([^\s={}]*(?:\.[a-z]\w*|\/[^\s={}/]+))(?=\s|$)/i;
export const cells = (line) => [...line].reduce((n, c) => n + (c === "\t" ? 4 : c >= "\u2e80" ? 2 : 1), 0);
const read = new WeakMap();
// The first glance at a block of code in Docs, counting both fences.
export const FEW_LINES = 7;
export const isDraft = (block) => block.kind === "code" && /^(?:md|markdown)$/i.test(codeOf(block).language);
export function codeOf(block) {
  if (!read.has(block)) read.set(block, readCode(block));
  return read.get(block);
}
function readCode({ text }) {
  const lines = text.split("\n"),
    [, inset, fence, info] = /^( {0,3})(`{3,}|~{3,})([^\n]*)$/.exec(lines[0]),
    last = closing(lines.at(-1));
  const closed = lines.length > 1 && ends(last, fence),
    within = new RegExp(`^ {0,${inset.length}}`);
  const first = /^[^\s{]*/.exec(info.trim())[0],
    language = first.includes("=") ? "" : first;
  const file = (TITLE.exec(info)?.slice(1).find(Boolean) ?? FILE.exec(info.trim())?.[1] ?? "").trim(),
    kind = /^\S*\.(\w+)$/.exec(language || file)?.[1] ?? language;
  const code = lines.slice(1, closed ? -1 : undefined).map((line) => line.replace(within, ""));
  return {
    language: /^(?:text|txt|plain|plaintext)$/i.test(language) ? "" : language,
    file,
    reads: !kind || WORDS.test(kind),
    code: code.join("\n"),
    named: info.length,
    id: hash(text),
    longest: Math.max(0, ...code.map(cells)),
  };
}

export const FILLER = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "and",
  "with",
  "for",
  "to",
  "on",
  "its",
  "image",
  "picture",
  "screenshot",
]);
export const wordsOf = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// Whether an image's alt text says nothing of what's in it, like "Screenshot".
export const isFiller = (alt) => wordsOf(alt).every((word) => FILLER.has(word));

// A table's columns, each as the words in its cells, or none for any other piece. Every draw asks, so each is read once.
export const tableCells = (line) =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/);
const tables = new WeakMap();
export function columnsOf(block) {
  if (block.kind !== "table") return [];
  if (!tables.has(block)) {
    const rows = block.text
      .split("\n")
      .filter((_line, i) => i !== 1)
      .map(tableCells);
    tables.set(
      block,
      rows[0].map((_cell, i) => rows.map((row) => plain((row[i] ?? "").replace(/\\\|/g, "|").trim()))),
    );
  }
  return tables.get(block);
}

// Whether a table's first row says nothing. Markdown gives every table a header, so one that needs none is
// written with it blank.
export const headless = ({ kind, text }) => kind === "table" && /^[\s|]*$/.test(text.split("\n", 1)[0]);

// A link or image source as a full path, from the folder of the doc that holds it; null for
// anything with a web address or that isn't a path.
export function resolvePath(target, from) {
  let t = target.replace(/^file:\/\/\/?(?=[a-z]:)/i, "").replace(/^file:\/\//i, "");
  if (/^[a-z][a-z0-9+.-]+:/i.test(t)) return null;
  try {
    t = decodeURIComponent(t);
  } catch {
    /* a literal % in a name */
  }
  t = t.replace(/\\/g, "/");
  const parts = (/^([a-z]:)?\//i.test(t) ? t : `${from.slice(0, from.lastIndexOf("/"))}/${t}`).split("/"),
    out = [];
  for (const p of parts) {
    if (p === "..") {
      if (out.length > 1) out.pop();
    } else if (p !== ".") out.push(p);
  }
  return out.join("/");
}

// What a link to each heading calls it, by GitHub's rule: a second one of the same name ends in -1. Null for what isn't a heading.
const slugs = new WeakMap();
export function slugsOf(blocks) {
  if (slugs.has(blocks)) return slugs.get(blocks);
  const times = new Map(),
    all = blocks.map((b) => {
      if (b.kind !== "h2" && b.kind !== "h3") return null;
      const slug = b.text
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, "")
          .trim()
          .replace(/\s/g, "-"),
        n = times.get(slug) ?? 0;
      times.set(slug, n + 1);
      return n ? `${slug}-${n}` : slug;
    });
  slugs.set(blocks, all);
  return all;
}
// The heading a link that starts with a hash sign names, or -1.
export function sectionAt(blocks, link) {
  let want = link.slice(1);
  try {
    want = decodeURIComponent(want);
  } catch {
    /* a literal % */
  }
  return slugsOf(blocks).indexOf(want.toLowerCase());
}
// Where on its page such a link goes: a piece, -1 for the top, which its title has too, or null where there's nothing by that name.
export function sectionIn({ title, blocks }, link) {
  const at = sectionAt(blocks, link);
  if (at >= 0) return at;
  if (/^#(top)?$/i.test(link) || (title && sectionAt([{ kind: "h2", text: title }], link) === 0)) return -1;
  const named = blocks.findIndex(({ text }) =>
    ["id", "name"].some((as) => text?.includes(`<a ${as}="${link.slice(1)}"`)),
  );
  return named < 0 ? null : named;
}
// The same in a doc of ours. The TL;DR's heading is no section any more, but a link to it still works: its card is at the top.
const withTop = new WeakMap(); // One list for each doc, since `slugsOf` knows a doc by it.
export function sectionOf({ title = undefined, blocks, tldr = null }, link) {
  if (tldr && !withTop.has(blocks))
    withTop.set(
      blocks,
      blocks.map((block, i) => (i === tldr.at ? { ...block, kind: "h2" } : block)),
    );
  const all = tldr ? withTop.get(blocks) : blocks,
    at = sectionIn({ title, blocks: all }, link);
  return at !== null && at === tldr?.at ? -1 : at;
}

// Whether a PNG is the light copy picture.mjs (plugins/tc/skills/uat) writes beside a picture, by the words its note opens with. A photo of
// the light theme that a session saved under such a name isn't one, and its doc can show both.
export const isLightCopy = (b) =>
  String.fromCharCode(...b.slice(37, 72)).startsWith('iTXtherdr\0\0\0\0\0{"theme":"light"');

// An image's size in pixels from the start of its file, or null for a kind it can't read.
// Herdr gives an image no height until it has decoded it, so the page reserves the space.
export function imageSize(b) {
  const ascii = (at, n) => String.fromCharCode(...b.slice(at, at + n));
  const be = (at) => b[at] * 256 + b[at + 1],
    le = (at) => b[at] + b[at + 1] * 256;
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

// A video in a doc is written as a picture is. Docs plays one (tc-docs/clip.js), and a PDF has its first frame.
export const isVideo = (path) => /\.(?:mp4|m4v|mov|webm|mkv)$/i.test(path ?? "");
