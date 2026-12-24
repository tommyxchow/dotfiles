// The small bar that floats over the bottom of a page: the way through the changes in Reader and in Docs, a doc's
// answers, and Files' "Reload changed file". It's only as wide as what's in it, so the page shows on both sides of it.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { figures, figuresPx } from "./figures.js";
import { thousands } from "./format.js";
import { textPx } from "./lines.js";
import { WORDS_TALL, FLOAT_PAD, ROW, TEXT, lookOf, nested, raised } from "./look.js";
import { at, box, down, solid } from "./shapes.js";
import { tipRoom } from "./tip.js";

// How far it is over the page's end, and how tall it is with one row in it.
export const FLOAT_UP = 14,
  FLOAT_TALL = ROW + 2 * FLOAT_PAD + 2;
// The page goes out under a bar `tall` px tall at its foot, so no line of text is cut in two by it. For the page to draw before the bar.
export function floatFade(t, id, wide, tall) {
  const high = FLOAT_UP + tall + 24;
  return div()
    .id(id)
    .absolute()
    .left(0)
    .bottom(0)
    .w(wide)
    .h(high)
    .child(solid(box(0, 0, wide, high, 0), down(at(t.background, 0), t.background)));
}
// Around words in it, so they start at one line in every row.
export const FLOAT_WORDS = 8;
// What sits side by side in it. Two filled buttons are as far apart as they are from the bar's own edge, so the space around
// each is even. Bare icons have no fill to keep apart, and sit 2 apart (floatSteps). FLOAT_GAP is for adding up a width.
export const FLOAT_GAP = FLOAT_PAD;
export const floatRow = () => h_flex().flex_none().gap(FLOAT_GAP).items_center();
// The corner of a button in it, whose curve runs level with the bar's own: its padding and its line in from the edge.
export const floatCorner = (t) => nested(lookOf(t).box, FLOAT_PAD + 1);
// The line between two things in one row, or between two rows.
export const floatRule = (t, flat = false) =>
  (flat ? div().h(1).my(FLOAT_PAD) : div().w(1).h(16).mx(4).flex_none()).bg(lookOf(t).line);

// A row that steps through a page, its changes or its questions, the same in every bar that has one: the two arrows together at its left, the words, then
// a line and what ends the row. So the words are always between an arrow, pressed over and over, and what a slip mustn't hit.
// `slot` is the width of the longest thing they say, and they're in the middle of it, so nothing moves as they change and
// what's left over is even on both sides. With `start` they're right after the arrows instead: for a row over or under
// another one with arrows, so both start on one column, and for a count whose longest words are seldom there. STEPS_ROOM
// is what the row takes besides that and `ends`. There's no `ends` where the buttons are on a row of their own. `joined` leaves out the line,
// for a row with more after it, or its × would look like that one's.
export const STEPS_ROOM = 2 * FLOAT_WORDS + 2 * ROW + 9 + 4 * 2;
export const floatSteps = (t, words, slot, back, next, ends = null, start = false, joined = false) =>
  h_flex()
    .gap(2)
    .items_center()
    .child(back)
    .child(next)
    .child(
      words
        .flex_1()
        .min_w(slot + 2 * FLOAT_WORDS)
        .px(FLOAT_WORDS)
        .when(!start, (e) => e.justify_center())
        .whitespace_nowrap()
        .font_medium()
        .text_color(t.foreground),
    )
    .children(ends ? (joined ? [ends] : [floatRule(t), ends]) : []);

// The same row beside the box of a search in a page, where its close is as easy to hit by a slip. `at` is the match it's
// on, `more` a "+" when there are more than were counted, and `ready` is false until they've been counted. With nothing
// typed it says "0 of 0", so the room it keeps isn't a hole, and it fits two digits from the start.
const NONE = "No results";
export function findSteps(t, { typed, ready = true, at, count, more = "" }, back, next, close) {
  const most = thousands(Math.max(99, count)),
    none = typed && ready && !count;
  const says = none ? NONE : typed && !ready ? "" : `${thousands(count && at + 1)} of ${thousands(count)}${more}`;
  return floatSteps(
    t,
    h_flex()
      .id("find-count")
      .child(
        div()
          .when(!count, (e) => e.text_color(none ? t.error_words : t.muted))
          .child(figures(says, TEXT)),
      ),
    Math.max(figuresPx(`${most} of ${most}${more}`, TEXT), textPx(NONE, TEXT)),
    back,
    next,
    close,
  ).flex_none();
}

// `rows` go over each other in it. `left` and `width` are what it's centered on, or the whole page. `top` is where it starts, for one that
// goes right under a page's last line, and without it the bar is at the page's foot. `waits` is while that isn't known,
// when it's there and can't be seen. `put` is how it comes
// and goes. A press on it isn't one on the page under it, unless `through` says so. `bare` is for a row that is all of the bar, with a
// line, a color and padding of its own, like a box to write in.
export function floatBar(
  t,
  id,
  rows,
  {
    left = 0,
    width = null,
    top = null,
    waits = false,
    put = (el) => el,
    through = false,
    bare = false,
    onSize = null,
  } = {},
) {
  const { box, line } = lookOf(t),
    at = h_flex()
      .id(id)
      .absolute()
      .map((e) => (top === null ? e.bottom(FLOAT_UP) : e.top(top)))
      .left(left)
      .justify_center()
      .when(waits, (e) => e.opacity(0));
  return (width === null ? at.w_full() : at.w(width)).child(
    put(v_flex())
      .id(`${id}-in`)
      .map(tipRoom(t, id, FLOAT_PAD))
      .max_w_full()
      .rounded(box)
      .when(!bare, (e) => e.p(FLOAT_PAD).border_1().border_color(line).bg(t.popover))
      .map(raised.menu)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .when(Boolean(onSize), (e) => e.on_size_change(onSize))
      .when(!through, (e) => e.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .children(rows),
  );
}
