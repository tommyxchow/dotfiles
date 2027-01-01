// A hand on a picture in the page, for marking it where it is (picture-hand.js has how). While a tool of the doc's bar is on, each picture that takes
// comments has a glass over it, which hears the presses in place of what enlarges it, and says so with its cursor and an edge in the tool's color.
// main.js has what a mark does, and its box opens in the card of its pin (pin-cards.js).
//
// A move draws only the ink or the area (`Pen`, `Frame`), never the page. The wheel goes on scrolling the page during a drag, and the picture can
// be out of the page's drawn part by the time the button is up, so the page hears that and goes by what was last seen.

import { View, div } from "gpui-kit";
import { settings } from "herdr";
import { NO_FILL } from "./shared/motion.js";
import { ringOf, smallPinAt, SMALL_PIN } from "./pins.js";
import { DRAGGED, PictureHand } from "./picture-hand.js";

export class PageHand extends PictureHand {
  // `set` is the doc, its blocks and the picture's place in them, `picture` its file, its own size and how wide it is on the page, and `views`
  // what draws the ink and the area while the button is down.
  constructor(set, { path, size, wide, high }, { pen, frame }) {
    super();
    this.set = set;
    this.path = path;
    this.size = size;
    this.wide = wide;
    this.high = high;
    this.pen = pen;
    this.frame = frame;
    this.pair = this.clip = null; // Each side of a pair is a picture of its own here.
    this.writes = null; // The comment whose box is at a pin on it, as the enlarged one has it.
    this.t = null; // The theme of the last draw, for `Frame`.
    this.corner = null; // Where the picture is in the window, in its pixels.
  }
  shown() {
    return { x: 0, y: 0, scale: this.wide / this.size.width };
  }
  press(e, shape, cx) {
    const at = this.at(e);
    if (!at) return;
    this.isSecond = e.click_count > 1; // Of a double click, whose first made the mark.
    this.stands(e);
    this.begin(at, shape, cx);
  }
  move(e, cx) {
    const { drag } = this,
      at = this.at(e);
    if (!drag || !at) return; // Escape ends one before the glass is drawn without its move.
    this.stands(e);
    if (this.inks(at, cx)) return;
    if (!drag.moved && Math.hypot(at.x - drag.at.x, at.y - drag.at.y) < DRAGGED) return;
    drag.moved = true;
    drag.last = at;
    cx.notify(this.frame);
  }
  ends(marks, cx) {
    const { drag } = this;
    this.drawn(cx, marks);
    this.drag = null;
    if (!drag.moved && !this.isSecond) marks.put(this.pixelOf(drag.start), cx);
  }
  stands({ position, local_position: at }) {
    if (position) this.corner = { x: position.x - at.x, y: position.y - at.y };
  }
  // The box in the window that a spot's pin will have, for its card to open beside before the pin is drawn.
  pinBox(spot) {
    if (!this.corner) return null;
    const zoom = settings().zoom ?? 1,
      { x, y, left } = smallPinAt(spot, this.size, this.wide, this.high);
    return {
      x: this.corner.x + (left ? x - SMALL_PIN - 1 : x + 1) * zoom,
      y: this.corner.y + (y - SMALL_PIN - 1) * zoom,
      width: SMALL_PIN * zoom,
      height: SMALL_PIN * zoom,
    };
  }
}

// The area while it's drawn. `of()` gives { t, hand }, or null.
export class Frame extends View {
  init({ of }) {
    this.of = of;
  }
  render() {
    const { t, hand } = this.of() ?? {},
      now = hand?.drawing();
    if (!now) return div();
    const { scale } = hand.shown(),
      [x1, y1, x2, y2] = now.area;
    return ringOf(
      t,
      "drawing-area",
      { x: x1 * scale, y: y1 * scale, wide: (x2 - x1) * scale, high: (y2 - y1) * scale },
      { shape: now.shape, open: true },
    );
  }
}

// `press(e, cx)` and `move(e, cx)` are the hand's, with `move` only while it draws here, and `over(bounds)` hears where the glass is in the window.
export const glass = (
  t,
  id,
  /** @type {{ wide: number, high: number, corner: number, tint: `#${string}`, press: Function, over: Function,
   *   move?: ((e: any, cx: any) => void) | null }} */ { wide, high, corner, tint, press, move = null, over },
) =>
  div()
    .id(id)
    .absolute()
    .left(0)
    .top(0)
    .w(wide)
    .h(high)
    .rounded(corner)
    .border_2()
    .border_color(NO_FILL)
    .hover((s) => s.border_color(tint))
    .cursor_crosshair()
    .on_mouse_move(({ bounds }) => over(bounds))
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      over(e.bounds);
      press(e, cx);
    })
    .on_click((_e, cx) => cx.stop_propagation()) // The picture under it opens large with a click.
    .when(Boolean(move), (e) => e.on_window_mouse_move(move));
