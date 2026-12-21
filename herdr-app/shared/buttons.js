// The buttons every mod draws, in Docs' look: a square one with an icon, the same one that
// stays lit while its option is on, and one with a label and a border.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { TEXT, ROW, FLOAT_RADIUS, ICON, edge, lookOf } from "./look.js";
import { textPx } from "./lines.js";
import { NO_FILL, lit } from "./motion.js";

// A pressed button sinks a pixel, the nearest Herdr comes to one that gives a little.
const sink = (s) => s.top(1);
const square = (id, tip, base) => base.size(ROW).flex_none().flex().items_center().justify_center().text_size(TEXT).when(Boolean(tip), (e) => e.tooltip(tip));
const glyph = (icon) => (typeof icon === "string" && icon.endsWith(".svg") ? svg(icon).size(ICON) : icon);

// `icon` is an svg's path, or anything else to draw there. Disabled, it dims and ignores clicks. `radius` is for one inside a rounder or tighter box.
export function iconButton(id, icon, enabled, t, onClick, tip, radius = lookOf(t).corner) {
  return square(id, tip, enabled ? lit(t, id, div(), { radius }) : div().id(id).rounded(radius)).text_color(enabled ? t.muted : t.dim + "80")
    .when(enabled, (e) => e.relative().cursor_pointer().hover((s) => s.text_color(t.foreground)).active(sink))
    .on_click((_e, cx) => { if (enabled) onClick(cx); }).child(glyph(icon));
}

// An icon that stays highlighted while its option is on. Faded, it still works: it only
// says there's nothing for it to act on right now.
export function toggleButton(id, icon, on, tip, t, onClick, faded = false) {
  return square(id, tip, lit(t, id, div(), { color: on ? NO_FILL : t.hover })).relative().cursor_pointer().text_color(on ? t.foreground : t.muted)
    .when(faded && !on, (e) => e.opacity(0.4)).when(on, (e) => e.bg(t.selected))
    .hover((s) => s.text_color(t.foreground)).active(sink)
    .on_click((_e, cx) => onClick(cx)).child(glyph(icon));
}

// A button with words, and an icon before them when it has one. Its click goes no further, so
// it can sit on a row that has a click of its own. `quiet` leaves the border off, for one beside
// something that should be read first, or that repeats down a list. `filled` gives it a fill and a fine
// line, for the one action of a box, with corners to run level inside a card's.
export function textButton(id, label, t, onClick, icon = null, quiet = false, filled = false) {
  const glyph = typeof icon === "string" ? svg(icon).size(ICON).flex_none() : icon;
  const radius = filled ? FLOAT_RADIUS : lookOf(t).corner;
  return lit(t, id, h_flex(), { radius: quiet ? radius : radius - 1 }).relative().h(ROW).px(10).gap(6).flex_none().items_center().rounded(radius).when(!quiet, (e) => e.border_1().border_color(filled ? t.border : edge(t))).when(filled, (e) => e.bg(t.selected)).cursor_pointer()
    .text_size(TEXT).font_medium().text_color(filled ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground)).active(sink)
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); })
    .when(Boolean(glyph), (e) => e.child(glyph)).child(label);
}

// A few choices of which one holds, side by side in one track, like Branch, Uncommitted and Last
// commit. Only the picked one is filled and a pointed-at one just brightens its words, since two
// filled ones read as two picks. Each choice is { id, label } and maybe a `tip`, or an `icon` to draw
// in place of its words where there's no room for them.
const CHOICE_PAD = 9, CHOICE_ICON = 28;
export const iconSwitchPx = (count) => 4 + count * CHOICE_ICON;
export const switchPx = (labels) => 4 + labels.reduce((sum, label) => sum + 2 * CHOICE_PAD + textPx(label, TEXT), 0);
export function switcher(name, choices, picked, t, onPick) {
  const { corner, picked: fill } = lookOf(t);
  // 24px choices inside 2px of track, so the whole thing is a row tall like its neighbors.
  return h_flex().h(ROW).p(2).flex_none().items_center().rounded(corner).bg(t.hover)
    .children(choices.map(({ id, label, tip, icon }) => h_flex().id(`${name}-${id}`).h(ROW - 4).when(Boolean(icon), (e) => e.w(CHOICE_ICON).justify_center()).when(!icon, (e) => e.px(CHOICE_PAD)).flex_none().items_center().rounded(corner - 2).cursor_pointer()
      .text_size(TEXT).font_medium().text_color(id === picked ? t.foreground : t.muted).when(id === picked, (e) => e.bg(fill))
      .hover((s) => s.text_color(t.foreground)).active((s) => s.bg(id === picked ? fill : t.selected))
      .when(Boolean(tip), (e) => e.tooltip(tip))
      .on_click((_e, cx) => onPick(id, cx)).child(icon ? svg(icon).size(ICON) : label)));
}
