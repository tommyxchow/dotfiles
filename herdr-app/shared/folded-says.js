// What a folded section's one row says at its right end: the one thing it would be opened for. Every page's sections can use it.
// Its rows go in as they are in the list, each as { says, needs, wrong, moves, who, icon, at }, all of them optional:
//   says   a name, a title or a time, in a few words, as the row has it. A list of them goes from the longest, and the first that fits whole wins
//   needs  it waits on you, `wrong` it failed, `moves` it's being worked on
//   who    whose small figure stands for it, or before its name, { program, address }, as `withAnimal` takes them
//   icon   { path, color }, the row's own sign for how it stands, where the heading doesn't have it already
//   at     when it came, for which is newest. Without one on any, the first is.
// It says nothing the heading does, like the count, and with nothing worth saying it stays empty.
// It stands over the heading's row, which has to be `relative()`, so it moves nothing there and a press on it is one on the heading. As its
// rows come it fades, in the draws the fold asks for anyway.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { appIcon } from "./app-icon.js";
import { hasMark } from "./program-mark.js";
import { figures, figuresPx } from "./figures.js";
import { textPx } from "./lines.js";
import { ICON, ROW, TEXT, lookOf, textStyle } from "./look.js";
import { Motion } from "./motion.js";
import { tipOn } from "./tip.js";
import { withAnimal } from "./who.js";

const APART = 4, // Between two figures, and an icon and its words.
  DOT = 8,
  CLEAR = 16, // What keeps it off the name and the count, or the two read as one phrase.
  LEAST = 110; // Words cut shorter than this tell nothing.

const told = ({ says, needs = false, icon = null, who = null }) => ({
  says,
  needs,
  icon,
  who: hasMark(withAnimal(who?.program, who?.address)) ? who : null,
});

// Those of them that have a figure. One that's on its way up has none yet.
const crewOf = (rows) => rows.flatMap(({ who }) => (hasMark(withAnimal(who?.program, who?.address)) ? who : []));
// What needs you comes first, then what went wrong, then what's moving, then the newest. With `all` it's who is in it, whatever they're at, which
// is what a group of agents says (Tommy, 12/28: "Animals on the right side, I kind of like that though").
export function worthOf(rows, all = false) {
  if (all) {
    const crew = crewOf(rows);
    if (crew.length) return { crew };
  }
  const loud = rows.find((row) => row.needs && row.says) ?? rows.find((row) => row.wrong && row.says);
  if (loud) return told(loud);
  const moving = rows.filter((row) => row.moves);
  const crew = crewOf(moving);
  if (crew.length) return { crew };
  const newest = (moving.length ? moving : rows)
    .filter((row) => row.says)
    .reduce((top, row) => (top && (top.at ?? 0) >= (row.at ?? 0) ? top : row), null);
  return newest ? told(newest) : null;
}

// Every view makes a Motion; only a test's bare theme has none.
const closingOf = ({ motion }, fold, open) =>
  motion instanceof Motion ? motion.closing(fold, open) : open ? null : (el) => el;

// What each said in its last draw folded, by its view's Motion. As it opens it fades just as it stood, since the open heading has another
// width, and another count and mark, and words that change on their way out catch the eye.
const LAST = new WeakMap();
const lastOf = (motion) => {
  if (!(motion instanceof Motion)) return new Map();
  if (!LAST.has(motion)) LAST.set(motion, new Map());
  return LAST.get(motion);
};

const figureOf = (t, { program, address }) => appIcon(withAnimal(program, address), ICON, t, t.muted);

// How many of `many` figures fit, with how many more after them where they don't all.
export function crewIn(many, room) {
  const px = (n) => n * (ICON + APART) - APART;
  if (px(many) <= room) return many;
  let n = many - 1;
  while (n > 0 && px(n) + APART + figuresPx(`+${many - n}`, TEXT) > room) n--;
  return n;
}

// `rows()` is only asked for while the section is folded. `open` is whether it isn't, and `fold` its id for `Motion`. `room` is what's left of
// the heading's row, `right` what's at its end already, and `high` how tall it is. `dot` is off where the heading has the red dot by its
// count, and `tip` where a card over the heading has the words in full, or it's a look alone, which takes no handlers. `gives` is for a
// heading that has a button there once it's open, which comes at once, so the words don't fade under it. `color` is the words', no brighter
// than the heading's own. `all` is `worthOf`'s.
export function foldedSays(
  t,
  id,
  rows,
  {
    open,
    fold = `rows-${id}`,
    room,
    right = 8,
    high = ROW,
    dot = true,
    tip = true,
    gives = false,
    all = false,
    color = lookOf(t).faint,
  },
) {
  const last = lastOf(t.motion),
    fades = open && gives ? null : closingOf(t, fold, open);
  if (!fades) return null;
  if (!open)
    last.set(id, { worth: room - CLEAR >= ICON ? worthOf(rows(), all) : null, free: room - CLEAR, right, dot });
  const { worth, free, right: from, dot: dotted } = last.get(id) ?? {};
  if (!worth) return null;
  const end = h_flex()
    .id(`says-${id}`)
    .absolute()
    .top(0)
    .right(from)
    .h(high)
    .items_center()
    .gap(APART)
    .map(textStyle.detail)
    .text_color(color);
  if (worth.crew) {
    const shown = crewIn(worth.crew.length, free),
      more = worth.crew.length - shown;
    if (!shown) return null;
    return end
      .children(worth.crew.slice(0, shown).map((who) => figureOf(t, who)))
      .when(more > 0, (el) => el.child(figures(`+${more}`, TEXT)))
      .map(fades);
  }
  const { icon } = worth,
    who = icon ? null : worth.who,
    marked = worth.needs && dotted,
    left = free - (marked ? DOT + APART : 0) - (icon || who ? ICON + APART : 0),
    ways = [worth.says].flat(),
    says = ways.find((one) => textPx(one, TEXT) <= left) ?? ways.at(-1);
  if (left < Math.min(LEAST, textPx(says, TEXT))) return null;
  const words = div()
    .id(`says-${id}-words`)
    .max_w(Math.min(left, textPx(says, TEXT)))
    .truncate()
    .text_right() // Cut, it still ends where the rows' times do.
    .child(says);
  return end
    .children(marked ? [div().size(DOT).flex_none().rounded_full().bg(t.needs)] : [])
    .children(icon ? [svg(icon.path).size(ICON).flex_none().text_color(icon.color)] : [])
    .children(who ? [figureOf(t, who)] : [])
    .child(tip ? words.map(tipOn(t, `says-${id}-words`, says, { cut: TEXT })) : words)
    .map(fades);
}
