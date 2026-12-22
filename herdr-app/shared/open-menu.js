// A small menu a mod opens over the window, like the one for a right click, with room around it for its shadow, which
// Herdr cuts off at the edge of what it opens. `openMenu` opens it, and the menu draws itself inside `shaded`.

import { div } from "gpui-kit";
import { openOverlay, props, settings } from "herdr";
import { FLOAT_PAD, ROW } from "./look.js";

export const SHADE = 12;
const EDGE = 8; // How far inside the window Herdr keeps what it opens.
// The height of `rows` rows with one divider among them.
export const menuTall = (rows) => 2 * (FLOAT_PAD + 1) + 11 + rows * ROW;

// `at` is where the menu's own corner goes, in window px, which a person's zoom has already grown. Next to the window's
// left or top edge there's less room for the shadow, or Herdr would push the menu off that spot. In a window shorter than
// the menu, it's as tall as fits and scrolls, since Herdr would cut its last rows off.
export function openMenu(at, { width, height }, given, mod = "tc-menu") {
  const zoom = settings()?.zoom ?? 1, room = (from) => Math.min(SHADE, Math.max(0, (from - EDGE) / zoom));
  const left = at ? room(at.x) : SHADE, top = at ? room(at.y) : SHADE;
  const fits = Math.floor(((globalThis.window?.viewport_size?.().height ?? Infinity) - 2 * EDGE) / zoom) - top - SHADE, tall = Math.min(height, fits);
  openOverlay({ mod, kind: "popup", frame: "none", width: left + width + SHADE, height: top + tall + SHADE, ...(at && { at: { x: at.x - left * zoom, y: at.y - top * zoom } }), props: { ...given, shade: { left, top, ...(tall < height && { tall }) } } });
}

// A press in the room around `menu` closes it, as one beside it does.
export function shaded(menu, close) {
  const { left = SHADE, top = SHADE, tall } = props()?.shade ?? {}, inside = (_e, cx) => cx.stop_propagation();
  return div().id("menu-shade").size_full().p(SHADE).pl(left).pt(top).on_mouse_down("left", close).on_mouse_down("right", close)
    .child(menu.when(Boolean(tall), (el) => el.max_h(tall)).shadow_md().on_mouse_down("left", inside).on_mouse_down("right", inside));
}
