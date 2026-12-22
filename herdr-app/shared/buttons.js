// The buttons every mod draws: a square one with an icon, the same one that stays lit while its
// option is on, one with a label, and the solid one a group has at most one of.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { TEXT, ROW, FLOAT_RADIUS, ICON, edge, lookOf, mix } from "./look.js";
import { textPx } from "./lines.js";
import { NO_FILL, lights, lit } from "./motion.js";
import { tipOn } from "./tip.js";

// A pressed button sinks a pixel, the nearest Herdr comes to one that gives a little.
const sink = (s) => s.top(1);
// Its words are in its tooltip, so they're also what it's called.
const square = (t, id, tip, base) => base.size(ROW).flex_none().flex().items_center().justify_center().text_size(TEXT).map(tipOn(t, id, tip)).when(Boolean(tip), (e) => e.accessibility_label(tip));
const glyph = (icon) => (typeof icon === "string" && icon.endsWith(".svg") ? svg(icon).size(ICON) : icon);

// `icon` is an svg's path, or anything else to draw there. Disabled, it dims and ignores clicks. `radius` is for one inside a rounder or tighter box.
export function iconButton(id, icon, enabled, t, onClick, tip, radius = lookOf(t).corner) {
  return square(t, id, tip, enabled ? lit(t, id, div(), { radius }) : div().id(id).rounded(radius)).text_color(enabled ? t.muted : t.dim + "80")
    .when(enabled, (e) => e.relative().cursor_pointer().hover((s) => s.text_color(t.foreground)).active(sink))
    .on_click((_e, cx) => { if (enabled) onClick(cx); }).child(glyph(icon));
}

// An icon that stays highlighted while its option is on. Faded, it still works: it only
// says there's nothing for it to act on right now. `radius` is as for iconButton.
export function toggleButton(id, icon, on, tip, t, onClick, faded = false, radius = lookOf(t).corner) {
  return square(t, id, tip, lit(t, id, div(), { color: on ? NO_FILL : t.hover, radius })).relative().cursor_pointer().text_color(on ? t.foreground : t.muted)
    .when(faded && !on, (e) => e.opacity(0.4)).when(on, (e) => e.bg(t.selected))
    .hover((s) => s.text_color(t.foreground)).active(sink)
    .on_click((_e, cx) => onClick(cx)).child(glyph(icon));
}

// Makes `el`, a button with its id, stand up from the page: its face, a darker edge showing under it, and a fine
// line around both. Pressed, the edge takes the face's color, as if the key went down. The edge is a bottom border,
// matched inside the button's top so its words stay level with the ones beside it. Call it before the words. `listed`
// is for a button in a row of a virtual list, which takes no handlers, so there the pointer's color doesn't fade in.
const EDGE = 2;
export function raised(t, id, el, { face, over, side = null, line = null }, listed = false) {
  const radius = lookOf(t).corner;
  return el.relative().rounded(radius).bg(face).when(Boolean(side), (e) => e.border_b(EDGE).border_color(side).pt(EDGE)).cursor_pointer()
    .active((s) => (side ? s.top(1).bg(over).border_color(over) : s.top(1)))
    .map(listed ? (e) => e.hover((s) => s.bg(over)) : lights(t, id, { radius, color: over, press: over, foot: radius - (side ? EDGE : 0) }))
    .when(Boolean(line), (e) => e.child(div().absolute().top(0).left(0).right(0).bottom(side ? -EDGE : 0).rounded(radius).border_1().border_color(line)));
}
// The second button's, or null in a look where it's only an outline.
export const keyOf = (t) => { const { key, keyOver, keySide, line } = lookOf(t); return key === NO_FILL ? null : { face: key, over: keyOver, side: keySide, line }; };

// The filled button, for the one thing a group is there to do. Off, it lies flat and dim, with no edge to press,
// in a fill laid over what it's on, so it's still a button inside a text box, which is a card's color in light.
export function solidButton(id, label, t, onClick, off = false) {
  const { corner, over, solidSide } = lookOf(t), el = h_flex().id(id).h(ROW).px(13).min_w(72).flex_none().items_center().justify_center().text_size(TEXT).font_semibold();
  return (off ? el.rounded(corner).bg(over).text_color(t.dim) : raised(t, id, el, { face: t.solid, over: mix(t.solid, t.background, 0.14), side: solidSide }).text_color(t.solid_foreground))
    .on_click((_e, cx) => { cx.stop_propagation(); if (!off) onClick(cx); })
    .child(div().min_w(0).truncate().child(label));
}

// A button with words, and an icon before them when it has one. Its click goes no further, so
// it can sit on a row that has a click of its own. `quiet` leaves the border off, for one beside
// something that should be read first, or that repeats down a list. `filled` gives it a fill and a fine
// line, for the one action of a box, with corners to run level inside a card's.
export function textButton(id, label, t, onClick, icon = null, quiet = false, filled = false) {
  const glyph = typeof icon === "string" ? svg(icon).size(ICON).flex_none() : icon;
  const radius = filled ? FLOAT_RADIUS : lookOf(t).corner, key = quiet || filled ? null : keyOf(t);
  if (key) return raised(t, id, h_flex().id(id).h(ROW).px(11).gap(6).flex_none().items_center(), key).text_size(TEXT).font_medium().text_color(t.foreground)
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); })
    .when(Boolean(glyph), (e) => e.child(glyph)).child(label);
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
      .map(tipOn(t, `${name}-${id}`, tip))
      .on_click((_e, cx) => onPick(id, cx)).child(icon ? svg(icon).size(ICON) : label)));
}
