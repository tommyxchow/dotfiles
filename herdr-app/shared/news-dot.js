// A list has the plain dot. Over an icon the same dot clears a pixel of the drawing beneath it.
import { div } from "gpui-kit";

export const NEW = 8;
export const unreadDot = (t, color = t.unread) => div().size(NEW).flex_none().rounded_full().bg(color);
export const quietDot = (t, color = t.dim) => div().size(NEW).flex_none().rounded_full().border_1().border_color(color);

// x and y are the centre of the icon, relative to its host. Paint the ground separately:
// a border over the blue leaves a fringe on glass, and the hollow mark needs a clear centre too.
export const cornerDot = (t, x, y, look = {}) => ringedDot(t, x + NEW, y - NEW, look);

// Number cells and the gap above Spaces have no icon to anchor to.
export const ringedDot = (t, x, y, { ground = t.background, quiet = false, color = t.unread } = {}) =>
  ringedMark(x, y, NEW, ground, quiet ? quietDot(t) : unreadDot(t, color));
// Any mark `px` wide, in the same place and with the same clear pixel.
export function ringedMark(x, y, px, ground, mark) {
  const radius = px / 2 + 1;
  return div()
    .absolute()
    .top(y - radius)
    .left(x - radius)
    .size(radius * 2)
    .rounded_full()
    .bg(ground)
    .p(1)
    .child(mark);
}
