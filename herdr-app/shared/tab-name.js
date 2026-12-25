// A tab's name in a row of tabs, the window's and the one in Docs. One too long for its room goes out in a short fade in place of dots,
// which nine in a row are full of. The letters themselves get fainter, so it's right over any color, like the light behind Docs' row.
// Where another tab in the row would read the same, it skips from its start to the word where the two part, with dots between:
// "Changes…four diff" beside "Changes…diff logic", and "check…review". A fade there would join the two into a word that isn't one.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { textEm } from "./lines.js";

// With its accents, and an emoji of several parts whole, like a flag.
const LETTER = /\p{Regional_Indicator}{2}|.(?:\u200d.|[\p{M}\u{1f3fb}-\u{1f3ff}])*/gsu;
const lettersOf = (name) => name.match(LETTER) ?? [];
// What `textEm` is over by, as in lines.js, and less for a name of one word, whose dashes are wider than it takes them for.
const drawn = (name) => (/\s/.test(name) ? 0.957 : 0.985);
const OUT = [0.72, 0.46, 0.22],
  DOTS = "…",
  // How much of the room is for what comes after the dots.
  AFTER = 0.58;

// Each draw asks for the same names in the same room, and a letter at a time is slow to add up.
const KEPT = 500,
  known = new Map(),
  parted = new Map();
const afterDots = (room) => (room - textEm(DOTS)) * AFTER;
// The name in `room` px at `size` as { head, fades }: what's drawn plain and the letters that go out. `parts` is the letter where it
// parts from another tab's name, when they'd read the same.
export function cutAt(name, room, size, parts = null) {
  const key = `${size}|${Math.floor(room)}|${parts}|${name}`;
  let is = known.get(key);
  if (!is) {
    if (known.size >= KEPT) known.clear();
    known.set(key, (is = cut(name, Math.floor(room) / (size * drawn(name)), parts)));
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
  const from = Math.max(0, letters.length - OUT.length);
  return { head: letters.slice(0, from).join(""), fades: letters.slice(from) };
}
function cut(name, room, parts) {
  if (textEm(name) <= room) return { head: name, fades: [] };
  const letters = lettersOf(name),
    left = room - textEm(DOTS),
    after = afterDots(room);
  if (parts === null || left <= 0) return fading(fitting(letters, room));
  // Its end where all of that fits, with what's before it as far as there's room.
  const end = fitting(letters.toReversed(), after).toReversed(),
    from = Math.min(parts, letters.length - end.length),
    rest = letters.slice(from),
    start = fitting(letters.slice(0, from), left - Math.min(after, textEm(rest.join("")))).join("") + DOTS;
  if (from === letters.length - end.length) return { head: start + rest.join(""), fades: [] };
  const { head, fades } = fading(fitting(rest, after));
  return { head: start + head, fades };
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
  const key = [size, Math.floor(room), name, ...others].join("\n");
  let at = parted.get(key);
  if (at === undefined) {
    if (parted.size >= KEPT) parted.clear();
    parted.set(key, (at = partOf(name, others, afterDots(Math.floor(room) / (size * drawn(name))))));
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

// `el` with the name in it, in `room` px, beside the others in `names`. `least` is its room while its × is there, which is what `parting`
// goes by at rest too, or the name would change its middle under the pointer.
export function tabName(el, name, room, size, { names = [], least = room } = {}) {
  const { head, fades } = cutAt(name, room, size, parting(name, names, least, size)),
    box = el.overflow_hidden().whitespace_nowrap();
  if (!fades.length) return box.child(head);
  return box.child(
    h_flex()
      // A space at the end of a piece takes no room.
      .child(div().flex_none().child(head.replace(/ $/, "\u00a0")))
      .children(
        fades.map((letter, i) =>
          div()
            .flex_none()
            .opacity(OUT[i + OUT.length - fades.length])
            .child(letter === " " ? "\u00a0" : letter),
        ),
      ),
  );
}
