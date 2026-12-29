// Where any words in a paragraph are, laid out by Herdr itself. It draws a paragraph as one text and never says where a letter lands, so the
// same words are laid out again, unseen, up to some of the places a line can end. How tall each comes out says which line it ends on, and how
// wide a piece of a line is says how far in it starts. That's Herdr's own layout, so it holds for any font, size, zoom and width, and
// nothing here guesses at letters: a guess only says which few places to ask about first. link-spots.js finds links with it, and
// soft-marks.js what changed and what a search found. No host calls: the caller lays things out.

import { breaksIn } from "./code-colors.js";
import { textEm } from "./lines.js";

export const LINK =
  /\[((?:[^[\]\\]|\\.|\[(?:[^[\]\n]|\[[^[\]\n]*\])*\])*)\]\(\s*(<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))+)((?:\s+(?:"[^"]*"|'[^']*'))?\s*)\)/y;
const CODE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/y,
  AUTO = /<(https?:\/\/[^\s<>]+)>/y,
  BARE = /https?:\/\/[^\s<>]*[^\s<>.,:;!?'")\]*_]/y,
  STRONG = /(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1(?![*_])/y;
const ITEM = /^ {0,3}(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
// A list's item further in than the first, or after it, at the start of a line.
const NEXT_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
// What this can't lay out in pieces: a picture or HTML in the words, a link by a name, or a line that ends where it's told to. And in one
// item, a second paragraph or a list under it.
const NOT = /!\[|<[a-z/!]|\]\[|^\s*\[[^\]]+\]:|\\\n|  \n|^\s*(?:>|#|```|~~~|\|)/im,
  NOT_ONE = /\n[ \t]*\n|\n\s*(?:[-*+]|\d+[.)])\s/;

// A list with others in it as its items, each { before, words }: what's over it, just as it's written, and its own with its bullet. Anything
// else is one item with nothing over it.
export function itemsOf(source) {
  const items = [];
  let at = 0;
  for (const line of source.split("\n")) {
    if (!items.length || (ITEM.test(source) && NEXT_ITEM.test(line)))
      items.push({ before: source.slice(0, at), words: line });
    else items.at(-1).words += `\n${line}`;
    at += line.length + 1;
  }
  return items;
}

// The two that read a paragraph for `runsOf`. On their own, since a function made at each call that calls itself stays in memory until the
// engine clears.
// `at` is where the text is in the source, and a run's `cuts` say so for its letters: [place in it, place in the source] for each stretch.
const add = (runs, text, open, close, url, at) => {
  const last = runs.at(-1);
  if (last && last.open === open && last.close === close && last.url === url && !open.endsWith("`")) {
    const [own, its] = last.cuts.at(-1);
    if (its + last.text.length - own !== at) last.cuts.push([last.text.length, at]);
    last.text += text;
  } else if (text) runs.push({ text, open, close, url, cuts: [[0, at]] });
};
const read = (runs, words, open, close, url, over) => {
  for (let at = 0; at < words.length;) {
    const is = (pattern) => {
      pattern.lastIndex = at;
      return pattern.exec(words);
    };
    let found;
    if (words[at] === "\\" && at + 1 < words.length) {
      add(runs, words.slice(at, at + 2), open, close, url, over + at);
      at += 2;
      continue;
    }
    if ((found = is(CODE))) add(runs, found[2], open + found[1], found[1] + close, url, over + at + found[1].length);
    else if (!url && (found = is(LINK)))
      read(
        runs,
        found[1],
        `${open}[`,
        `](${found[2]}${found[3] ?? ""})${close}`,
        found[2].replace(/^<|>$/g, ""),
        over + at + 1,
      );
    else if (!url && (found = is(AUTO))) add(runs, found[1], open + "<", ">" + close, found[1], over + at + 1);
    else if (!url && (found = is(BARE))) add(runs, found[0], open, close, found[0], over + at);
    else if (!(/[_\w]/.test(words[at - 1] ?? "") && words[at] === "_") && (found = is(STRONG)))
      read(runs, found[2], open + found[1], found[1] + close, url, over + at + found[1].length);
    else {
      add(runs, words[at], open, close, url, over + at);
      at++;
      continue;
    }
    at += found[0].length;
  }
};

// Any words in runs that are written alike, whether they can be laid out in pieces or not.
export const readRuns = (words) => {
  const runs = [];
  read(runs, words, "", "", null, 0);
  return runs;
};

// A paragraph as `{ lead, runs, text }`: its bullet or number, and its words in runs that are written alike, each { text, open, close, url }.
export function runsOf(source) {
  const lead = NEXT_ITEM.exec(source)?.[0] ?? "",
    said = source.slice(lead.length);
  if (NOT.test(said) || NOT_ONE.test(said)) return null;
  const runs = [];
  read(runs, said, "", "", null, lead.length);
  return { lead, runs, text: runs.map((run) => run.text).join("") };
}
// A place in a paragraph's source as one in its `text`. One on the marks around a word is at that word's edge.
export function placeIn({ runs, text }, at) {
  let over = 0;
  for (const run of runs) {
    for (const [i, [own, its]] of run.cuts.entries()) {
      const long = (run.cuts[i + 1]?.[0] ?? run.text.length) - own;
      if (at < its + long) return over + own + Math.max(0, at - its);
    }
    over += run.text.length;
  }
  return text.length;
}

// The Markdown of its words from one place in `text` to another. Blanks at the end of a run go outside its marks, or they'd be read as letters.
export function slice({ runs }, from, to) {
  let at = 0,
    out = "";
  for (const { text, open, close } of runs) {
    const part = text.slice(Math.max(0, from - at), Math.max(0, to - at)),
      [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
    out += words ? before + open + words + close + after : part;
    at += text.length;
  }
  return out.trim();
}

// Words from the middle of a paragraph, laid out by themselves: a sign in front, like ">" or "-", would be read as a quote or a list there.
const alone = (words) => words.replace(/^(?=[>#+*=-](?![*])(?:\s|$|[>=-]))|(?<=^\d{1,9})(?=[.)](?:\s|$))/, "\\");

// The places a line may end in, which count a curly quote as a straight one and any letter past those as a letter.
const placesIn = (text) =>
  breaksIn(
    text
      .replace(/[^\S\u00a0]/g, " ") // No line ends at a no-break space (pretty.js).
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^ -~]/g, "a"),
  );

const PASS = 40, // How many are laid out in one draw,
  LETTERS = 6000, // and how much of a list they may have over them.
  MOST = 240; // Places in one paragraph, past which its words aren't looked for: about 200 words up to the last that's asked about.

// Longer than any bullet's inset, so the widest line of a list is the one it's on.
const RULE = "m".repeat(24);
// What sets how far in each item stands: its bullet and those of the items it's in. A number counts on from those over it, so where there is
// one it's the bullets of the whole list up to there. In one pass, since a list can be long.
function insetsOf(items) {
  const chain = [],
    inOf = (lead) => /^[ \t]*/.exec(lead)[0].length;
  let all = "";
  return items.map(({ words }) => {
    const lead = NEXT_ITEM.exec(words)?.[0];
    if (!lead) return "";
    while (chain.length && inOf(chain.at(-1)) >= inOf(lead)) chain.pop();
    chain.push(lead);
    all += all ? `i\n${lead}` : lead;
    return chain.some((one) => /\d/.test(one)) ? all : chain.join("i\n");
  });
}
// All of them laid out, a few in each draw.
async function inDraws(all, lay) {
  const sizes = [];
  for (let i = 0, next = 0; i < all.length; i = next) {
    for (let letters = 0; next < all.length && next < i + PASS && (next === i || letters < LETTERS); next++)
      letters += all[next].words.length;
    sizes.push(...(await lay(all.slice(i, next))));
  }
  return sizes;
}

// Which places to ask about: those a line most likely starts at, and the next one on both sides, since a guess is a letter or two off. `px` is
// how wide the whole text came out on one line, which says what a letter of this very text takes.
function likely(text, places, room, px) {
  const each = px / Math.max(0.1, textEm(text)),
    near = new Set();
  let start = 0,
    wide = 0,
    from = 0;
  for (const [i, at] of places.entries()) {
    const part = textEm(text.slice(from, at)) * each;
    if (wide + part > room && from > start) {
      for (const k of [i - 2, i - 1, i, i + 1]) if (places[k] !== undefined) near.add(places[k]);
      start = from;
      wide = 0;
    }
    wide += part;
    from = at;
  }
  near.add(places[0]);
  near.add(places.at(-1));
  return [...near].sort((a, b) => a - b);
}
// Where each line starts, from how tall the text came out up to each of `ends`, or null where two of those are too far apart to say. `every`
// is all the places there are.
function startsOf(ends, tall, one, every) {
  const starts = [0],
    lineAt = (i) => Math.round((tall[i] - one) / one);
  if (lineAt(0) !== 0) return null;
  for (let i = 1; i < ends.length; i++) {
    const line = lineAt(i),
      over = line - lineAt(i - 1);
    if (!over) continue;
    if (over !== 1 || every.indexOf(ends[i]) !== every.indexOf(ends[i - 1]) + 1) return null;
    starts[line] = ends[i - 1];
  }
  return starts;
}

// Finds the boxes of some words, one for each line they're on, as { ref, x, y, width, height, first, last }. `lay(list)` gives the size of each
// { words, wide } laid out, and `pick(said, before)` the ranges to look for in a paragraph as runsOf has it, each { from, to } with whatever else its `ref`
// is told by. An item in a list is laid out under all that's over it, as it's drawn, so its place in the list comes with it. `room` is how
// wide the paragraph is drawn, and with it only a few places are laid out. An empty range gets a box with no width, and what can't be laid
// out in pieces gives null.
export async function boxesOf(source, pick, lay, room = null) {
  if (NOT.test(source)) return null;
  const every = itemsOf(source),
    insets = insetsOf(every);
  const items = every.flatMap(({ before, words }, i) => {
    const said = runsOf(words),
      ranges = said ? pick(said, before, words) : [];
    if (!ranges.length) return [];
    const all = [...placesIn(said.text), said.text.length],
      end = Math.max(...ranges.map(({ to }) => to)),
      last = all.findIndex((at) => at >= end);
    return [
      {
        said,
        ranges,
        before,
        inset: said.lead && insets[i],
        all: all.slice(0, last + 1),
        top: 0,
        starts: null,
        ends: null,
      },
    ];
  });
  if (!items.length) return [];
  // Herdr wraps a word whose space no longer fits, and Markdown drops one at the end, so what's laid out has one that stays.
  const fits = (said, to) => slice(said, 0, to) + (/\s/.test(said.text[to - 1] ?? "") ? "\u00a0" : "");
  // The words over an item only move it down, so they're laid out once, for its place, and its lines are found with the bullets alone.
  const upTo = (some) =>
    some.flatMap(({ said, before, inset, ends }) => [
      { words: before + said.lead + fits(said, ends[0]), wide: false },
      ...ends.map((to) => ({ words: inset + fits(said, to), wide: false })),
    ]);
  const settle = (some, sizes) => {
    for (const item of some) {
      const [over, ...tall] = sizes.splice(0, item.ends.length + 1).map(({ height }) => height);
      item.top = over - one;
      item.starts = startsOf(
        item.ends,
        tall.map((height) => height - tall[0] + one),
        one,
        item.all,
      );
    }
  };
  const tooMany = (some) => some.reduce((sum, { ends }) => sum + ends.length, 0) > MOST;
  const whole = (some) => {
    for (const item of some) item.ends = item.all;
    return tooMany(some);
  };
  if (!room && whole(items)) return null;
  const leads = [...new Set(items.map(({ inset }) => inset).filter(Boolean))],
    [ruled, line, ...rest] = await inDraws(
      [
        { words: RULE, wide: true },
        { words: RULE.slice(0, 1), wide: true },
        ...leads.map((lead) => ({ words: lead + RULE, wide: true })),
        ...(room ? items.map(({ said, all }) => ({ words: slice(said, 0, all.at(-1)), wide: true })) : upTo(items)),
      ],
      lay,
    ),
    one = line.height,
    ins = rest.splice(0, leads.length).map(({ width }) => width - ruled.width),
    insetOf = (inset) => (inset ? ins[leads.indexOf(inset)] : 0);
  if (!room) settle(items, rest);
  else {
    for (const [i, item] of items.entries())
      item.ends = likely(item.said.text.slice(0, item.all.at(-1)), item.all, room - insetOf(item.inset), rest[i].width);
    if (tooMany(items)) return null;
    settle(items, await inDraws(upTo(items), lay));
    const unsure = items.filter(({ starts }) => !starts);
    if (whole(unsure)) return null;
    if (unsure.length) settle(unsure, await inDraws(upTo(unsure), lay));
  }
  const parts = [];
  for (const { said, ranges, inset, top, starts } of items) {
    const { text } = said;
    if (!starts) return null; // A word too long for a line, which breaks anywhere.
    for (const ref of ranges) {
      const own = [];
      starts.forEach((start, line) => {
        const next = starts[line + 1] ?? Infinity,
          from = Math.max(ref.from, start),
          to = Math.min(ref.to, next),
          empty = ref.from === ref.to && ref.from >= start && ref.from < next;
        if (empty || text.slice(from, to).trim())
          own.push({
            ref,
            y: top + line * one,
            inset,
            upTo: start ? alone(slice(said, start, to)) : slice(said, start, to),
            words: alone(slice(said, from, to)),
          });
      });
      own.forEach((part, i) => Object.assign(part, { first: i === 0, last: i === own.length - 1 }));
      parts.push(...own);
    }
  }
  const sizes = await inDraws(
    parts.flatMap(({ upTo, words }) => [
      { words: upTo, wide: true },
      { words, wide: true },
    ]),
    lay,
  );
  return parts.map(({ ref, y, inset, upTo, words, first, last }, i) => {
    const width = words ? sizes[2 * i + 1].width : 0;
    return {
      ref,
      x: insetOf(inset) + (upTo ? sizes[2 * i].width : 0) - width,
      y,
      width,
      height: one,
      first,
      last,
    };
  });
}
