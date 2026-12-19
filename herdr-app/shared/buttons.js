// The buttons every mod draws, in Docs' look: a square one with an icon, the same one that
// stays lit while its option is on, and one with a label and a border.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { TEXT, ROW, RADIUS, ICON, edge } from "./look.js";

const square = (id, tip) => div().id(id).size(ROW).flex_none().flex().items_center().justify_center().rounded(RADIUS).text_size(TEXT).when(Boolean(tip), (e) => e.tooltip(tip));
const glyph = (icon) => (typeof icon === "string" && icon.endsWith(".svg") ? svg(icon).size(ICON) : icon);

// `icon` is an svg's path, or anything else to draw there. Disabled, it dims and ignores clicks.
export function iconButton(id, icon, enabled, t, onClick, tip) {
  return square(id, tip).text_color(enabled ? t.muted : t.dim + "80")
    .when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).active((s) => s.bg(t.selected)))
    .on_click((_e, cx) => { if (enabled) onClick(cx); }).child(glyph(icon));
}

// An icon that stays highlighted while its option is on. Faded, it still works: it only
// says there's nothing for it to act on right now.
export function toggleButton(id, icon, on, tip, t, onClick, faded = false) {
  return square(id, tip).cursor_pointer().text_color(on ? t.foreground : t.muted)
    .when(faded && !on, (e) => e.opacity(0.4)).when(on, (e) => e.bg(t.selected))
    .hover((s) => s.bg(on ? t.selected : t.hover).text_color(t.foreground)).active((s) => s.bg(t.selected))
    .on_click((_e, cx) => onClick(cx)).child(glyph(icon));
}

// A button with words, and an icon before them when it has one. Its click goes no further, so
// it can sit on a row that has a click of its own.
export function textButton(id, label, t, onClick, icon = null) {
  return h_flex().id(id).h(ROW).px(10).gap(6).flex_none().items_center().rounded(RADIUS).border_1().border_color(edge(t)).cursor_pointer()
    .text_size(TEXT).font_medium().text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).active((s) => s.bg(t.selected))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); })
    .when(Boolean(icon), (e) => e.child(svg(icon).size(ICON).flex_none())).child(label);
}
