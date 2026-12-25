// What a folded section's one row says at its right end: the one thing it would be opened for. Every page's sections can use it.
// Its rows go in as they are in the list, each as { says, needs, wrong, moves, who, icon, at }, all of them optional:
//   says   a name, a title or a time, in a few words, as the row has it
//   needs  it waits on you, `wrong` it failed, `moves` it's being worked on
//   who    whose small figure stands for it, { program, address }, as `dressedAs` takes them
//   icon   { path, color }, the row's own sign for how it stands, where the heading doesn't have it already
//   at     when it came, for which is newest. Without one on any, the first is.
// It says nothing the heading does, like the count, and with nothing worth saying it stays empty.
// It stands over the heading's row, which has to be `relative()`, so it moves nothing there and a press on it is one on the heading. As its
// rows come it fades, in the draws the fold asks for anyway.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { appIcon } from "./app-icon.js";
import { figures, figuresPx } from "./figures.js";
import { textPx } from "./lines.js";
import { ICON, ROW, TEXT, lookOf } from "./look.js";
import { Motion } from "./motion.js";
import { tipOn } from "./tip.js";
import { dressedAs } from "./who.js";

const APART = 4, // Between two figures, and an icon and its words.
  DOT = 8,
  CLEAR = 16, // What keeps it off the name and the count, or the two read as one phrase.
  LEAST = 48; // Fewer words than fit here say nothing.

// What needs you comes first, then what went wrong, then what's moving, then the newest.
export function worthOf(rows) {
  const loud = rows.find((row) => row.needs && row.says) ?? rows.find((row) => row.wrong && row.says);
  if (loud) return { says: loud.says, needs: Boolean(loud.needs), icon: loud.icon ?? null };
  const moving = rows.filter((row) => row.moves);
  const crew = moving.flatMap(({ who }) => (who?.program?.icon ? who : [])); // One that's on its way up has no figure yet.
  if (crew.length) return { crew };
  const newest = (moving.length ? moving : rows)
    .filter((row) => row.says)
    .reduce((top, row) => (top && (top.at ?? 0) >= (row.at ?? 0) ? top : row), null);
  return newest ? { says: newest.says, needs: false, icon: newest.icon ?? null } : null;
}

// Every view makes a Motion; only a test's bare theme has none.
const closingOf = ({ motion }, fold, open) =>
  motion instanceof Motion ? motion.closing(fold, open) : open ? null : (el) => el;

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
// count, and `tip` where a card over the heading has the words in full.
export function foldedSays(
  t,
  id,
  rows,
  { open, fold = `rows-${id}`, room, right = 8, high = ROW, dot = true, tip = true },
) {
  const free = room - CLEAR,
    fades = free >= ICON ? closingOf(t, fold, open) : null,
    worth = fades && worthOf(rows());
  if (!worth) return null;
  const end = h_flex()
    .id(`says-${id}`)
    .absolute()
    .top(0)
    .right(right)
    .h(high)
    .items_center()
    .gap(APART)
    .font_normal()
    .text_color(lookOf(t).faint);
  if (worth.crew) {
    const shown = crewIn(worth.crew.length, free),
      more = worth.crew.length - shown;
    if (!shown) return null;
    return end
      .children(
        worth.crew
          .slice(0, shown)
          .map(({ program, address }) => appIcon(dressedAs(program, address), ICON, t, t.muted)),
      )
      .when(more > 0, (el) => el.child(figures(`+${more}`, TEXT)))
      .map(fades);
  }
  const { says, icon } = worth,
    marked = worth.needs && dot,
    left = free - (marked ? DOT + APART : 0) - (icon ? ICON + APART : 0);
  if (left < LEAST) return null;
  const words = div()
    .id(`says-${id}-words`)
    .max_w(Math.min(left, textPx(says, TEXT)))
    .truncate()
    .child(says);
  return end
    .children(marked ? [div().size(DOT).flex_none().rounded_full().bg(t.needs)] : [])
    .children(icon ? [svg(icon.path).size(ICON).flex_none().text_color(icon.color)] : [])
    .child(tip ? words.map(tipOn(t, `says-${id}-words`, says, { cut: TEXT })) : words)
    .map(fades);
}
