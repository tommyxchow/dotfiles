// The scroll bar of every list of ours. Herdr's own has square ends and no setting for them, and a mod can't scroll to an
// exact place, which a drag needs. So Herdr's stays, unseen, and takes the drags and presses, with ours drawn over it.
import { div } from "gpui-kit";
import { Scrollbar, v_virtual_list } from "gpui-base";

// As wide as Herdr's bar, where it is, and as short as it gets, measured in the app, so what's pressed is what shows.
const WIDE = 6, IN = 4, LEAST = 48;
// Herdr skips what has no opacity at all, presses too.
const UNSEEN = 0.001;

// Where the bar is in a list `room` tall, `at` px down from its top, or null for a list that fits.
export function thumbAt(scroll) {
  const room = scroll.viewport_size().height, all = scroll.content_size().height, most = all - room;
  if (most < 1) return null;
  const long = Math.min(room, Math.max(LEAST, (room * room) / all));
  return { top: (room - long) * Math.min(1, scroll.offset().y / most) + IN, height: long - 2 * IN };
}

// Goes after the list in a `relative()` box of its size: `id` and `scroll` are the list's own, and the list scrolls with
// `overflow_y_scroll()`. `edges` are how far the list is from the box's edges, where it isn't as big, less than 0 for a
// bar past the list's side. It shows while the pointer is on the list or drags the bar, and takes no room.
export function scrollBar(t, id, scroll, edges = {}) {
  const { top = 0, bottom = 0, right = 0 } = edges, over = () => div().absolute().top(top).bottom(bottom).left(0).right(right);
  // One row in a list of its own: Herdr asks for it on each frame, once the list has its place, so it's never a step behind.
  const thumb = (color, held = false) => v_virtual_list(`${id}-${held ? "held" : "thumb"}`, 1, 1, () => "thumb", () => {
    const at = thumbAt(scroll);
    return [div().relative().h(1).children(at ? [div().absolute().top(at.top).right(IN).w(WIDE).h(at.height).rounded(WIDE / 2).bg(color)] : [])];
  }).size_full();
  const strip = () => div().absolute().top(0).bottom(0).right(0).w(WIDE + 2 * IN);
  const seen = (el) => el.opacity(0).hover((s) => s.opacity(1)).active((s) => s.opacity(1));
  return [
    over().opacity(UNSEEN).child(Scrollbar.vertical(id).mode("always").viewport_from_layout().absolute().inset_0()),
    seen(over().id(`${id}-bar`)).child(strip().child(thumb(`${t.dim}99`))).child(seen(strip().id(`${id}-bar-held`)).child(thumb(t.muted, true))),
  ];
}
