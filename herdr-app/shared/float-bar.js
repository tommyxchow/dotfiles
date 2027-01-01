// The small bar that floats over the bottom of a page: the way through the changes in Reader and in Docs, a doc's
// answers, and Files' "Reload". It's only as wide as what's in it, so the page shows on both sides of it.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { figures, figuresPx } from "./figures.js";
import { thousands } from "./format.js";
import { NEXT, isStill } from "./motion.js";
import { WORDS_TALL, FLOAT_PAD, ROW, TEXT, lookOf, nested, raised, textStyle } from "./look.js";
import { tipRoom } from "./tip.js";

// How far it is over the page's end, and how tall it is with one row in it.
export const FLOAT_UP = 14,
  FLOAT_TALL = ROW + 2 * FLOAT_PAD + 2;
// The margin a page keeps for one with only the way back to the top in it, so that never covers a word.
export const TO_TOP = ROW + 2 * FLOAT_PAD + 2 * FLOAT_UP;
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
// One with an icon before it and a button with words after it, whose own room is 10 where the icon's is 7: what's seen on each side is even.
export const floatRuleToWords = (t) => floatRule(t).mr(1);

// A row that steps through a page, its questions or what was found: the two arrows together at its left, the words, then
// a line and what ends the row. So the words are always between an arrow, pressed over and over, and what a slip mustn't hit.
// `slot` is the width of the words now. Choose the row by what could fit, but draw only what's there. With `start`
// they're right after the arrows, for a row over or under another one with arrows. STEPS_ROOM
// is what the row takes besides that and `ends`, and STEPS_ALONE with no `ends`: where the buttons are on
// a row of their own.
const STEPS_ALONE = 2 * FLOAT_WORDS + 2 * ROW + 2 * 2;
export const STEPS_ROOM = STEPS_ALONE + 9 + 2 * 2;
export const floatSteps = (t, words, slot, back, next, ends = null, start = false) =>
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
        .map(textStyle.button)
        .text_color(t.foreground),
    )
    .children(ends ? [floatRule(t), ends] : []);

// `at` is the match it's on, `more` a "+" when there are more than were counted.
const NONE = "No results";
export function findSteps(t, { typed, ready = true, at, count, more = "", state = null }, back, next, close) {
  const none = typed && ready && !count;
  const says = none ? NONE : typed && !ready ? "" : `${thousands(count && at + 1)} of ${thousands(count)}${more}`;
  const slot = state?.heldFind?.count === count ? state.heldFind.slot : figuresPx(says, TEXT);
  return floatSteps(
    t,
    h_flex()
      .id("find-count")
      .w(slot + 2 * FLOAT_WORDS)
      .child(
        div()
          .when(!count, (e) => e.text_color(t.muted))
          .child(figures(says, TEXT)),
      ),
    slot,
    back,
    next,
    close,
  )
    .flex_none()
    .id("find-steps")
    .when(Boolean(state), (e) =>
      e.on_hover((hovering, cx) => {
        state.heldFind = hovering ? { count, slot } : null;
        if (!hovering) cx.notify();
      }),
    );
}

// A bar stays as it is while the pointer is on it: a press can take something out of it, or add to it, and no button may move away from your
// hand. Once the pointer has left, it goes to the width of what's in it and back to the middle, in one move. `was` is what the page keeps of
// its bar: `wide` as it was last measured, `at` where its left end is held, and `eases` that move. `column` is what it's in the middle of.
/** @type {Transition} */
const EASES = { duration: 200, easing: "ease-out" };
export function heldBar(was, column, on, cx) {
  if (on) {
    was.at = was.wide ? Math.max(0, Math.round((column - was.wide) / 2)) : null;
    was.eases = null;
    return;
  }
  if (was.at === null) return;
  // Herdr moves only what had a policy the draw before, so it's drawn once where it was.
  const shift = Math.min(was.at, column - was.wide) - Math.round((column - was.wide) / 2);
  was.at = null;
  was.eases = isStill() ? null : { shift, wide: was.wide };
  cx.notify();
  if (was.eases)
    cx.timer.after(NEXT, (cx) => {
      if (was.eases) was.eases = { shift: 0, wide: 0 };
      cx.notify();
    });
}

// `rows` go over each other in it. `left` and `width` are what it's centered on, or the whole page. It's always at the
// page's foot, on a short page too. `put` is how it comes and goes. A press on it isn't one on the page under it. `bare` is for a row that is all of the bar, with a
// line, a color and padding of its own, like a box to write in. `held` is as for heldBar, and `onHover` is what calls that. `shift` is what Motion's `reshaped` says.
export function floatBar(
  t,
  id,
  rows,
  {
    left = 0,
    width = null,
    put = (el) => el,
    bare = false,
    onSize = null,
    held = null,
    onHover = null,
    shift = null,
  } = {},
) {
  const { box, rim } = lookOf(t),
    { at: from = null, wide = 0, eases = null } = held ?? {},
    isHeld = from !== null,
    inner = 2 * FLOAT_PAD + 2,
    at = h_flex()
      .id(id)
      .absolute()
      .bottom(FLOAT_UP)
      .left(left)
      .map((e) => (isHeld ? e.child(div().w(from).min_w(0)) : e.justify_center())); // It gives way where the bar grew too wide for it.
  return (width === null ? at.w_full() : at.w(width)).child(
    put(v_flex())
      .id(`${id}-in`)
      .flex_none()
      .when(isHeld, (e) => e.min_w(wide))
      // On what's in it, so its own place follows the page's edge at once.
      .when(Boolean(shift && !eases), (e) =>
        e.left(shift.by).when(Boolean(shift.moves), (e) => e.transition("left", shift.moves)),
      )
      .when(Boolean(eases), (e) =>
        e
          .left(eases.shift)
          .transition("left", EASES)
          .child(
            div()
              .id(`${id}-width`)
              .h(0)
              .w(Math.max(0, eases.wide - inner))
              .transition("width", EASES),
          ),
      )
      .map(tipRoom(t, id, FLOAT_PAD))
      .max_w_full()
      .rounded(box)
      .when(!bare, (e) => e.p(FLOAT_PAD).border_1().border_color(rim).bg(t.popover))
      .map(raised.menu)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .when(Boolean(onSize), (e) => e.on_size_change(onSize))
      .when(Boolean(onHover), (e) => e.on_hover(onHover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .children(rows),
  );
}
