// What the red cards in Docs and on Home share, so an ask is as long, a button as high and a list as many on both.

import { typeSize, textStyle } from "./look.js";
import { div } from "gpui-kit";
import { twoLines, wordLines } from "./lines.js";

// An ask takes two lines at most, whatever it holds: a doc's questions run into each other, and a session can ask
// about a whole command. Nine in ten asks fit, and a press opens the rest. Its tooltip has more of it, and ends too.
const SIZE = typeSize.body,
  LINE = 22,
  SAID = 300;
// Herdr draws "…" only on a line that runs over, so words cut here bring their own.
export const tipFor = (words) => {
  const letters = [...words];
  return letters.length > SAID ? `${letters.slice(0, SAID).join("").trimEnd()}…` : words;
};
// `room` is what a line has, and `most` how many there can be: one for a line that opens, and more where it's answered on the spot.
export function askIn(t, words, room, most = 2) {
  const { first, rest, cut } = twoLines(words, SIZE, room),
    whole = (most > 2 && rest ? wordLines(words, SIZE, room, most) : [first, rest]).filter(Boolean),
    line = (says) =>
      div()
        .text_size(SIZE)
        .line_height(`${LINE}px`)
        .map(textStyle.label)
        .text_color(t.foreground)
        .truncate()
        .child(says);
  return {
    lines: (most === 1 ? [words] : whole).map(line),
    tip: (most > 2 ? whole.at(-1).endsWith("…") : cut || (most === 1 && rest)) ? tipFor(words) : null,
  };
}

// Where buttons beside the words sit: level with the middle of a one-line ask and the line under it, and no lower when
// the ask is longer, so they're in one place on every card. `alone` is an ask with nothing under it.
const UNDER = 20,
  BUTTON = 28;
export const besideAsk = (row, alone = false) => {
  const down = (LINE + (alone ? 0 : UNDER) - BUTTON) / 2;
  return row.self_start().my(down);
};

// How many cards show before the rest fold behind a button, so what's under them stays in sight. It never folds
// just one, since the button takes about its room. `leaving` is how many more are on their way out: the next card comes in once one
// has gone, or it would push down what's under a pointer. `was` is how they were folded, which they stay: `more` is "" for a button with nothing left
// behind it that keeps its room.
const MOST = 4,
  SHORT_MOST = 2,
  TALL_MOST = 8;
export function cardsIn(items, { short, tall }, all, leaving = 0, was = null) {
  const most = short ? SHORT_MOST : tall ? TALL_MOST : MOST,
    over = items.length + leaving > most + 1,
    room = Math.max(0, most - leaving);
  if (was?.more != null) {
    const shown = all ? items : items.filter(({ key }) => !was.hidden.has(key)).slice(0, room),
      rest = items.length - shown.length;
    return { shown, more: all ? "Show fewer" : rest ? `Show ${rest} more` : "" };
  }
  return {
    shown: over && !all ? items.slice(0, room) : items,
    more: over && items.length > room ? (all ? "Show fewer" : `Show ${items.length - room} more`) : null,
  };
}
// The same for a list the pointer can be on (`Resting`): nothing comes out from behind the button, and the button stays, until it has gone.
export function cardsUnder(rest, motion, name, items, size, all) {
  const leaving = motion.leavers(name, items),
    was = rest.resting ? rest.behind : null,
    cards = cardsIn(items, size, all, leaving, was),
    shown = new Set(cards.shown);
  const live = cardsIn(items, size, all, leaving);
  if (
    was &&
    (cards.more !== live.more ||
      cards.shown.length !== live.shown.length ||
      live.shown.some((item) => !shown.has(item)))
  )
    rest.waits = true;
  rest.behind = { more: cards.more, hidden: new Set(items.filter((item) => !shown.has(item)).map(({ key }) => key)) };
  return cards;
}
