// Where a popup's top left goes, in window px, so it opens from what triggered it and
// stays inside `area`, the part of the sidebar holding the trigger, whenever it fits.
//
// Herdr puts a popup's top left at `at` and only keeps it 8px inside the window, so
// left alone a menu opened near the sidebar's right edge lies across the terminals.
// `trigger` and `area` are boxes as GPUI's events report them ({x, y, width, height}).
// The popup opens `gap` under the trigger: `align: "end"` lines its right edge up with
// the trigger's, "start" begins it at the trigger's left; either way it shifts to stay
// within `inset` of the area's sides. With a `height`, it flips above the trigger when
// it would run out of the area's bottom and fits above. Too wide for the area, as on
// the icon rail, it opens beside the area instead, top edge on the trigger's, on the
// right: the sidebar is the window's left edge, so that is the side with room.
export function popupSpot(trigger, area, { width, height = 0 }, { align = "start", gap = 0, inset = 0 } = {}) {
  const left = area.x + inset;
  const right = area.x + area.width - inset;
  if (width > right - left) return { x: area.x + area.width + gap, y: trigger.y };
  const wanted = align === "end" ? trigger.x + trigger.width - width : trigger.x;
  const x = Math.min(Math.max(wanted, left), right - width);
  const below = trigger.y + trigger.height + gap;
  const above = trigger.y - gap - height;
  const y = below + height > area.y + area.height && above >= area.y ? above : below;
  return { x, y };
}
