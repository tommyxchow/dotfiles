// An image over the whole page. It opens fitted; the wheel or a pinch zooms where the pointer
// is, dragging moves it, a click on a fitted one goes to its real size, a double click fits it
// again, and a click beside it closes it. zoom.js holds where it sits.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { fitted, placed, scaledTo, panned, closer, over, toward, MOST } from "./zoom.js";
import { iconButton } from "./shared/buttons.js";
import { figuresPx } from "./shared/figures.js";

const STEP = 1.5, ARROW = 80;
const DRAGGED = 4; // A press that moves less than this is a click.
// A mouse wheel reports lines, three to a notch, and a trackpad only pixels.
const PER_LINE = 0.07, PER_PIXEL = 0.005;

export class ImageView {
  // `view` is null while it's fitted, so it stays fitted when the pane changes size. `focus`
  // gives the page the keyboard, so Escape closes the image.
  constructor({ path, size, alt }, focus) { Object.assign(this, { path, size, alt, focus, view: null, goal: null, drag: null, entered: false, moving: false, closed: false, room: { width: 1, height: 1 } }); }

  fit() { return fitted(this.size, this.room); }
  // A pane made larger can fit more of the image than the zoom did.
  zoomedIn() { return Boolean(this.view) && this.view.scale > this.fit().scale; }
  shown() { return this.zoomedIn() ? placed(this.view, this.size, this.room) : this.fit(); }
  aim() { return this.goal ?? this.shown(); }
  middle() { return { x: this.room.width / 2, y: this.room.height / 2 }; }

  jump(view) { this.goal = null; this.view = view.scale <= this.fit().scale ? null : view; }

  // Glides there. Asked again on the way, it heads for the new place from where it is.
  go(goal, cx) {
    this.view = this.shown(); this.goal = goal;
    if (this.moving) return;
    this.moving = true;
    cx.spawn(async (cx) => {
      for (let last = Date.now(); this.goal && !this.closed;) {
        await cx.sleep(8);
        if (!this.goal) break;
        const now = Date.now(), next = toward(this.view, this.goal, Math.max(4, now - last));
        last = now;
        if (next === this.goal) this.jump(next); else this.view = next;
        cx.notify();
      }
      this.moving = false;
    });
  }

  zoom(by, point, cx) { const from = this.aim(); this.go(scaledTo(from, from.scale * by, point, this.size, this.room), cx); }
  real(cx, point = this.middle()) { this.go(scaledTo(this.aim(), 1, point, this.size, this.room), cx); }

  // Moved some other way while the button is down: the drag goes on from here.
  redrag() { if (this.drag) Object.assign(this.drag, { at: this.drag.last, from: this.aim(), moved: true }); }

  key(e, cx) {
    if (!this.size) return false;
    const move = { left: [ARROW, 0], right: [-ARROW, 0], up: [0, ARROW], down: [0, -ARROW] }[e.key];
    if (move) this.go(panned(this.aim(), ...move, this.size, this.room), cx);
    else if (e.key === "+" || e.key === "=") this.zoom(STEP, this.middle(), cx);
    else if (e.key === "-") this.zoom(1 / STEP, this.middle(), cx);
    else if (e.key === "0") this.go(this.fit(), cx);
    else return false;
    this.redrag();
    return true;
  }

  press(e) {
    const at = this.at(e);
    this.focus();
    if (!at) return;
    if (e.click_count !== 2) this.entered = false;
    this.drag = { at, last: at, from: this.size ? this.aim() : null, moved: false };
  }

  move(e, cx) {
    if (!this.drag || !this.size) return;
    if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; }
    const at = this.at(e), dx = at.x - this.drag.at.x, dy = at.y - this.drag.at.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < DRAGGED) return;
    this.drag.moved = true; this.drag.last = at;
    this.jump(panned(this.drag.from, dx, dy, this.size, this.room));
    cx.notify();
  }

  release(e, cx, close) {
    const drag = this.drag;
    this.drag = null;
    cx.notify();
    if (!drag || drag.moved) return;
    if (!this.size || !over(this.shown(), this.size, drag.at)) {
      if (e.click_count < 2) close(); // The second half of a double click on the doc's image lands here.
      return;
    }
    if (e.click_count === 2) { if (!this.entered) this.go(this.fit(), cx); }
    else if (!this.zoomedIn()) { this.entered = true; this.go(scaledTo(this.fit(), closer(this.fit()), drag.at, this.size, this.room), cx); }
  }

  wheel(e, cx) {
    if (!this.size) return;
    const { modifiers: m = {}, delta, delta_lines: lines } = e, at = this.at(e) ?? this.middle();
    const ui = settings().zoom ?? 1;
    if (lines?.y) this.zoom(Math.exp(lines.y * PER_LINE), at, cx);
    else if (!lines && (m.control || m.platform)) this.pinch(Math.exp(delta.y * PER_PIXEL), at, cx);
    else { this.jump(panned(this.aim(), delta.x / ui, delta.y / ui, this.size, this.room)); cx.notify(); } // A wheel that tilts moves it sideways.
    this.redrag();
  }

  pinch(by, at, cx) {
    if (!this.size) return;
    const from = this.aim();
    this.jump(scaledTo(from, from.scale * by, at, this.size, this.room));
    this.redrag(); cx.notify();
  }

  // The pointer inside the pane, in the sizes the page is laid out in.
  at(e) {
    const zoom = settings().zoom ?? 1, at = e.local_position;
    return at && { x: at.x / zoom, y: at.y / zoom };
  }

  draw(t, room, icons, close) {
    this.room = room;
    const { path, size } = this, view = size && this.shown(), inside = view && this.zoomedIn();
    const quiet = (e) => e.on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_mouse_up("left", (_e, cx) => cx.stop_propagation());
    const button = (id, glyph, tip, onClick, on = true) => iconButton(id, svg(`${icons}/${glyph}.svg`).size(14), on, t, (cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }, tip).size(28);
    const word = (id, label, tip, onClick) => div().id(id).h(28).px(8).flex().items_center().justify_center().rounded(7).text_size(13).text_color(t.muted).cursor_pointer().tooltip(tip)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).active((s) => s.bg(t.selected)).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }).child(label);
    const stage = div().id("zoomed").absolute().top(0).left(0).size_full().overflow_hidden().bg(t.background)
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.press(e); cx.notify(); })
      .on_window_mouse_move((e, cx) => this.move(e, cx))
      .on_mouse_up("left", (e, cx) => { cx.stop_propagation(); this.release(e, cx, close); })
      .on_scroll_wheel((e, cx) => { cx.stop_propagation(); this.wheel(e, cx); })
      .on_pinch((e, cx) => { cx.stop_propagation(); this.pinch(1 + e.delta, this.at(e) ?? this.middle(), cx); })
      .when(Boolean(inside), (e) => (this.drag ? e.cursor_grabbing() : e.cursor_grab())).when(!inside, (e) => e.cursor_pointer());
    return stage
      .child(size
        ? image(path).absolute().left(view.x).top(view.y).w(size.width * view.scale).h(size.height * view.scale)
        : div().size_full().flex().items_center().justify_center().child(image(path).max_w(room.width - 48)))
      .child(quiet(div().id("zoomed-close").absolute().top(12).right(12).rounded(9).border_1().border_color(t.border).bg(t.popover).p(1)).child(button("zoomed-x", "x", "Close", close)))
      .when(Boolean(size), (e) => e.child(div().absolute().bottom(16).left(0).right(0).flex().justify_center()
        .child(quiet(h_flex().id("zoomed-bar").items_center().gap(2).p(3).rounded(10).border_1().border_color(t.border).bg(t.popover).shadow_lg())
          .child(button("zoomed-out", "minus", "Zoom out", (cx) => this.zoom(1 / STEP, this.middle(), cx), Boolean(inside)))
          .child(word("zoomed-real", div().min_w(figuresPx(`${MOST * 100}%`, 13)).flex().justify_center().child(`${Math.round(view.scale * 100)}%`), "Real size", (cx) => this.real(cx)))
          .child(button("zoomed-in", "plus", "Zoom in", (cx) => this.zoom(STEP, this.middle(), cx)))
          .child(div().w(1).h(16).mx(2).bg(t.border))
          .child(word("zoomed-fit", "Fit", "Show all of it", (cx) => this.go(this.fit(), cx))))));
  }
}
