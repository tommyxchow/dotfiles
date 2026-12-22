// The scroll bar of every list of ours. Herdr's own has square ends and no setting for them, and a mod can't scroll to an
// exact place, which a drag needs. So Herdr's stays, unseen, and takes the drags and presses, with ours drawn over it.
import { div } from "gpui-kit";
import { Scrollbar, v_virtual_list } from "gpui-base";

// As wide as Herdr's bar, where it is, and as short as it gets, measured in the app, so what's pressed is what shows.
const WIDE = 6, IN = 4, LEAST = 48;
// Herdr skips what has no opacity at all, presses too.
const UNSEEN = 0.001;

// Where the bar is, from the top of what it runs in, which is `ends` shorter than the list at both. Null for a list that fits.
export function thumbAt(scroll, ends = 0) {
  const room = scroll.viewport_size().height, all = scroll.content_size().height, most = all - room;
  if (most < 1) return null;
  const run = room - 2 * ends, long = Math.min(run, Math.max(LEAST, (run * room) / all));
  return { top: (run - long) * Math.min(1, scroll.offset().y / most) + IN, height: long - 2 * IN };
}

// Goes after the list in a `relative()` box of its size: `id` and `scroll` are the list's own, and the list scrolls with
// `overflow_y_scroll()`. `right` is less than 0 for a bar past the list's side, and `ends` is
// how far it keeps from the list's own top and bottom, for a list that runs to a box's round corners. It shows while the pointer is on the list or drags the bar, and takes no room.
export function scrollBar(t, id, scroll, { ends = 0, right = 0 } = {}) {
  const over = () => div().absolute().top(ends).bottom(ends).left(0).right(right);
  // One row in a list of its own: Herdr asks for it on each frame, once the list has its place, so it's never a step behind.
  const thumb = (color, held = false) => v_virtual_list(`${id}-${held ? "held" : "thumb"}`, 1, 1, () => "thumb", () => {
    const at = thumbAt(scroll, ends);
    return [div().relative().h(1).children(at ? [div().absolute().top(at.top).right(IN).w(WIDE).h(at.height).rounded(WIDE / 2).bg(color)] : [])];
  }).size_full();
  const strip = () => div().absolute().top(0).bottom(0).right(0).w(WIDE + 2 * IN);
  const seen = (el) => el.opacity(0).hover((s) => s.opacity(1)).active((s) => s.opacity(1));
  return [
    over().opacity(UNSEEN).child(Scrollbar.vertical(id).mode("always").viewport_from_layout().absolute().inset_0()),
    seen(over().id(`${id}-bar`)).child(strip().child(thumb(`${t.dim}99`))).child(seen(strip().id(`${id}-bar-held`)).child(thumb(t.muted, true))),
  ];
}
