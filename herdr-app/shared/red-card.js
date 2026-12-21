// What the red cards in Docs and on Home share, so an ask is as long, a button as high and a list as many on both.

import { div } from "gpui-kit";
import { twoLines } from "./lines.js";

// An ask takes two lines at most, whatever it holds: a doc's questions run into each other, and a session can ask
// about a whole command. Nine in ten asks fit, and a press opens the rest. Its tooltip has more of it, and ends too.
const SIZE = 16, LINE = 22, SAID = 300;
// Herdr draws "…" only on a line that runs over, so words cut here bring their own.
export const tipFor = (words) => { const letters = [...words]; return letters.length > SAID ? `${letters.slice(0, SAID).join("").trimEnd()}…` : words; };
// `room` is what a line has. `one` keeps it to one, for words that are only a list of questions.
export function askIn(t, words, room, one = false) {
  const { first, rest, cut } = twoLines(words, SIZE, room), line = (says) => div().text_size(SIZE).line_height(`${LINE}px`).font_medium().text_color(t.foreground).truncate().child(says);
  return { lines: (one ? [words] : [first, rest]).filter(Boolean).map(line), tip: cut || (one && rest) ? tipFor(words) : null };
}

// Where buttons beside the words sit: level with the middle of a one-line ask and the line under it, and no lower when
// the ask is longer, so they're in one place on every card. `alone` is an ask with nothing under it.
const UNDER = 20, BUTTON = 28;
export const besideAsk = (row, alone = false) => { const down = (LINE + (alone ? 0 : UNDER) - BUTTON) / 2; return row.self_start().my(down); };

// How many cards show before the rest fold behind a button, so what's under them stays in sight. It never folds
// just one, since the button takes about its room.
const MOST = 4, SHORT_MOST = 2, TALL_MOST = 8;
export function cardsIn(items, { short, tall }, all) {
  const most = short ? SHORT_MOST : tall ? TALL_MOST : MOST, over = items.length > most + 1;
  return { shown: over && !all ? items.slice(0, most) : items, more: over ? (all ? "Show fewer" : `Show ${items.length - most} more`) : null };
}
