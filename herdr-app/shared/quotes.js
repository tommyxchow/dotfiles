// Typewriter quote marks drawn as the curly ones a serif is made with, on Docs' pages. Only what's drawn changes: each mark is one
// letter for one letter, so a place in the drawn words is the same place in the doc, for find, comments and what's new. What's
// selected is handed on, and copied, with the marks the doc has (`exactly`).
//
// `curly` takes Markdown. It leaves alone what's code, a link's address, HTML and a path, a mark with a backslash before it, feet
// and inches, one with a letter on both sides of it that isn't an apostrophe, as in Hebrew, one that closes what „ opened, and both
// around a bare web address, since Herdr would take a curly one as the address's last letter.

import { LONG, outsideCode, overSpans, plain } from "./markdown.js";
import { COPY, HOLD, UNSEEN as HIDDEN, holdsIn } from "./pretty.js";

const MARK = /["']/g,
  hide = (s) => HIDDEN.repeat(s.length);
const NOT_WORDS = [
  /(?<=\])\((?:<[^<>\n]*>|(?:[^()<>\s]|\([^()\s]*\))*)(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g, // Where a link goes, and its title.
  /<\/?[a-z!][^<>]*>/gi,
  /^ {0,3}\[[^[\]]+\]:.*$/gm, // An address by name.
];
// What starts a paragraph of its own without a blank line over it, so a mark left open doesn't reach into it.
const STARTS = /^\s*(?:[-*+]\s|\d{1,9}[.)]\s|#{1,6}\s|[|>])/;
const LETTER = /[\p{L}\p{N}]/u,
  DIGIT = /\d/,
  SPACE = /\s/;
const UNSEEN = new Set([HIDDEN, "*", "_", "~", "[", "]", '"', "'", "“", "”", "‘", "’"]),
  OPENS = new Set([..."({<|–—-/¿¡„‚«‹"]),
  BETWEEN = new Set([...",;:"]), // One right after these opens too, as in "a","b", but not where it closes what they end.
  CLOSES = new Set([...")}>|–—-/.,;:!?…»›"]),
  EITHER = new Set([..."–—-/.,;:!?…"]); // One of these can start what's quoted too: ".env", "/clear", "…and so on".
// A word that starts with an apostrophe because letters are missing there: '24, 'em, rock 'n' roll.
const SHORTENED = /^(?:\d\d(?:s|th)?|tis|twas|em|til|cause|bout|n|cuz|nuff|round)(?![\p{L}\p{N}])/iu;
const CLOSED = /[^\s'"]['"]?'(?![\p{L}\p{N}])/gu, // What a mark that could close another is the end of.
  ADDRESS = /https?:\/\/|www\./i;
const PATH = /^(?:~|\.{1,2}|[a-z]:)?[\\/]|[\\/].*[\\/]|^[a-z][a-z+.-]*:\/\/|\.[a-z][a-z0-9]{0,4}$/i,
  EDGE = new Set([...UNSEEN, ..."()<>{}.,;:!?…|"]);

// One paragraph, `seen`, with what isn't words put out of sight.
function curled(seen) {
  const out = [...Array(seen.length).keys()].map((i) => seen[i]); // By UTF-16 unit, as Herdr counts.
  // The letter that shows on each side of each place.
  const befores = [],
    afters = Array(seen.length);
  for (let i = 0, last = " "; i < seen.length; i++) {
    befores.push(last);
    if (!UNSEEN.has(seen[i])) last = seen[i];
  }
  for (let i = seen.length - 1, last = " "; i >= 0; i--) {
    afters[i] = last;
    if (!UNSEEN.has(seen[i])) last = seen[i];
  }
  // Marks inside a path, as in ~/it's/here.md, but not those around one, and marks in or right after a bare address.
  const inPath = new Set(),
    inAddress = new Set();
  for (const { 0: word, index } of seen.matchAll(/\S+/g)) {
    if (word.search(MARK) < 0) continue;
    let from = 0,
      to = word.length;
    while (from < to && EDGE.has(word[from])) from++;
    while (to > from && EDGE.has(word[to - 1])) to--;
    const path = PATH.test(word.slice(from, to)),
      address = word.search(ADDRESS);
    for (const mark of word.matchAll(MARK)) {
      if (address >= 0 && mark.index > address) inAddress.add(index + mark.index);
      else if (path && mark.index >= from && mark.index < to) inPath.add(index + mark.index);
    }
  }
  const closes = seen.includes("'") ? ([...seen.matchAll(CLOSED)].at(-1)?.index ?? -1) : -1; // The last that could close one.
  const row = seen.trimStart().startsWith("|");
  let double = null, // What's open: "own" for one of these, "left" for one whose other end stays as it is.
    single = null;
  const opened = {}; // Where the last of each was opened.
  const close = (i, curly) => {
    if (!inAddress.has(i)) out[i] = curly;
    else if (opened[seen[i]] !== undefined) out[opened[seen[i]]] = seen[i];
    opened[seen[i]] = undefined;
  };
  for (let i = 0; i < seen.length; i++) {
    const c = seen[i];
    if (c === "|" && row) double = single = null; // Another cell.
    else if (c === "„") double = "left";
    else if (c === "‚") single = "left";
    else if (c === "“") double = double === "left" ? null : "own"; // „So“ closes with it.
    else if (c === "‘") single = single === "left" ? null : "own";
    else if (c === "”") double = null;
    if ((c !== '"' && c !== "'") || inPath.has(i) || seen[i - 1] === c || seen[i + 1] === c) continue; // Two in a row are an empty pair.
    const before = befores[i],
      after = afters[i],
      starts =
        SPACE.test(before) ||
        OPENS.has(before) ||
        (!(c === '"' ? double : single) && BETWEEN.has(before) && !SPACE.test(after)),
      ends = SPACE.test(after) || CLOSES.has(after),
      follows = !SPACE.test(before) || seen[i - 1] === HIDDEN, // As after "<name>", which reads as HTML.
      measures = DIGIT.test(before),
      faces = (open) => starts && (!ends || (!open && EITHER.has(after)));
    if (c === '"') {
      if (before === "=" && !double) double = "left";
      else if (double === "left") double = null;
      else if (faces(double)) {
        if (inAddress.has(i)) continue;
        out[i] = "“";
        double = "own";
        opened[c] = i;
      } else if (double || (!starts && ends && !measures)) {
        close(i, "”");
        double = null;
      }
      continue;
    }
    if (before === "=" && !single) single = "left";
    else if (single === "left" && ends) single = null;
    else if (faces(single)) {
      if (inAddress.has(i)) continue;
      const rest = seen.slice(i + 1, i + 12),
        short = SHORTENED.exec(rest)?.[0],
        opens = short ? !/^n$/i.test(short) && rest[short.length] === "'" : closes > i;
      out[i] = opens ? "‘" : "’";
      if (opens) {
        single = "own";
        opened[c] = i;
      }
    } else if (!starts && !ends && (!single || LETTER.test(before))) {
      if (!(measures && DIGIT.test(after)) && LETTER.test(before) && !inAddress.has(i)) out[i] = "’";
    } else if (single ? follows : !starts && !measures) {
      close(i, "’");
      single = null;
    }
  }
  return out;
}

// Each paragraph with words in it: where it starts, and it with what isn't words put out of sight.
function* paragraphs(text) {
  const lines = text.split("\n"),
    words = new Set(outsideCode(lines)),
    starts = [];
  for (let i = 0, at = 0; i < lines.length; at += lines[i++].length + 1) starts.push(at);
  const reads = (i) => words.has(i) && lines[i].trim() && lines[i].length < LONG;
  for (let from = 0, to; from < lines.length; from = to) {
    to = from + 1;
    if (!reads(from)) continue;
    while (to < lines.length && reads(to) && !STARTS.test(lines[to])) to++;
    const written = lines.slice(from, to).join("\n");
    // Code reads as a word, so a mark beside it still opens or closes. One with a backslash is meant as it is.
    const seen = NOT_WORDS.reduce(
      (s, pattern) => s.replace(pattern, hide),
      overSpans(written, (s) => "x".repeat(s.length)).replace(/\\["']/g, "xx"),
    );
    yield [starts[from], seen, written];
  }
}

function curl(text) {
  const out = text.split("");
  for (const [start, seen] of paragraphs(text))
    if (seen.search(MARK) >= 0)
      for (const [i, c] of curled(seen).entries()) if (seen[i] === '"' || seen[i] === "'") out[start + i] = c;
  return out.join("");
}

// Each text is worked out once, and every draw after that takes it from here: about eight screens of a page, so more than are drawn.
const KEPT = 400,
  once = (make) => {
    const kept = new Map();
    return (text) => {
      let known = kept.get(text);
      if (known === undefined) {
        known = make(text);
        kept.set(text, known);
        if (kept.size > KEPT) kept.delete(kept.keys().next().value);
      }
      return known;
    };
  };
const curls = once(curl);
export const curly = (text) => (!text || (!text.includes('"') && !text.includes("'")) ? text : curls(text));

// What starts an item or a quote, which isn't one of its words.
const LEAD = /^(?:\s*(?:[-*+]|\d{1,9}[.)]|>)\s+(?:\[[ xX]\]\s+)?)+/;
// The same letters with the last words of each paragraph and item held together (pretty.js). A table's cells stay as they are, since a
// column can be narrower than two words. A line that ends by hand reads on, so its end counts as a space.
// Lines that mean something by where they stand: under a heading or a table's first row, a rule, and around a formula.
const SHAPES = /^[ \t]*(?:=+|(?:[-*_][ \t]*)+|[-:| \t]*\|[-:| \t]*|\$\$.*)[ \t]*$/m,
  QUOTED = /^\n(?: {0,3}>)+[ \t]*(\S.*)/; // Another line of the same quote, whose last one is its end.
const holds = once((text) => {
  let out = text;
  for (const [start, seen] of paragraphs(text)) {
    if (/^\s*\|/.test(seen) || SHAPES.test(seen)) continue;
    const more = /^\s*>/.test(seen) && QUOTED.exec(text.slice(start + seen.length))?.[1];
    if (more && !STARTS.test(more)) continue;
    const words = seen.replace(/(?<=[^\s\\])\n(?=\S)/g, " ");
    for (const at of holdsIn(words, undefined, LEAD.exec(seen)?.[0].length ?? 0))
      out = out.slice(0, start + at) + HOLD + out.slice(start + at + 1);
  }
  return out;
});
export const heldWords = (text) => (text?.includes(" ") ? holds(text) : text);
// A paragraph of Markdown as a page draws it.
export const neat = (text) => heldWords(curly(text));
// A heading's words as a page draws them, without its Markdown. One with code in it is curled first, while it's known what the code is.
export const curlyHeading = ({ text = undefined, written }) => (written ? plain(curly(written)) : curly(text));

// What's selected in words drawn as `shown`, out of `drawn`, hands on the marks of `source`, which has the same letters otherwise, with
// the words as they're drawn as `drawn`. The marks come in the same order in all of them, so each is found by how many were drawn before it.
const CURLY = /[“”‘’]/g,
  NAMED = /&nbsp;/gi;
// Where each no-break space of `drawn` is, one by name too, but for that in code, which is drawn as it's written.
const holdsOf = (drawn) => {
  const out = [...drawn.matchAll(/\u00a0/g)].map(({ index }) => index);
  if (drawn.search(NAMED) >= 0)
    for (const [start, seen] of paragraphs(drawn))
      for (const { index } of seen.matchAll(NAMED)) out.push(start + index);
  return out.sort((a, b) => a - b);
};
const ENTITY = /&(?:[lr][sd]quo|#(?:8216|8217|8220|8221|x201[89cd]));/gi; // One written by name is drawn as a mark too.
// Each curly mark that shows when `drawn` is drawn, as [where, which], and null for `which` where it's one by name.
function marksIn(drawn) {
  const out = new Set();
  let named = [];
  for (const [start, seen, written] of paragraphs(drawn)) {
    for (const { index } of written.matchAll(CURLY)) if (seen[index] === HIDDEN) out.add(start + index);
    named = named.concat([...seen.matchAll(ENTITY)].map(({ index }) => [start + index, null]));
  }
  const marks = [...drawn.matchAll(CURLY)].flatMap(({ 0: c, index }) => (out.has(index) ? [] : [[index, c]]));
  return named.length ? [...marks, ...named].sort(([a], [b]) => a - b) : marks;
}
export const exactly = (onSelect, source, drawn, shown = drawn) =>
  !onSelect || source === drawn
    ? onSelect
    : (found, cx) => {
        if (!found) return onSelect(found, cx);
        const from = found.range?.start ?? Math.max(0, shown.indexOf(found.text)),
          marks = shown === drawn ? marksIn(drawn) : [...drawn.matchAll(CURLY)].map(({ 0: c, index }) => [index, c]);
        let n =
          shown === drawn ? marks.filter(([at]) => at < from).length : (shown.slice(0, from).match(CURLY)?.length ?? 0);
        const own = (c) => {
          const [at, mark] = marks[n++] ?? [];
          return mark === c ? source[at] : c;
        };
        // Its spaces are the doc's too, but for one the doc holds itself.
        const spaces = shown === drawn && drawn.includes(HOLD) ? holdsOf(drawn) : [];
        let space = spaces.filter((at) => at < from).length;
        const ours = (hold) => {
          const at = spaces[space++];
          return at === undefined || source[at] === HOLD || source[at] === "&" ? hold : " ";
        };
        const text = found.text.replace(CURLY, own);
        onSelect(
          { ...found, drawn: found.drawn ?? found.text, text: spaces.length ? text.replace(/\u00a0/g, ours) : text },
          cx,
        );
      };

// Ctrl+C and ⌘C over a page copy what `words()` gives, and nothing where that's null. All of it has to come from there, since Herdr
// doesn't go on to its own copy once a press of ours was heard, even with `propagate` (0.1.21). `bindCopy` is called once for a panel, as it starts.
export const PAGE = "TcPage";
export const bindCopy = (cx) =>
  cx.bind_keys(
    ["ctrl-c", "cmd-c"].flatMap((keystroke) =>
      [PAGE, `${PAGE} > TextView`].map((context) => ({ keystroke, action: COPY, context })),
    ),
  );
export const copiesExactly = (words) => (el) =>
  el.key_context(PAGE).on_action(COPY, (_e, cx) => {
    const exact = words();
    if (exact !== null) cx.write_to_clipboard(exact);
  });
