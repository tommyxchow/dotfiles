// A small menu a mod opens over the window, like the one for a right click, with room around it for its shadow, which
// Herdr cuts off at the edge of what it opens. `openMenu` opens it, and the menu draws itself inside `shaded`.

import { div } from "gpui-kit";
import { openOverlay, props, settings } from "herdr";
import { hqHere } from "./ask-hq.js";
import { FLOAT_PAD, ROW, raised } from "./look.js";
import { Motion, pop } from "./motion.js";
import { placed, slideFrom, unzoomed, windowRoom } from "./place.js";

export const SHADE = 24; // As far as a menu's shadow goes, a little further down than to the sides.
// The height of `rows` rows with one divider among them.
export const menuTall = (rows) => 2 * (FLOAT_PAD + 1) + 11 + rows * ROW;

// `at` is what was pressed, in window px, which a person's zoom has already grown: the pointer's point, or a button's box
// with the `gap` to keep from it. It opens under that and to the right, or over it or to the left where there's more room
// (place.js), so it never covers it. With `spot` the caller has found the menu's own corner. Next to an edge of the window
// there's less room for the shadow, or Herdr would push the menu off its place. In a window shorter than the menu, it's as
// tall as fits and scrolls, since Herdr would cut its last rows off.
export function openMenu(at, { width, height }, given, mod = "tc-menu", { gap = 0, spot = false } = {}) {
  const zoom = settings()?.zoom ?? 1,
    view = windowRoom(),
    tall = Math.min(height, Math.floor(view.bottom - view.top) - 2 * SHADE);
  let shade = { left: SHADE, top: SHADE, right: SHADE, bottom: SHADE },
    corner = null,
    up = false;
  if (at) {
    const held = (n, least, most) => Math.max(least, Math.min(n, most)),
      asked = unzoomed({ width: 0, height: 0, ...at });
    const box = { ...asked, x: held(asked.x, view.left, view.right), y: held(asked.y, view.top, view.bottom) };
    const { side, end } = spot ? { side: "below" } : placed(box, { width, height: tall }, "below", { gap });
    up = side === "above";
    // Where there's room on neither side it slides over what was pressed, with room for its whole shadow.
    const kept = (from, size, least, most) =>
        from >= least && from + size <= most ? from : held(from, least + SHADE, most - SHADE - size),
      room = (px) => held(px, 0, SHADE);
    const x = kept(end ? box.x + box.width - width : box.x, width, view.left, view.right),
      y = kept(up ? box.y - gap - tall : box.y + box.height + gap, tall, view.top, view.bottom);
    shade = {
      left: room(x - view.left),
      top: room(y - view.top),
      right: room(view.right - x - width),
      bottom: room(view.bottom - y - tall),
    };
    corner = { x: (x - shade.left) * zoom, y: (y - shade.top) * zoom };
  }
  openOverlay({
    mod,
    kind: "popup",
    frame: "none",
    width: shade.left + width + shade.right,
    height: shade.top + tall + shade.bottom,
    ...(corner && { at: corner }),
    props: { ...given, shade: { ...shade, ...(up && { up }), ...(tall < height && { tall }) } },
  });
}

// A right click on something with words worth copying, like a path: a menu that copies them, with Ask HQ under that. `asks` is what HQ
// gets, where that says more, and `reply` a session to type it to, { name, address, words }. The words can be functions, for ones
// that take work, and `leaving` is done before the menu opens.
export const offersCopy =
  (label, words, { asks = words, reply = null, leaving = null, width = 190 } = {}) =>
  (el) =>
    el.on_mouse_down("right", (e, cx) => {
      cx.stop_propagation();
      leaving?.(cx);
      const now = (one) => (typeof one === "function" ? one() : one),
        to = now(reply),
        rows = 1 + (asks && hqHere() ? 1 : 0) + (to ? 1 : 0);
      openMenu(
        e.position,
        { width, height: 2 * (FLOAT_PAD + 1) + rows * ROW },
        { tab: "copy", target: { label, words: now(words), asks: now(asks), reply: to } },
      );
    });

// A press in the room around `menu` closes it, as one beside it does. One that opened up keeps its foot where it was asked
// for, since it can come out shorter than it was said to be. With `t` it fades in, out of what was pressed, as a panel's own
// menus do; without, whatever holds it does that.
export function shaded(menu, close, t = null) {
  const { left = SHADE, top = SHADE, right = SHADE, bottom = SHADE, tall, up } = props()?.shade ?? {},
    inside = (_e, cx) => cx.stop_propagation();
  return div()
    .id("menu-shade")
    .size_full()
    .pl(left)
    .pt(top)
    .pr(right)
    .pb(bottom)
    .when(Boolean(up), (el) => el.flex().flex_col().justify_end())
    .on_mouse_down("left", close)
    .on_mouse_down("right", close)
    .child(
      menu
        .when(Boolean(tall), (el) => el.max_h(tall))
        .when(t?.motion instanceof Motion, (el) =>
          pop(el, t.motion.here("shaded"), slideFrom(up ? "above" : "below", 4)),
        )
        .map(raised.menu)
        .on_mouse_down("left", inside)
        .on_mouse_down("right", inside),
    );
}
