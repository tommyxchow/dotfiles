// The six steps (steps.js) drawn two ways. A bar of six slots is for a row, too small for signs: a step that's done is
// filled, the one it's at takes the work's color, one ahead is faint, and one skipped is a hollow outline, fainter still,
// so it's never taken for done. Where each has room for a sign, on a card and in the Agents page's table, they are the
// ones HQ's status prints (status.md): a check for done, a dot for the one it's at, a ring for one ahead and a dash for
// one skipped.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { lookOf } from "./look.js";
import { gapsOf } from "./steps.js";

// The widest a bar gets, with one of its steps under way.
export const stepBarPx = (t) => { const { w, nowW, gap } = lookOf(t).steps; return 5 * (w + gap) + nowW; };
const DOT = 8, SIGN = 12, SLOT_GAP = 3, SLOT_H = 4;

export const isShipped = (steps) => steps.at(-1).at === "done";

// The look says how wide each is, and the one it's at is the widest. With `width` all six are that wide, for a bar something stands on.
export function stepBar(t, id, steps, color, width = null) {
  const { done, ahead, skipped, ...sizes } = lookOf(t).steps, shipped = isShipped(steps);
  const { w, h, nowW, nowH, gap } = width === null ? sizes : { w: width, h: SLOT_H, nowW: width, nowH: SLOT_H, gap: SLOT_GAP };
  return h_flex().id(`steps-${id}`).when(width !== null, (el) => el.w(6 * w + 5 * gap)).flex_none().gap(gap).items_center().children(steps.map(({ id: step, at }) => {
    const now = at === "now", tall = now ? nowH : h, slot = div().id(`step-${id}-${step}`).w(now ? nowW : w).h(tall).flex_none().rounded(tall / 2);
    return at === "skipped" ? slot.border_1().border_color(skipped) : slot.bg(now ? color : at === "next" ? ahead : shipped ? t.ansi2 : done);
  }));
}
// How wide each is in a bar of equal ones that fills `room`, and where the slot of step `i` starts.
export const slotIn = (room) => Math.floor((room - 5 * SLOT_GAP) / 6);
export const slotLeft = (i, width) => i * (width + SLOT_GAP);

// A step's sign. `color` is the work's own, for the step it's at, or `now` what to draw there in place of a dot.
export function stepMark(t, { id, at }, color, now = null) {
  const sign = (name, ink, size) => svg(`mods/tc-docs/${name}.svg`).size(size).flex_none().text_color(ink), dot = () => div().size(DOT).flex_none().rounded_full();
  if (at === "done") return sign("check", id === "shipped" ? t.ansi2 : t.muted, SIGN);
  if (at === "now") return now ?? dot().bg(color);
  return at === "next" ? dot().border_1().border_color(t.dim) : sign("minus", lookOf(t).steps.skipped, 10);
}

// A sign for each step joined by a line, with its name under it, then why each skipped one is.
export function stepTimeline(t, id, steps, color) {
  const reached = steps.findLastIndex(({ at }) => at === "now" || at === "done"), gaps = gapsOf(steps);
  return v_flex().id(`timeline-${id}`).gap(6)
    .child(h_flex().children(steps.map(({ id: step, name, at }, i) => v_flex().when(i < steps.length - 1, (el) => el.flex_1().min_w(0)).gap(4)
      .child(h_flex().h(SIGN).items_center()
        .child(h_flex().id(`dot-${id}-${step}`).w(SIGN).flex_none().justify_center().child(stepMark(t, { id: step, at }, color)))
        .when(i < steps.length - 1, (el) => el.child(div().flex_1().h(1).mx(3).bg(i < reached ? t.dim : t.border))))
      .child(div().whitespace_nowrap().text_size(12).text_color(at === "now" ? t.foreground : at === "done" ? t.muted : t.dim).child(name)))))
    .when(gaps.length > 0, (el) => el.child(v_flex().text_color(t.dim).children(gaps.map((words) => div().child(words)))));
}
