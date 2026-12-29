// A list has the plain dot. Over an icon the same dot clears a pixel of the drawing beneath it.
import { div } from "gpui-kit";

export const NEW = 8;
export const unreadDot = (t, color = t.unread) => div().size(NEW).flex_none().rounded_full().bg(color);
export const quietDot = (t) => div().size(NEW).flex_none().rounded_full().border_1().border_color(t.dim);

// x and y are the centre of the icon, relative to its host. Paint the ground separately:
// a border over the blue leaves a fringe on glass, and the hollow mark needs a clear centre too.
export const cornerDot = (t, x, y, look = {}) => ringedDot(t, x + NEW, y - NEW, look);

// Number cells and the gap above Spaces have no icon to anchor to.
export function ringedDot(t, x, y, { ground = t.background, quiet = false, color = t.unread } = {}) {
  const radius = NEW / 2 + 1;
  return div()
    .absolute()
    .top(y - radius)
    .left(x - radius)
    .size(radius * 2)
    .rounded_full()
    .bg(ground)
    .p(1)
    .child(quiet ? quietDot(t) : unreadDot(t, color));
}
