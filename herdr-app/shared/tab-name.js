// A tab's name in the window and in Docs. Only a × taking room from the name fades the letters before it.
// Where another tab in the row would read the same, it skips from its start to the word where the two part, with dots between:
// "Changes…four diff" beside "Changes…diff logic", and "check…review". A fade there would join the two into a word that isn't one.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { TEXT } from "./look.js";
import { forFont, textEm } from "./lines.js";

// With its accents, and an emoji of several parts whole, like a flag.
const LETTER = /\p{Regional_Indicator}{2}|.(?:\u200d.|[\p{M}\u{1f3fb}-\u{1f3ff}])*/gsu;
const lettersOf = (name) => name.match(LETTER) ?? [];
export const firstLetters = (name, many) => lettersOf(name).slice(0, many).join("");
// What `textEm` is over by, as in lines.js, and less for a name of one word, whose dashes are wider than it takes them for.
const drawn = (name) => (/\s/.test(name) ? 0.957 : 0.985);
const OUT = [0.72, 0.46, 0.22],
  DOTS = "…",
  // How much of the room is for what comes after the dots.
  AFTER = 0.58;

// Each draw asks for the same names in the same room, and a letter at a time is slow to add up.
const KEPT = 500,
  cuts = forFont(() => new Map()),
  splits = forFont(() => new Map());
const afterDots = (room) => (room - textEm(DOTS)) * AFTER;
// A tab's room is a sum of parts, which comes out up to 0.01 short of whole, and with a pixel less "Agents" lost its last letter.
const wholePx = (px) => Math.floor(px + 0.02);
// The name in `room` px at `size` as { all, head, fades }: the line it's cut from, what's drawn plain and the letters that go out.
// `parts` is the letter where it parts from another tab's name, when they'd read the same. It skips there as it would in `least`, its
// room under the pointer, so more room only shows more of its end.
export function cutAt(name, room, size, parts = null, least = room) {
  const known = cuts();
  const ems = (px) => wholePx(px) / (size * drawn(name)),
    key = `${size}|${wholePx(room)}|${wholePx(least)}|${parts}|${name}`;
  let is = known.get(key);
  if (!is) {
    if (known.size >= KEPT) known.clear();
    known.set(key, (is = cut(name, ems(room), parts, ems(Math.min(least, room)))));
  }
  return is;
}
// As many of `letters` as `room` holds.
function fitting(letters, room) {
  let at = 0;
  while (at < letters.length && room >= textEm(letters[at])) room -= textEm(letters[at++]);
  return letters.slice(0, at);
}
function fading(letters) {
  while (letters.at(-1) === " ") letters.pop();
  const from = Math.max(0, letters.length - OUT.length);
  return { head: letters.slice(0, from).join(""), fades: letters.slice(from) };
}
function cut(name, room, parts, least) {
  if (textEm(name) <= room) return { all: name, head: name, fades: [] };
  const letters = lettersOf(name),
    left = least - textEm(DOTS),
    after = afterDots(least);
  if (parts === null || left <= 0) return { all: name, ...fading(fitting(letters, room)) };
  // Its end where all of that fits, with what's before it as far as there's room.
  const end = fitting(letters.toReversed(), after).toReversed(),
    from = Math.min(parts, letters.length - end.length),
    rest = letters.slice(from),
    start = fitting(letters.slice(0, from), left - Math.min(after, textEm(rest.join("")))).join("") + DOTS,
    all = start + rest.join("");
  if (from === letters.length - end.length) return { all, head: all, fades: [] };
  const shown = fitting(rest, after + room - least);
  if (shown.length === rest.length) return { all, head: all, fades: [] };
  const { head, fades } = fading(shown);
  return { all, head: start + head, fades };
}
// The least room a name is whole in.
export const namePx = (name, size) => Math.floor(textEm(name) * size * drawn(name)) + 1;

// Herdr only reports sizes after layout. Measure the uncut line in its own font, outside the
// tab's clip, then scale the per-letter measurements used for cutting to match that line.
export class TabNames {
  sizes = new Map();

  inFont(t) {
    const font = t.typography?.sans;
    if (this.font !== font) {
      this.font = font;
      this.sizes.clear();
    }
  }

  size(id, name) {
    const measured = this.sizes.get(id);
    // The app font's letter widths can arrive a draw after the line was measured.
    return measured?.name === name ? (measured.width + 0.01) / (textEm(name) * drawn(name)) : TEXT;
  }

  measure(slot, id, name, style) {
    if (!name || this.sizes.get(id)?.name === name) return slot;
    return slot.child(
      div()
        .absolute()
        .size(0)
        .overflow_hidden()
        .child(
          div()
            .id(`measure-${id}`)
            .absolute()
            .left(0)
            .top(0)
            .whitespace_nowrap()
            .text_size(TEXT)
            .map(style)
            .on_size_change(({ width }, cx) => {
              if (!width) return;
              const zoom = settings().zoom ?? 1;
              const old = this.size(id, name);
              this.sizes.set(id, { name, width: width / zoom });
              if (namePx(name, old) !== namePx(name, this.size(id, name))) cx.notify();
            })
            .child(name),
        ),
    );
  }
}
// Whether a name is cut there, for the tooltip that says it whole.
export const isCut = (name, room, size) => cutAt(name, room, size).head !== name;

// Where a name parts from the others in the row that would read the same with its end gone, or null: at the start of that word, or at the
// letter itself where that word is too long to show it. The last letter is too faint to tell by.
function parting(name, names, room, size) {
  const { head, fades } = cutAt(name, room, size);
  if (!fades.length) return null;
  const seen = head + fades.slice(0, -1).join(""),
    others = names.filter((other) => other !== name && other.startsWith(seen));
  if (!others.length) return null;
  const parted = splits();
  const key = [size, wholePx(room), name, ...others].join("\n");
  let at = parted.get(key);
  if (at === undefined) {
    if (parted.size >= KEPT) parted.clear();
    parted.set(key, (at = partOf(name, others, afterDots(wholePx(room) / (size * drawn(name))))));
  }
  return at;
}
function partOf(name, others, after) {
  const letters = lettersOf(name),
    same = Math.max(
      ...others.map((other) => {
        const theirs = lettersOf(other),
          at = letters.findIndex((letter, i) => letter !== theirs[i]);
        return at < 0 ? letters.length : at;
      }),
    );
  const word = letters.slice(0, same).findLastIndex((letter) => /[\s\-_/\\.]/.test(letter)) + 1;
  return word && textEm(letters.slice(word, same + 1).join("")) <= after ? word : same;
}

// A space at the end of a line takes no room.
const measured = (words) => words.replace(/ $/, "\u00a0");
const unseen = (words) => div().flex_none().invisible().child(measured(words));
// The part of `all` between two of its starts, `from` and `to`, where it is in the whole line. Herdr draws a line in one color and gives
// each piece of text whole pixels, so letters drawn one by one sat up to a pixel off, and moved as the fade did. So this draws the whole
// line and shows this much of it. Herdr can't measure text ahead of a draw, so unseen copies of the two starts say where they end.
const part = (all, from, to, opacity) =>
  div()
    .absolute()
    .top_0()
    .left_0()
    .child(unseen(to))
    .child(
      h_flex()
        .absolute()
        .inset_0()
        .when(Boolean(from), (el) => el.child(unseen(from)))
        .child(
          div()
            .relative()
            .flex_1()
            .min_w(0)
            .h_full()
            .overflow_hidden()
            .opacity(opacity)
            .child(
              div().absolute().top_0().right_0().child(unseen(to)).child(div().absolute().top_0().left_0().child(all)),
            ),
        ),
    );

// Pick the same start in both states, even for names that skip a word. At rest, save room for the ellipsis itself.
export function tabName(el, name, room, size, { names = [], least = room, most = room } = {}) {
  const parts = isCut(name, most, size) ? parting(name, names, least, size) : null,
    { all, head, fades } = cutAt(name, room, size, parts, least),
    box = el.overflow_hidden().whitespace_nowrap();
  if (!fades.length) return box.child(head);
  if (room >= most) {
    const left = wholePx(room) / (size * drawn(name)) - textEm(DOTS);
    return box.child(left < 0 ? "" : fitting(lettersOf(all), left).join("").trimEnd() + DOTS);
  }
  const ends = fades.map((_, i) => head + fades.slice(0, i + 1).join(""));
  return box.child(
    div()
      .relative()
      .child(unseen(ends.at(-1)))
      .when(Boolean(head), (row) => row.child(part(all, "", head, 1)))
      .children(ends.map((end, i) => part(all, ends[i - 1] ?? head, end, OUT[i + OUT.length - fades.length]))),
  );
}
