// The six steps (steps.js) drawn two ways: a bar of six slots for a row, and the whole timeline for a
// card. In both a step that's done is filled, the one it's at takes the work's color, one ahead is faint,
// and one skipped is a hollow outline, fainter still,
// so it's never taken for done.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { gapsOf } from "./steps.js";

// Ten by four, with a gap that still reads as six at a glance.
const SLOT_PX = 10, SLOT_H = 4, SLOT_GAP = 3;
export const STEP_BAR_PX = 6 * SLOT_PX + 5 * SLOT_GAP;
const DOT = 8;

// `color` is the work's own, for the step it's at. Work that shipped is green all along.
const fillOf = (t, steps, at, color) => (at === "now" ? color : at === "done" ? (isShipped(steps) ? t.ansi2 : t.dim) : `${t.dim}59`);
export const isShipped = (steps) => steps.at(-1).at === "done";

// The six slots, each `width` wide.
export function stepBar(t, id, steps, color, width = SLOT_PX) {
  return h_flex().id(`steps-${id}`).w(6 * width + 5 * SLOT_GAP).flex_none().gap(SLOT_GAP).items_center().children(steps.map(({ id: step, at }) => {
    const slot = div().id(`step-${id}-${step}`).w(width).h(SLOT_H).flex_none().rounded(SLOT_H / 2);
    return at === "skipped" ? slot.border_1().border_color(`${t.dim}66`) : slot.bg(fillOf(t, steps, at, color));
  }));
}
// How wide a slot is in a bar that fills `room`, and where the slot of step `i` starts.
export const slotIn = (room) => Math.floor((room - 5 * SLOT_GAP) / 6);
export const slotLeft = (i, width) => i * (width + SLOT_GAP);

// A dot for each step joined by a line, with its name under it, then why each hollow one is.
export function stepTimeline(t, id, steps, color) {
  const reached = steps.findLastIndex(({ at }) => at === "now" || at === "done"), gaps = gapsOf(steps);
  return v_flex().id(`timeline-${id}`).gap(6)
    .child(h_flex().children(steps.map(({ id: step, name, at }, i) => v_flex().when(i < steps.length - 1, (el) => el.flex_1().min_w(0)).gap(4)
      .child(h_flex().h(DOT).items_center()
        .child(div().id(`dot-${id}-${step}`).size(DOT).flex_none().rounded_full().when(at === "skipped", (dot) => dot.border_1().border_color(`${t.dim}80`)).when(at !== "skipped", (dot) => dot.bg(fillOf(t, steps, at, color))))
        .when(i < steps.length - 1, (el) => el.child(div().flex_1().h(1).mx(3).bg(i < reached ? t.dim : t.border))))
      .child(div().whitespace_nowrap().text_size(12).text_color(at === "now" ? t.foreground : at === "done" ? t.muted : t.dim).child(name)))))
    .when(gaps.length > 0, (el) => el.child(v_flex().text_color(t.dim).children(gaps.map((words) => div().child(words)))));
}
