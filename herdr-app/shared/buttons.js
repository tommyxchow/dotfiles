// The 24px square buttons both panels put in their header rows, so Changes and Files
// draw the same hover, press and disabled looks.

import { div, svg } from "gpui-kit";

// A button like the panel header's controls; the label is text or an svg. Disabled, it
// dims and ignores clicks.
export function iconButton(id, label, enabled, t, onClick, tip) {
  return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(7).text_size(13)
    .text_color(enabled ? t.dim : t.dim + "80").when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).active((s) => s.bg(t.selected)))
    .when(Boolean(tip), (e) => e.tooltip(tip))
    .on_click((_e, cx) => { if (enabled) onClick(cx); }).child(label);
}

// An icon that stays highlighted while its option is on. Faded, it still works: it only
// says there's nothing for it to act on right now.
export function toggleButton(id, icon, on, tip, t, onClick, faded = false) {
  return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(7).cursor_pointer()
    .when(faded && !on, (e) => e.opacity(0.4))
    .when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).tooltip(tip).on_click((_e, cx) => onClick(cx))
    .child(svg(icon).size(14).text_color(on ? t.foreground : t.dim));
}
