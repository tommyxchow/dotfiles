// An image over the whole page. It opens fitted; the wheel or a pinch zooms where the pointer
// is, dragging moves it, a click on a fitted one goes to its real size, a double click fits it
// again, and a click beside it closes it. zoom.js holds where it sits. Its caption and the tools have
// room of their own under a fitted one. With more pictures on the page, the bar steps through them. A comment on it is
// written in a box over it, right above the bar, and the picture stays as it is.
//
// While you're commenting (`marks`) a click puts a pin there instead and a drag draws an area (pins.js), each with its box beside
// it. The wheel still zooms, also halfway through a drag. An area can be moved and resized while its box is open.
//
// Opened with a click, it grows out of its place in the doc and flies back there when it closes, on
// Herdr's own animation, so a long doc isn't drawn again for every frame. `phase` is where that is:
// "placed" over the doc's own, "growing", "open", and "back" on its way home. With no place to
// fly to, or one that has moved since, it fades.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { fitted, placed, scaledTo, panned, closer, over, toward, MOST } from "./zoom.js";
import { iconButton } from "./shared/buttons.js";
import { figures, figuresPx } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { floatRule } from "./shared/float-bar.js";
import { FLOAT_PAD, ROW, TEXT, isDark, lookOf, raised } from "./shared/look.js";
import { fadedIn, lit, pop } from "./shared/motion.js";
import { forTheme } from "./shared/doc-images.js";
import { plain } from "./shared/markdown.js";
import { noPicture } from "./shared/page.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import {
  HANDLES,
  PIN_BOX,
  PIN_OFF,
  areaFrom,
  areaMoved,
  areaOn,
  areaSized,
  besidePin,
  handleAt,
  pinAt,
  ringOf,
  spotOn,
} from "./pins.js";

const STEP = 1.5,
  ARROW = 80;
export const GROW = 260,
  BACK = 200; // In ms: long enough to follow, and shorter going, since by then it's in the way.
const EDGE = 16,
  BAR = ROW + 2 * FLOAT_PAD + 2,
  GAP = 10,
  LINE = 19,
  CAPTION = 640,
  LINES = 5; // The bar is EDGE off the bottom, with the caption GAP above it: as wide as reads well, and at most LINES tall.
// How wide each part of the bar is, with the line before it. A pane with no room for them all leaves out Fit, then the zoom: a wheel, a pinch and a double click do both.
const ZOOM = 2 * ROW + 4 + 16 + Math.ceil(figuresPx(`${MOST * 100}%`, 13)); // The zoom: its two buttons, and what it's at between them.
const PARTS = { arrows: 132, zoom: 116, fit: 50, ends: 80 };
const LEAST = 240; // A pane that would leave the picture less than this has them over it.
const SPARE = 200; // What a comment's box at its tallest covers of the picture above the bar.
const SAID = 480; // About as wide as the bar under it.
const CORNER = 58; // What the close button takes of the corner it's in.
const DRAGGED = 4; // A press that moves less than this is a click.
const TINY = 10; // An area smaller than this on screen, both ways, was a click by a hand that moved, so it's a pin.
const GRIP = 24,
  DOT = 9,
  ON_LINE = 2; // How big an area's handle is to grab and to look at, and how far off the area the middle of its line is.
// A plain mouse wheel reports lines, three to a notch, and a trackpad or a mouse that scrolls smoothly only pixels, about 21 to the
// same line, so a turn zooms as far on each. With Ctrl held it's a pinch, which is a shorter move.
const PER_LINE = 0.07,
  PER_PIXEL = PER_LINE / 21,
  PER_PINCH = 0.005;

export class ImageView {
  // `view` is null while it's fitted, so it stays fitted when the pane changes size. `focus`
  // gives the page the keyboard, so Escape closes the image.
  // `from` is its place in the doc, in the pane, for one that flies; the rest just show.
  constructor({ path, light = null, size, alt, id = null, from = null, phase = "open" }, focus) {
    Object.assign(this, {
      path,
      dark: path,
      light,
      size,
      alt,
      id,
      from,
      phase,
      focus,
      set: null,
      among: null,
      loading: false,
      view: null,
      goal: null,
      drag: null,
      boxTall: 84,
      entered: false,
      moving: false,
      closed: false,
      room: { width: 1, height: 1 },
    });
  }

  // `path` is the one on screen: the light copy in a light theme, when there is one. Each draw asks, so it follows the theme.
  wear(t) {
    this.path = forTheme({ path: this.dark, light: this.light }, t).path;
  }
  fit() {
    return fitted(this.size, this.room);
  }
  // A pane made larger can fit more of the image than the zoom did.
  zoomedIn() {
    return Boolean(this.view) && this.view.scale > this.fit().scale;
  }
  // Zoomed in or on the way there, so an arrow key moves it.
  pans() {
    return Boolean(this.size) && this.aim().scale > this.fit().scale;
  }
  shown() {
    return this.zoomedIn() ? placed(this.view, this.size, this.room) : this.fit();
  }
  aim() {
    return this.goal ?? this.shown();
  }
  middle() {
    return { x: this.room.width / 2, y: this.room.height / 2 };
  }

  jump(view) {
    this.goal = null;
    this.view = view.scale <= this.fit().scale ? null : view;
  }

  // Glides there. Asked again on the way, it heads for the new place from where it is.
  go(goal, cx) {
    this.view = this.shown();
    this.goal = goal;
    if (this.moving) return;
    this.moving = true;
    cx.spawn(async (cx) => {
      for (let last = Date.now(); this.goal && !this.closed;) {
        await cx.sleep(8);
        if (!this.goal) break;
        const now = Date.now(),
          next = toward(this.view, this.goal, Math.max(4, now - last));
        last = now;
        if (next === this.goal) this.jump(next);
        else this.view = next;
        cx.notify();
      }
      this.moving = false;
    });
  }

  zoom(by, point, cx) {
    const from = this.aim();
    this.go(scaledTo(from, from.scale * by, point, this.size, this.room), cx);
  }
  real(cx, point = this.middle(), scale = 1) {
    this.go(scaledTo(this.aim(), scale, point, this.size, this.room), cx);
  }

  // Moved some other way while the button is down: the drag goes on from here.
  redrag() {
    if (this.drag && !this.drag.kind) Object.assign(this.drag, { at: this.drag.last, from: this.aim(), moved: true });
  }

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

  // `shape` is what a drag draws while you're commenting, or null.
  press(e, shape = null) {
    const at = this.at(e);
    // The second press of a double click while commenting comes after the first put a pin there, whose box keeps the keyboard.
    if (!shape || e.click_count < 2) this.focus();
    if (!at) return;
    if (e.click_count !== 2) this.entered = false;
    this.drag = {
      at,
      last: at,
      from: this.size ? this.aim() : null,
      moved: false,
      ...(shape && this.size && { kind: "draw", shape, start: this.pointAt(at) }),
    };
  }
  // On an area, { id, spot }, or on one of its handles, whose own corner is at `left` and `top`: Herdr says where the pointer is
  // from there. What's typed in its box keeps the keyboard.
  grab(e, { id, spot }, handle, left, top) {
    const inside = this.at(e),
      at = inside && { x: left + inside.x, y: top + inside.y },
      { x, y, wide, high } = areaOn(spot, this.size),
      area = [x, y, x + wide, y + high].map(Math.round);
    if (at)
      this.drag = {
        at,
        last: at,
        moved: false,
        kind: "grab",
        id,
        shape: spot.shape,
        area,
        handle,
        start: this.pointAt(at),
      };
  }
  // The area being drawn, moved or resized, as the pointer has it now, or null. It's worked out each time, since the wheel can
  // move the picture under a pointer that holds still.
  drawing() {
    const { drag, size } = this;
    if (!drag?.kind || !drag.moved || !size) return null;
    const to = this.pointAt(drag.last),
      { start, shape, handle } = drag;
    if (drag.kind === "grab") {
      if (!handle) return { ...drag, area: areaMoved(drag.area, to.x - start.x, to.y - start.y, size) };
      // From where on the handle it was taken, so it doesn't jump to the pointer.
      const [x1, y1, x2, y2] = drag.area,
        on = handleAt({ x: x1, y: y1, wide: x2 - x1, high: y2 - y1 }, shape, handle);
      return {
        ...drag,
        area: areaSized(drag.area, shape, handle, { x: on.x + to.x - start.x, y: on.y + to.y - start.y }, size),
      };
    }
    // One that only passed beside the picture has none of it.
    const misses = (one, two, most) => Math.max(one, two) <= 0 || Math.min(one, two) >= most;
    return misses(start.x, to.x, size.width) || misses(start.y, to.y, size.height)
      ? null
      : { ...drag, area: areaFrom(start, to, shape, size) };
  }
  // Escape lets go of what's being drawn or moved, and says whether something was. A press that hasn't moved yet puts no pin after it either.
  letGo() {
    const had = Boolean(this.drag?.kind && this.drag.moved);
    if (this.drag?.kind) this.drag = null;
    return had;
  }

  move(e, cx, marks = null) {
    if (!this.drag || !this.size) return;
    // It was let go outside the window. What was drawn by then counts.
    if (e.pressed_button !== "left") {
      if (this.drag.kind) this.drawn(cx, marks);
      this.drag = null;
      cx.notify();
      return;
    }
    const at = this.at(e),
      dx = at.x - this.drag.at.x,
      dy = at.y - this.drag.at.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < DRAGGED) return;
    this.drag.moved = true;
    this.drag.last = at;
    if (this.drag.kind) {
      cx.notify();
      return;
    }
    this.jump(panned(this.drag.from, dx, dy, this.size, this.room));
    cx.notify();
  }

  // Where on the picture a point in the pane is, in its own pixels, between them and past its edges too.
  pointAt({ x, y }) {
    const { x: left, y: top, scale } = this.shown();
    return { x: (x - left) / scale, y: (y - top) / scale };
  }
  // Which of its pixels that's in, or the nearest one.
  pixelOf({ x, y }) {
    const within = (at, most) => Math.max(0, Math.min(most - 1, Math.floor(at)));
    return { x: within(x, this.size.width), y: within(y, this.size.height) };
  }

  // What a drag drew or moved, once it's let go.
  drawn(cx, marks) {
    const now = this.drawing(),
      { drag } = this;
    if (!now || !marks) return;
    if (now.kind === "grab") {
      marks.reshape(now.id, now.area);
      return;
    }
    // By how far the hand went too: zoomed far in, an area is a whole pixel of the picture at least, which is big on screen.
    const [x1, y1, x2, y2] = now.area,
      { scale } = this.shown(),
      to = this.pointAt(drag.last),
      went = Math.max(Math.abs(to.x - drag.start.x), Math.abs(to.y - drag.start.y));
    if (Math.min(went, Math.max(x2 - x1, y2 - y1)) * scale >= TINY) marks.draw(now.area, now.shape, cx);
    else marks.put(this.pixelOf(drag.start), cx);
  }

  // `marks` is what a comment put here does, as for `draw`, or null.
  release(e, cx, close, marks = null) {
    const { drag } = this;
    if (drag?.kind) this.drawn(cx, marks);
    this.drag = null;
    cx.notify();
    if (!drag || drag.moved || drag.kind === "grab") return;
    if (!this.size || !over(this.shown(), this.size, drag.at)) {
      if (e.click_count < 2) close(cx); // The second half of a double click on the doc's image lands here.
      return;
    }
    if (drag.kind) {
      if (e.click_count < 2) marks?.put(this.pixelOf(drag.start), cx);
    } else if (e.click_count === 2) {
      if (!this.entered) this.go(this.fit(), cx);
    } else if (!this.zoomedIn()) {
      this.entered = true;
      this.go(scaledTo(this.fit(), closer(this.fit()), drag.at, this.size, this.room), cx);
    }
  }

  wheel(e, cx) {
    if (!this.size) return;
    const { modifiers: m = {}, delta, delta_lines: lines } = e,
      at = this.at(e) ?? this.middle();
    const ui = settings().zoom ?? 1,
      pinching = m.control || m.platform,
      sideways = !pinching && Math.abs(delta.x) > Math.abs(delta.y);
    // Up and down always zooms, since a fitted picture has nowhere to move to. A drag moves it, and so does a wheel that tilts.
    if (sideways) {
      this.jump(panned(this.aim(), delta.x / ui, delta.y / ui, this.size, this.room));
      cx.notify();
    } else if (lines) this.zoom(Math.exp(lines.y * PER_LINE), at, cx);
    else this.pinch(Math.exp(delta.y * (pinching ? PER_PINCH : PER_PIXEL)), at, cx);
    this.redrag();
  }

  pinch(by, at, cx) {
    if (!this.size) return;
    const from = this.aim();
    this.jump(scaledTo(from, from.scale * by, at, this.size, this.room));
    this.redrag();
    cx.notify();
  }

  // The pointer inside the pane, in the sizes the page is laid out in.
  at(e) {
    const zoom = settings().zoom ?? 1,
      at = e.local_position;
    return at && { x: at.x / zoom, y: at.y / zoom };
  }

  // What the caption takes of the pane's width, and its lines.
  caption(room) {
    const words = plain(this.alt ?? ""),
      wide = Math.min(CAPTION, room.width - 2 * EDGE);
    return { words, wide, tall: words ? Math.min(LINES, Math.ceil(textPx(words, 13) / wide)) * LINE + GAP : 0 };
  }

  // `among` is { at, of, step } with more than one picture on the page. It stays as it was while this fades out.
  // `copy` is the button that copies it, or null, and `ask` hears a right click. `comment` is the button for a comment on
  // it, or null, and `box` what one is being written in: { id, wide, draw }, with `at` for one on a pin. `back` is what a press beside the picture does.
  // `pins` are { id, spot, open, sent, words }, and `openPin` what a press on one does. `marks` is what a comment put here does:
  // { put, draw, reshape }, with `shape` as what a drag draws while you're commenting and `tools` as what the bar has then. `send` is the button that sends
  // the comments, `sendWide` wide, and `line` what has to be said over the bar, like what was just removed.
  draw(
    t,
    room,
    icons,
    close,
    {
      copy = null,
      ask = null,
      comment = null,
      box: written = null,
      back = close,
      pins = [],
      marks = null,
      openPin = null,
      send = null,
      sendWide = 0,
      line: said = null,
    } = {},
  ) {
    const { among } = this;
    const caption = this.caption(room),
      taken = EDGE + BAR + GAP + caption.tall;
    // It keeps the spare room once the box is gone, so the picture doesn't jump then.
    if (written && !written.at) this.spare = SPARE;
    const short = room.height - taken < LEAST;
    this.room = { width: room.width, height: short ? room.height : room.height - taken, spare: this.spare };
    const { path, size, phase } = this,
      home = phase === "placed" || phase === "back",
      ms = { duration: phase === "back" ? BACK : phase === "open" ? 0 : GROW, easing: "ease-out" };
    const wide = PARTS.ends + (among ? PARTS.arrows : 0) + (send ? sendWide + 12 : 0) + PARTS.zoom,
      space = room.width - 2 * EDGE; // What the bar takes without Fit.
    const roomy = !send || wide <= space, // Room for the zoom. With none, the shapes take the arrows' place.
      tight = Boolean(marks?.shape && size) && !roomy,
      counted = among ? figuresPx(`${among.of} of ${among.of}`, TEXT) : 0;
    const view = size && this.shown(),
      inside = view && this.zoomedIn();
    // Closer to its picture than to the bar. Over the picture, it's right above the bar.
    const under = (e) => (short ? e.bottom(EDGE + BAR + GAP) : e.top(this.room.height - GAP));
    const { corner, box, line } = lookOf(t); // The corners and edge every menu has.
    const shape = (phase !== "back" && size && marks?.shape) || null,
      holds = this.drag?.kind ? this.drag : null;
    // A drag can end over any of them.
    const quiet = (e) =>
      e
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_mouse_up("left", (e, cx) => {
          cx.stop_propagation();
          if (this.drag?.moved) this.release(e, cx, back, marks);
        });
    const button = (id, glyph, tip, onClick, on = true) =>
      iconButton(
        id,
        `${icons}/${glyph}.svg`,
        on,
        t,
        (cx) => {
          cx.stop_propagation();
          onClick(cx);
          cx.notify();
        },
        tip,
      );
    const word = (id, label, tip, onClick, on = Boolean(size)) =>
      (!on ? div().id(id).text_color(`${t.dim}80`) : lit(t, id, div()).text_color(t.muted))
        .h(ROW)
        .px(8)
        .flex()
        .items_center()
        .justify_center()
        .text_size(TEXT)
        .font_medium()
        .when(on, (e) =>
          e
            .cursor_pointer()
            .map(tipOn(t, id, tip))
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              onClick(cx);
              cx.notify();
            }),
        )
        .child(label);
    // With more pictures, one that can't be copied keeps the button's place, dimmed, or the arrows would move under the pointer.
    const copies = copy ?? (among && button("zoomed-copy", "copy", "This image can't be copied", () => {}, false));
    const place =
      home && this.from
        ? this.from
        : size && { x: view.x, y: view.y, width: size.width * view.scale, height: size.height * view.scale };
    const faded = (el, out) => el.opacity(out ? 0 : 1).transition("opacity", ms),
      shade = (el) => faded(el, home),
      moving = (el) => ["left", "top", "width", "height"].reduce((e, side) => e.transition(side, ms), el);
    // On its way back the page under it takes the clicks again.
    const whole = div().id("zoomed").absolute().top(0).left(0).size_full().overflow_hidden(),
      stage =
        phase === "back"
          ? whole
          : whole
              .on_mouse_down("left", (e, cx) => {
                cx.stop_propagation();
                this.press(e, shape);
                cx.notify();
              })
              .when(Boolean(ask), (e) => e.on_mouse_down("right", ask))
              .on_window_mouse_move((e, cx) => this.move(e, cx, marks))
              .on_mouse_up("left", (e, cx) => {
                cx.stop_propagation();
                this.release(e, cx, back, marks);
              })
              .on_scroll_wheel((e, cx) => {
                cx.stop_propagation();
                this.wheel(e, cx);
              })
              .on_pinch((e, cx) => {
                cx.stop_propagation();
                this.pinch(1 + e.delta, this.at(e) ?? this.middle(), cx);
              })
              .map((e) =>
                holds?.kind === "draw"
                  ? e.cursor_crosshair()
                  : holds
                    ? gripped(e, holds.handle)
                    : !inside
                      ? e.cursor_pointer()
                      : this.drag
                        ? e.cursor_grabbing()
                        : e.cursor_grab(),
              );
    return (
      stage
        .map(tipRoom(t, "zoomed", 12))
        .child(shade(div().id("zoomed-behind").absolute().top(0).left(0).size_full().bg(t.background)))
        .child(
          size
            ? faded(
                moving(div().id("zoomed-picture").absolute().left(place.x).top(place.y).w(place.width).h(place.height)),
                home && !this.from,
              )
                .when(Boolean(shape) && holds?.kind !== "grab", (e) => e.cursor_crosshair())
                .child(image(path).size_full().rounded(7))
            : div()
                .w_full()
                .h(this.room.height)
                .flex()
                .items_center()
                .justify_center()
                .child(
                  path
                    ? image(path)
                        .max_w(room.width - 48)
                        .max_h(this.room.height - 48)
                    : div()
                        .max_w(Math.min(CAPTION, room.width - 48))
                        .text_size(16)
                        .text_color(t.muted)
                        .child(noPicture(this.alt, this.src, this.loading)),
                ),
        )
        .when(Boolean(caption.words && (path || this.loading)), (e) =>
          e.child(
            under(shade(div().id("zoomed-caption")).absolute())
              .left(0)
              .right(0)
              .flex()
              .justify_center()
              // Zoomed in, it would lie over the picture, and a comment's box lies over it.
              .child(
                div()
                  .id("zoomed-words")
                  .max_w(caption.wide)
                  .max_h(LINES * LINE)
                  .overflow_hidden()
                  .text_size(13)
                  .line_height(`${LINE}px`)
                  .text_center()
                  .text_color(t.muted)
                  .opacity(inside || (written && !written.at) || said ? 0 : 1)
                  .transition("opacity", 120)
                  .child(caption.words),
              ),
          ),
        )
        .children((pins.length || holds) && phase === "open" && view ? [this.pinned(t, view, pins, openPin)] : [])
        .child(
          quiet(
            shade(div().id("zoomed-close"))
              .absolute()
              .top(12)
              .right(12)
              .rounded(corner + 2)
              .border_1()
              .border_color(line)
              .bg(t.popover)
              .p(1),
          ).child(button("zoomed-x", "x", "Close", close)),
        )
        // The zoom stays there, dimmed, for a picture that can't be shown, so the arrows hold still.
        .when(Boolean(size || among), (e) =>
          e.child(
            shade(div().id("zoomed-tools"))
              .absolute()
              .bottom(EDGE)
              .left(0)
              .right(0)
              .flex()
              .justify_center()
              .child(
                quiet(
                  h_flex()
                    .id("zoomed-bar")
                    .map(tipRoom(t, "zoomed-bar", FLOAT_PAD))
                    .items_center()
                    .gap(2)
                    .p(FLOAT_PAD)
                    .rounded(box)
                    .border_1()
                    .border_color(line)
                    .bg(t.popover)
                    .map(raised.menu),
                )
                  .when(Boolean(among && !tight), (e) =>
                    e
                      .child(
                        button(
                          "zoomed-prev",
                          "arrow-left",
                          "Previous image (Left)",
                          (cx) => among.step(-1, cx),
                          among.at > 1,
                        ),
                      )
                      .child(
                        div()
                          .id("zoomed-at")
                          .w(counted)
                          .flex_none()
                          .flex()
                          .justify_center()
                          .text_size(TEXT)
                          .font_medium()
                          .text_color(t.foreground)
                          .child(figures(`${among.at} of ${among.of}`, TEXT)),
                      )
                      .child(
                        button(
                          "zoomed-next",
                          "arrow-right",
                          "Next image (Right)",
                          (cx) => among.step(1, cx),
                          among.at < among.of,
                        ),
                      )
                      .when(roomy, (e) => e.child(floatRule(t))),
                  )
                  // As wide as what it takes the place of, so nothing moves as you start commenting.
                  .when(Boolean(shape), (e) =>
                    e.child(
                      h_flex()
                        .id("zoomed-shapes")
                        .w(tight && among ? 2 * ROW + 4 + counted : ZOOM)
                        .flex_none()
                        .gap(2)
                        .items_center()
                        .justify_center()
                        .children(marks.tools),
                    ),
                  )
                  .when(!shape && roomy, (e) =>
                    e
                      .child(
                        button(
                          "zoomed-out",
                          "minus",
                          "Zoom out",
                          (cx) => this.zoom(1 / STEP, this.middle(), cx),
                          Boolean(inside),
                        ),
                      )
                      .child(
                        word(
                          "zoomed-real",
                          div()
                            .min_w(figuresPx(`${MOST * 100}%`, 13))
                            .flex()
                            .justify_center()
                            .child(figures(size ? `${Math.round(view.scale * 100)}%` : "–", 13)),
                          "Actual size",
                          (cx) => this.real(cx),
                        ),
                      )
                      .child(
                        button(
                          "zoomed-in",
                          "plus",
                          "Zoom in",
                          (cx) => this.zoom(STEP, this.middle(), cx),
                          Boolean(size),
                        ),
                      ),
                  )
                  .when(wide + PARTS.fit <= space, (e) =>
                    e
                      .child(floatRule(t))
                      .child(
                        word(
                          "zoomed-fit",
                          "Fit",
                          "Fit to the window",
                          (cx) => this.go(this.fit(), cx),
                          Boolean(inside),
                        ),
                      ),
                  )
                  .when(Boolean(copies || comment), (e) =>
                    e.child(floatRule(t)).children([copies, comment].filter(Boolean)),
                  )
                  .when(Boolean(send), (e) => e.child(floatRule(t)).child(send)),
              ),
          ),
        )
        .when(Boolean(said && !(written && !written.at)), (e) =>
          e.child(
            div()
              .absolute()
              .bottom(EDGE + BAR + GAP)
              .left(0)
              .right(0)
              .flex()
              .justify_center()
              .child(
                quiet(
                  div()
                    .id("zoomed-said")
                    .max_w(Math.min(SAID, room.width - 2 * EDGE))
                    .rounded(box)
                    .border_1()
                    .border_color(line)
                    .bg(t.popover)
                    .map(raised.menu),
                ).child(said),
              ),
          ),
        )
        // A right click on a comment's box isn't one on the picture. The wheel is: a click opens the box beside the pointer, and a wheel that stopped there looked broken.
        .when(Boolean(written?.at && view), (e) => e.child(this.beside(t, view, written, room, quiet)))
        .when(Boolean(written && !written.at), (e) =>
          e.child(
            div()
              .absolute()
              .bottom(EDGE + BAR + GAP)
              .left(0)
              .right(0)
              .flex()
              .justify_center()
              .child(
                quiet(pop(v_flex().id(written.id), t.motion?.here(written.id) ?? true))
                  .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
                  .w(Math.min(written.wide, room.width - 2 * EDGE))
                  .child(written.draw(Math.min(written.wide, room.width - 2 * EDGE)).map(raised.menu)),
              ),
          ),
        )
    );
  }

  // The pins and areas, over the picture wherever it's moved to. They fade in once it has grown, and a pin just put there drops onto its spot.
  // The area whose box is open can be moved and resized until it's sent.
  pinned(t, view, pins, open) {
    const now = this.drawing(),
      of = [this.size.width, this.size.height],
      drawn =
        now?.kind === "draw"
          ? [{ id: "drawing", spot: { area: now.area, shape: now.shape, of }, open: true, drawing: true }]
          : [];
    const layer = fadedIn(div(), "zoomed-pins", t.motion?.here("zoomed-pins") ?? true)
      .absolute()
      .top(0)
      .left(0);
    const under = []; // What an open area is moved by lies under every pin and line, so a pin in it can still be pressed.
    const over = [
      ...pins.map((one) => (now?.id === one.id ? { ...one, spot: { ...one.spot, area: now.area, of } } : one)),
      ...drawn,
    ].flatMap((one) => {
      const { x, y } = spotOn(one.spot, this.size),
        id = `pin-${one.id}`,
        off = one.spot.area ? PIN_OFF : 0,
        at = { ...one, x: view.x + x * view.scale + off, y: view.y + y * view.scale - off };
      const area = one.spot.area && this.onScreen(one.spot, view),
        { shape } = one.spot,
        holds = area && one.open && !one.sent && !one.drawing;
      const outline = area ? [ringOf(t, `area-${one.id}`, area, { shape, open: one.open, sent: one.sent })] : [];
      if (one.drawing) return outline;
      const grip = (name, handle, left, top) =>
        gripped(div().id(`${name}-${one.id}`).absolute().left(left).top(top), handle).on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.grab(e, one, handle, left, top);
          cx.notify();
        });
      if (holds) under.push(grip("hold", null, area.x, area.y).w(area.wide).h(area.high));
      const handles = holds
        ? HANDLES.map((handle) => {
            const { x, y } = handleAt(
              {
                x: area.x - ON_LINE,
                y: area.y - ON_LINE,
                wide: area.wide + 2 * ON_LINE,
                high: area.high + 2 * ON_LINE,
              },
              shape,
              handle,
            );
            // On a small area it reaches less far in, so there's still a middle to move it by.
            const [across, down] = [area.wide, area.high].map((long, i) => {
              const inside = Math.min(GRIP / 2, long / 4);
              return handle[i] ? inside : GRIP - inside;
            });
            return grip(`grip-${handle.join("")}`, handle, x - across, y - down)
              .size(GRIP)
              .child(
                dotOf(t)
                  .absolute()
                  .left(across - DOT / 2)
                  .top(down - DOT / 2),
              );
          })
        : [];
      const pin = pop(div(), !one.fresh || (t.motion?.here(id) ?? true), { top: -6 })
        .id(`${id}-in`)
        .absolute()
        .left(0)
        .top(0)
        .child(
          pinAt(t, id, at)
            .when(!one.open && Boolean(one.words), (e) => e.map(tipOn(t, id, one.words)))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
              cx.stop_propagation();
              open(one.id, cx);
              cx.notify();
            }),
        );
      return [...outline, ...handles, pin];
    });
    return layer.children([...under, ...over]);
  }
  onScreen(spot, view) {
    const { x, y, wide, high } = areaOn(spot, this.size);
    return { x: view.x + x * view.scale, y: view.y + y * view.scale, wide: wide * view.scale, high: high * view.scale };
  }
  // A pin's box, beside it and clear of the bar, and of the close button where it reaches that. How tall it is says Herdr once it has drawn it.
  // It's out of the way while something is drawn or moved, and still there, so what's typed in it goes on.
  beside(t, view, { id, at, draw }, room, quiet) {
    const { x, y } = spotOn(at, this.size),
      wide = Math.min(PIN_BOX, room.width - 2 * EDGE),
      pin = { x: view.x + x * view.scale, y: view.y + y * view.scale },
      area = at.area ? this.onScreen(at, view) : null;
    const spot = (top) =>
        besidePin(
          pin,
          { wide, tall: this.boxTall },
          { left: EDGE, top, right: room.width - EDGE, bottom: room.height - EDGE - BAR - GAP },
          area,
        ),
      first = spot(EDGE),
      { x: left, y: top } = first.x + wide > room.width - CORNER ? spot(CORNER) : first;
    return quiet(pop(v_flex().id(id), t.motion?.here(id) ?? true, {}))
      .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
      .absolute()
      .left(left)
      .top(top)
      .w(wide)
      .when(Boolean(this.drawing()), (e) => e.opacity(0))
      .on_size_change((size, cx) => {
        const tall = size.height / (settings().zoom ?? 1);
        if (Math.abs(tall - this.boxTall) > 0.5) {
          this.boxTall = tall;
          cx.notify();
        }
      })
      .child(draw(wide).map(raised.menu));
  }
}

// The pointer over an area, or over the handle at that end of it.
const gripped = (el, handle) =>
  !handle ? el.cursor_move() : handle[0] === handle[1] ? el.cursor_nwse_resize() : el.cursor_nesw_resize();
// A handle, which shows on any picture as a pin does.
const dotOf = (t) =>
  div()
    .size(DOT)
    .rounded(DOT / 2)
    .border(1.5)
    .border_color(t.focus)
    .bg(isDark(t) ? t.foreground : t.background);
