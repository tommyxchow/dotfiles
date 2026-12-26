// The line a search found in a long text, for the row that shows it and for opening the text there. Only for what's drawn, since it reads the
// text. `thing` is one of the things of `Words`, and `found` what `look` gave (words.js). No host calls.

import { plain } from "./markdown.js";
import { WORD, formsOf } from "./word-forms.js";
import { spotsIn } from "./words.js";

// The lines one draw may look for, since those of twenty long docs at once would take longer than a letter's results should. `later` has the
// list drawn again, which then shows the rest.
const LINES_MS = 6;
export const linesFor = (later) => ({ since: null, later, isBehind: false });
// The same as lineOf, or undefined for one that comes with the next draw.
export function lineSoon(thing, found, draw) {
  if (!kept.get(found)?.has(thing)) {
    draw.since ??= Date.now();
    if (Date.now() - draw.since > LINES_MS) {
      if (!draw.isBehind) draw.later();
      draw.isBehind = true;
      return undefined;
    }
  }
  return lineOf(thing, found);
}

// Where the paragraph, list item, heading or table row around `at` starts and ends, since a file can
// wrap one over several lines.
const BLOCK = /^\s*(?:$|#+\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~)/,
  ALONE_ON_LINE = /^\s*(?:#+\s|\||```|~~~)/;
function around(body, at) {
  const endOf = (from) => {
    const end = body.indexOf("\n", from);
    return end < 0 ? body.length : end;
  };
  let top = body.lastIndexOf("\n", at - 1) + 1,
    end = endOf(at);
  while (top > 0 && !BLOCK.test(body.slice(top, endOf(top)))) {
    const above = body.lastIndexOf("\n", top - 2) + 1,
      line = body.slice(above, top - 1);
    if (!line.trim() || ALONE_ON_LINE.test(line)) break;
    top = above;
  }
  if (!ALONE_ON_LINE.test(body.slice(top, end)))
    while (end < body.length && !BLOCK.test(body.slice(end + 1, endOf(end + 1)))) end = endOf(end + 1);
  return [top, end];
}

const MOST = 80, // How many places of a word are looked at in one text.
  TRIES = 5, // How many lines it shows none of before it gives up, like an address in a link.
  READ = 6, // How many of the likeliest lines are read word by word.
  AROUND = 600, // How much of a huge paragraph is read, to each side.
  LEADS = 40,
  SAYS = 240;
const isPart = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const escaped = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The last few texts in small letters. The same ones come back at each letter that's typed, and a long one takes a while.
const LOWS = 12,
  lows = [];
function lowOf(thing) {
  const had = lows.find((one) => one.thing.deref() === thing);
  if (had) return had.low;
  const { text } = thing;
  let low = text.toLowerCase();
  if (low.length !== text.length) low = text; // A letter that lowercases to two would move every place after it.
  lows.push({ thing: new WeakRef(thing), low });
  if (lows.length > LOWS) lows.shift();
  return low;
}

// Where any of `names` is in the text, in order and up to MOST, or "side bar" for a typed "sidebar", which is in `splits`.
function placesOf(names, splits, low) {
  const places = [];
  for (const name of names) {
    let at = low.indexOf(name);
    for (let n = 0; at >= 0 && n < MOST; at = low.indexOf(name, at + name.length))
      if (!isPart(low[at - 1]) && !isPart(low[at + name.length])) {
        places.push(at);
        n++;
      }
  }
  for (const [a, b] of splits) {
    const both = new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped(a)}[^\\p{L}\\p{N}]+(?:${formsOf(b).map(escaped).join("|")})(?![\\p{L}\\p{N}])`,
      "gu",
    );
    for (const m of low.matchAll(both)) places.push(m.index);
  }
  return places.sort((a, b) => a - b).slice(0, MOST);
}
// Where the lines of a text are that have the most of the typed words, the best first. They're looked for around the rarest of them, so many of
// another one hide nothing, and around the others only where those show nothing.
function* linesOf(low, thing, { typed, tells, names, splits }) {
  // Only the forms that are in it. Going through a long text for each of a hundred takes longer than a draw may.
  const its = typed.map((_one, i) => (tells[i] ? thing.from.those(thing, names[i]) : [])),
    ranks = its
      .map((names, i) => placesOf(names, tells[i] ? splits[i] : [], low))
      .filter((places) => places.length)
      .sort((a, b) => a.length - b.length);
  if (ranks.length < 2) return yield* (ranks[0] ?? []).slice(0, TRIES);
  for (const places of ranks) {
    const lines = [];
    let past = -1;
    for (const place of places) {
      if (place < past) continue; // On the line before.
      const end = low.indexOf("\n", place);
      past = end < 0 ? low.length : end;
      const from = Math.max(low.lastIndexOf("\n", place) + 1, place - AROUND),
        line = low.slice(from, Math.min(past, place + AROUND)),
        has = its.filter((names) => names.some((name) => line.includes(name))).length;
      lines.push({ place, from, line, has });
    }
    // Whether each is a word there by itself, and stands beside the one typed before it, is read only of the likeliest.
    const read = lines
      .sort((a, b) => b.has - a.has || a.from - b.from)
      .slice(0, READ)
      .map(({ place, from, line }) => {
        const had = new Set();
        let beside = 0,
          at = null,
          before = null,
          last = 0;
        for (const { 0: word, index } of line.matchAll(WORD)) {
          let is = null;
          for (let i = 0; i < its.length; i++)
            if (its[i].includes(word)) {
              had.add((is = i));
              at ??= from + index;
              if (before === i - 1) {
                if (!beside) at = from + last;
                beside++;
              }
              break;
            }
          before = is;
          last = index;
        }
        return { at: at ?? place, has: had.size, beside };
      });
    yield* read
      .sort((a, b) => b.has - a.has || b.beside - a.beside || a.at - b.at)
      .slice(0, TRIES)
      .map(({ at }) => at);
  }
}

const ESCAPES = /(`[^`]*`)|\\([!-/:-@[-`{-~])/g; // "41\." reads "41.", apart from code.

const kept = new WeakMap(); // By what was found, then by the thing.
// The best line, as { line, says, spots }: the one with the most of the words, where they stand together if they do. `line` is its number
// in the text from 1, `says` its words from a little before the found ones, without Markdown's marks, and `spots` where those are in it.
// Null with none that shows.
export function lineOf(thing, found) {
  if (!kept.has(found)) kept.set(found, new Map());
  const its = kept.get(found);
  if (!its.has(thing)) its.set(thing, best(thing, found));
  return its.get(thing);
}
function best(thing, found) {
  const { text, title } = thing;
  for (const at of linesOf(lowOf(thing), thing, found)) {
    const [top, end] = around(text, at),
      from = Math.max(top, at - AROUND);
    const block = text.slice(from, Math.min(end, at + AROUND)),
      says = plain(
        (/^\s*\|/.test(block) ? block.replace(/^\s*\|\s*|\s*\|\s*$/g, "").replace(/\s*\|\s*/g, ", ") : block)
          .replace(/\n\s*/g, " ")
          .replace(/^\s*(?:#+|[-*+]|\d+[.)]|>)\s+/, "")
          .replace(ESCAPES, (_all, code, sign) => code ?? sign),
      );
    if (says === title) continue; // It's over the line already.
    const spots = spotsIn(says, found);
    if (!spots.length) continue;
    // Where words stand together, since a long line can have one of them early on by itself.
    const near = spots.findIndex(([, to], i) => spots[i + 1]?.[0] - to < 3),
      hit = spots[Math.max(0, near)][0],
      space = hit > LEADS ? says.indexOf(" ", hit - LEADS) : -1,
      start = hit <= LEADS ? 0 : space >= 0 && space < hit ? space + 1 : hit,
      lead = start || from > top ? "…" : "",
      said = `${lead}${says.slice(start, start + SAYS)}`;
    return {
      get line() {
        return text.slice(0, at).split("\n").length;
      },
      says: said,
      spots: spotsIn(said, found),
    };
  }
  return null;
}
