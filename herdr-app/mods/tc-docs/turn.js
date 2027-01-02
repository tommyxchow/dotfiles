// A model in a doc that a drag turns: 36 finished pictures from one circle round it, of which the one for where the hand is shows. The doc says it
// with one line, `![The tank. What to notice.](tank.turn/01.jpg)`, and anywhere else that's only the first picture.
//
// Nothing here is 3D: Herdr draws a mod's pictures and flat shapes of one color, with no depth, texture or shader. So a press draws one small view of its own, never the page, and only for the next ten degrees.
// At most SPARES and the two beside the one that shows are up, however many there are, since each open picture is about 4 MB. All but the first are made ready as the
// pointer first comes over it (doc-pictures.js), the nearest ones first.

import { View, div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";
import { dragCursor } from "./shared/drag-cursor.js";
import { ON_PICTURE } from "./shared/clip-mark.js";
import { TEXT, distance, dress, inCorner, lookOf } from "./shared/look.js";
import { readyPicture, readyPictures } from "./doc-pictures.js";

export const FRAMES = 36;
const TURN = /\.turn\/01\.jpe?g$/i,
  SPARES = 3; // How many of those it came by stay under it, since one Herdr hasn't opened yet shows nothing.
export const isTurn = (src) => TURN.test(src ?? "");
// Frame `n` of the one whose first picture is `file`, round and round.
const round = (n) => ((n % FRAMES) + FRAMES) % FRAMES;
export const frameOf = (file, n) => file.replace(/01(\.\w+)$/, `${String(round(n) + 1).padStart(2, "0")}$1`);
// Its copy, once that's made.
const pathOf = (file, n) => {
  const had = readyPicture(frameOf(file, n));
  return had && "path" in had ? had.path : null;
};
// All but the first, the nearest to it first on both sides.
export const othersOf = (file) =>
  Array.from({ length: FRAMES - 1 }, (_, i) => frameOf(file, i % 2 ? -(i + 1) / 2 : i / 2 + 1));
// Which one a drag from `from` shows once it went `by` of the picture's width: its whole width is once around. The camera goes round to the right, so a
// drag to the right goes back, and the side in front stays under the hand.
export const turnedTo = (from, by) => round(from - Math.round(by * FRAMES));

// One for each page. One model is up at a time.
export class Turns {
  constructor() {
    this.now = null; // { file, path, own, view }
    this.still = new Set(); // Those whose others this computer can't make, which stay a picture.
  }
  leave() {
    this.now?.view.release();
    this.now = null;
  }
  // As the pointer comes over it, so the first drag has what it needs.
  begin({ file, path, room }, cx) {
    if (this.now?.file === file && this.now.path === path) return;
    this.leave();
    const own = { file, at: 0, trail: [], drag: null, turned: false },
      now = (this.now = { file, path, own, view: cx.new(Turn, { own }) });
    cx.spawn(async (cx) => {
      await readyPictures(
        othersOf(file),
        room(), // How wide a copy is at most.
        (ms) => cx.sleep(ms),
        () => this.now === now && cx.notify(now.view),
        () => this.now === now,
      );
      if (this.now !== now || othersOf(file).some((one) => readyPicture(one))) return;
      this.still.add(file);
      this.leave();
      cx.notify();
    });
    cx.notify();
  }
  // Over the first picture, which `el` draws.
  frame(t, el, { id, path, wide, high, file, room }) {
    if (this.still.has(file)) return el;
    const its = { file, path, room };
    const on = this.now?.file === file && this.now.path === path ? this.now : null;
    if (on) Object.assign(on.own, { wide, high });
    return el.relative().child(
      div()
        .id(`turn-${id}`)
        .absolute()
        .top(0)
        .left(0)
        .w(wide)
        .h(high)
        .rounded(lookOf(t).corner - 1)
        .overflow_hidden()
        .cursor_ew_resize()
        .on_hover((over, cx) => over && this.begin(its, cx))
        // The picture under it would be enlarged, which its button does.
        .on_click((_e, cx) => cx.stop_propagation())
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.begin(its, cx);
          Object.assign(this.now.own, { wide, high });
          this.now.own.drag = { x: shareAt(e), from: this.now.own.at };
          cx.notify(this.now.view);
        })
        .child(on ? on.view : chip(t)),
    );
  }
}
const shareAt = (e) => (e.bounds ? e.local_position.x / e.bounds.width : 0);

function chip(t) {
  const { gap, corner } = inCorner(lookOf(t).corner);
  return h_flex()
    .absolute()
    .left(gap - 1)
    .bottom(gap - 1)
    .h(24)
    .px(distance.side)
    .gap(distance.near)
    .items_center()
    .rounded(corner)
    .bg(ON_PICTURE.shade)
    .text_size(TEXT)
    .text_color(ON_PICTURE.words)
    .child(svg("mods/tc-docs/move-horizontal.svg").size(14).text_color(ON_PICTURE.words))
    .child("Drag to turn");
}

export class Turn extends View {
  init({ own }) {
    this.own = own;
  }
  move(e, cx) {
    const { own } = this;
    if (!own.drag) return;
    if (e.pressed_button !== "left") return this.up(cx); // It was let go outside the window.
    const at = turnedTo(own.drag.from, shareAt(e) - own.drag.x);
    if (at === own.at || !pathOf(own.file, at)) return;
    own.trail = [...own.trail.filter((one) => one !== at), own.at].slice(-SPARES);
    Object.assign(own, { at, turned: true });
    cx.notify();
  }
  up(cx) {
    this.own.drag = null;
    cx.notify();
  }
  render() {
    const { file, at, trail, drag, turned, wide, high } = this.own,
      t = dress(theme()),
      // From the bottom up: what comes next either way, what it came by, and the one that shows.
      up = [...new Set([at, ...[...trail].reverse(), round(at + 1), round(at - 1)])].reverse();
    return div()
      .id("turn")
      .w(wide)
      .h(high)
      .relative()
      .when(Boolean(drag), (el) =>
        el
          .on_window_mouse_move((e, cx) => this.move(e, cx))
          .on_window_mouse_up("left", (_e, cx) => this.up(cx))
          .child(dragCursor("sideways")),
      )
      .children(
        up.flatMap((n) => {
          const path = pathOf(file, n);
          return path ? [image(path).id(`turn-frame-${n}`).absolute().top(0).left(0).w(wide).h(high)] : [];
        }),
      )
      .children(turned ? [] : [chip(t)]);
  }
}
