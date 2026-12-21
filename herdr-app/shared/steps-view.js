// The six steps (steps.js) as one drawing wherever they show: six equal pieces in a line, and what each looks like says
// where it stands. One that's done is filled, the one it's at is thicker and in the work's color, one ahead is faint, and
// one skipped is a hollow outline, so it's never taken for done. A small row has the pieces alone, a card has each one's
// name under it, a table lines them up under its columns, and on Home the agent stands on the one it's at. Only the
// width differs, so a bar learned in one place reads the same in the next. The sizes and colors are the look's (look.js).

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { lookOf } from "./look.js";
import { gapsOf } from "./steps.js";

const GAP = 3;
// How wide a row's bar is.
export const stepBarPx = (t) => 6 * lookOf(t).steps.w + 5 * GAP;
// How wide a piece is in a bar that fills `room`, and where the piece of step `i` starts.
export const slotIn = (room) => Math.floor((room - 5 * GAP) / 6);
export const slotLeft = (i, width) => i * (width + GAP);
// How wide a piece is under a table's columns, `column` apart.
export const slotUnder = (column) => column - GAP;
// How far a piece's top is from the bar's bottom, for what stands on it.
export const slotTop = (t, now) => { const { h, nowH } = lookOf(t).steps; return now ? nowH : (nowH + h) / 2; };

export const isShipped = (steps) => steps.at(-1).at === "done";

// `width` is one piece's, a row's own when left out, or "fill" for six that share the line. Each sits in a cell `tall`
// high, which `each` can add to, like a tooltip, since the piece itself is too thin to point at.
export function stepBar(t, id, steps, color, width = null, { tall = null, each = (_step, cell) => cell } = {}) {
  const { w, h, nowH, done, ahead, skipped } = lookOf(t).steps, shipped = isShipped(steps), wide = (el) => (width === "fill" ? el.flex_1().min_w(0) : el.w(width ?? w).flex_none());
  return h_flex().id(`steps-${id}`).when(width === "fill", (el) => el.w_full()).when(width !== "fill", (el) => el.w(6 * (width ?? w) + 5 * GAP)).flex_none().gap(GAP).children(steps.map((step) => {
    const now = step.at === "now", high = now ? nowH : h, slot = div().id(`step-${id}-${step.id}`).w_full().h(high).rounded(2);
    return each(step, wide(h_flex().id(`cell-${id}-${step.id}`)).h(tall ?? nowH).items_center())
      .child(step.at === "skipped" ? slot.border_1().border_color(skipped) : slot.bg(now ? color : step.at === "next" ? ahead : shipped ? t.ansi2 : done));
  }));
}

// The bar with each step's name under its piece, then why each skipped one is.
export function namedSteps(t, id, steps, color) {
  const gaps = gapsOf(steps), { faint } = lookOf(t);
  return v_flex().id(`named-${id}`).gap(4).child(stepBar(t, id, steps, color, "fill"))
    .child(h_flex().gap(GAP).text_size(12).children(steps.map(({ id: step, name, at }) => div().id(`name-${id}-${step}`).flex_1().min_w(0).whitespace_nowrap()
      .text_color(at === "now" ? t.foreground : at === "done" ? t.muted : faint).when(at === "now", (el) => el.font_medium()).child(name))))
    .when(gaps.length > 0, (el) => el.child(v_flex().text_color(faint).children(gaps.map((words) => div().child(words)))));
}
