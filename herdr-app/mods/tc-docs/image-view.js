// An image over the whole page. It opens fitted; the wheel or a pinch zooms where the pointer
// is, dragging moves it, a click on a fitted one goes to its real size, a double click fits it
// again, and a click beside it closes it. zoom.js holds where it sits. Its caption and the tools have
// room of their own under a fitted one. With more pictures on the page, the bar steps through them. A comment on it is
// written in a box over it, right above the bar, and the picture stays as it is.
//
// While you're commenting (`marks`) a click puts a pin there instead and a drag draws an area (pins.js), each with its box beside
// it, or takes along what's been written about the whole picture so far. While you're drawing a drag leaves ink (ink.js),
// which a view of its own draws as the hand moves (pen.js).
// The wheel still zooms, also halfway through a drag. An area can be moved and resized while its box is open, and ink moved.
// On a video a click plays or pauses it, and its controls are at the foot of what shows of it (clip.js). A comment is on the frame it stands at.
// The middle button held, or Space with the left one, moves the picture whatever else is on, over a pin and with a comment half written too,
// as in Figma, Excalidraw and tldraw. Nothing else hears that press.
//
// Opened with a click, it grows out of its place in the doc and flies back there when it closes, on
// Herdr's own animation, so a long doc isn't drawn again for every frame. `phase` is where that is:
// "placed" over the doc's own, "growing", "open", and "back" on its way home. With no place to
// fly to, or one that has moved since, it fades.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, window } from "herdr";
import { focused } from "./shared/one-read.js";
import { fitted, placed, scaledTo, panned, closer, over, toward, MOST } from "./zoom.js";
import { iconButton } from "./shared/buttons.js";
import { dragCursor } from "./shared/drag-cursor.js";
import { figures, figuresPx } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { floatRule } from "./shared/float-bar.js";
import {
  distance,
  FLOAT_PAD,
  ICON,
  LINE_HIGH,
  ROW,
  TEXT,
  WORDS_TALL,
  isDark,
  lookOf,
  raised,
  typeSize,
  textStyle,
  seenOver,
} from "./shared/look.js";
import { PICK, fadedIn, lit, pop } from "./shared/motion.js";
import { slideFrom } from "./shared/place.js";
import { forTheme } from "./shared/doc-images.js";
import { divider, layOver, pairName, pairWords, pairWordsSize, rowsOf } from "./shared/pairs.js";
import { plain } from "./shared/markdown.js";
import { boxEdge, noPicture, pictureBlock } from "./shared/page.js";
import { cut } from "./shared/page-edge.js";
import { ringedDot } from "./shared/ringed.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { INSET as CONTROLS, LIFT, atFoot } from "./clip.js";
import {
  HANDLES,
  PIN_BOX,
  PIN_OFF,
  areaOn,
  besidePin,
  handleAt,
  clearOf,
  riseOf,
  pinFace,
  pinPlace,
  ringOf,
  spotOn,
  spotTo,
} from "./pins.js";
import { inkArea, pointsOf } from "./ink.js";
import { marksOf } from "./pen.js";
import { DRAGGED, PictureHand } from "./picture-hand.js";
import { pretty } from "./shared/pretty.js";
import { FACT_SPACE } from "./shared/spaced.js";

/** @param {Theme} t @returns {`#${string}`} */
export const pictureShade = (t) => `${t.background}cc`;

const STEP = 1.5,
  ARROW = 80;
export const GROW = 260,
  BACK = 200; // In ms: long enough to follow, and shorter going, since by then it's in the way.
/** @returns {import("gpui-shell").TransitionPolicy} */
export const pace = (phase) => ({
  duration: phase === "back" ? BACK : phase === "open" ? 0 : GROW,
  easing: "ease-out",
});
const EDGE = 16,
  BAR = ROW + 2 * FLOAT_PAD + 2,
  GAP = 10,
  LINE = 19,
  CAPTION = 640,
  LINES = 5; // The bar is EDGE off the bottom, with the caption GAP above it: as wide as reads well, and at most LINES tall.
// How wide the parts of the bar are.
const WORDS_MOST = 8 * LINE_HIGH; // Of the words of a before and an after, which are two sentences each.
const ZOOM = 2 * ROW + 4 + 16; // The two buttons and the padding around the percentage.
const APART = 2, // Between two things in the bar, and more between two kinds of them, like the zoom and Copy, or Draw and Send.
  KINDS = 8,
  RULE = 9 + 2 * APART; // What the line takes, with APART on both sides of it.
const fitPx = () => Math.ceil(textPx("Fit", TEXT)) + 16;
const LEAST = 240; // A pane that would leave the picture less than this has them over it.
const SPARE = 200; // What a comment's box at its tallest covers of the picture above the bar.
const WRITES = 480; // The least a comment's box over the bar is wide. It's as wide as the bar where that's more, so their edges line up.
const SAID = 480; // About as wide as the bar under it.
const CORNER = 58; // What the close button takes of the corner it's in.

const GRIP = 24,
  DOT = 9,
  ON_LINE = 2; // How big an area's handle is to grab and to look at, and how far off the area the middle of its line is.
// A plain mouse wheel reports lines, three to a notch, and a trackpad or a mouse that scrolls smoothly only pixels, about 21 to the
// same line, so a turn zooms as far on each. With Ctrl held it's a pinch, which is a shorter move.
const PER_LINE = 0.07,
  PER_PIXEL = PER_LINE / 21,
  PER_PINCH = 0.005;

// How long the page's own copy stays under the whole one, which Herdr takes about a tenth of a second to open.
export const UNDER_MS = 1500;
const filling = (path, corner) =>
  image(path)
    .absolute()
    .inset_0()
    .size_full()
    .rounded(corner - 1);

const filled = (side) => div().absolute().top(0).left(0).size_full().child(side);

function waitingIn(t, size, room) {
  if (!size) return div().id("waits-zoomed");
  const { scale } = fitted(size, room);
  return pictureBlock(t, "zoomed", size.width * scale, size.height * scale, true);
}

export class ImageView extends PictureHand {
  // `view` is null while it's fitted, so it stays fitted when the pane changes size. `focus`
  // gives the page the keyboard, so Escape closes the image.
  // `from` is its place in the doc, in the pane, for one that flies; the rest just show.
  constructor({ path, light = null, size, alt, id = null, from = null, phase = "open", clip = null }, focus) {
    super();
    this.path = path;
    this.dark = path;
    this.light = light;
    this.under = null; // The page's own copy, { path, light }, which shows while Herdr opens the whole one.
    this.size = size;
    this.alt = alt;
    this.uncaptioned = false; // For one whose caption isn't for you to read.
    this.id = id;
    this.clip = clip; // What's known of a video, whose first frame the picture is.
    this.player = null; // What plays it: { parts(room), toggle(), press() }, as of the last draw.
    this.from = from;
    this.phase = phase;
    this.within = null; // The part of its page that shows, in the same pixels as `from`, for one whose place can go on past it.
    this.trip = null; // What's under way, so an earlier one that was turned around doesn't end it.
    this.focus = focus;
    this.set = null;
    this.among = null;
    this.pair = null;
    this.sliding = null;
    this.loading = false;
    this.waits = null; // How large one is that's taking long, for the block in its place.
    this.view = null;
    this.goal = null;
    this.hand = null;
    this.boxTall = 84;
    this.entered = false;
    this.moving = false;
    this.closed = false;
    this.room = { width: 1, height: 1 };
    // The page's: where it's read from, how large the pane was as it opened, and the comment being written on it.
    this.src = this.opened = this.writes = undefined;
  }

  // `path` is the one on screen: the light copy in a light theme, when there is one. Each draw asks, so it follows the theme.
  wear(t) {
    const { under } = this.pair?.pictures[1] ?? this;
    if (under) this.wholeAt ??= Date.now();
    else this.wholeAt = undefined;
    // Not for good, or what can be seen through would be there twice.
    const below = (one) => (one && Date.now() - this.wholeAt < UNDER_MS ? forTheme(one, t).path : null);
    this.below = below(this.under);
    this.path = forTheme({ path: this.dark, light: this.light }, t).path;
    if (this.pair)
      this.pair.shown = this.pair.pictures.map((one) => ({ ...forTheme(one, t), below: below(one.under) }));
  }
  compare(pictures, share, save = (_share) => {}) {
    const { size, boxes } = layOver(pictures.map((one) => one.size));
    if (this.pair && this.size.width !== size.width) {
      // Swapping both previews for their originals must leave the same patch under the pointer.
      const by = this.size.width / size.width;
      for (const place of new Set([this.view, this.goal, this.drag?.from])) if (place) place.scale *= by;
    }
    const side = this.drag?.side ?? this.markSide;
    this.carry(this.pair?.boxes[side], boxes[side]);
    this.pair = { pictures, shown: pictures, share, save, boxes };
    this.size = size;
    this.alt = [...new Set(pictures.map(({ alt, name }) => (alt && alt !== name ? alt : "")).filter(Boolean))].join(
      FACT_SPACE,
    );
    this.dark = this.path = pictures[1].path;
    this.light = pictures[1].light;
    this.loading = false;
  }
  // A picture saved at another size takes what's being drawn or moved on it along, from the box it was in to the one it's in now.
  carry(was, is) {
    const { drag, wet } = this;
    if (!drag?.kind || !was || !is || ["x", "y", "width", "height"].every((key) => was[key] === is[key])) return;
    const by = is.width / was.width,
      down = is.height / was.height,
      at = ({ x, y }) => ({ x: is.x + (x - was.x) * by, y: is.y + (y - was.y) * down });
    drag.start = at(drag.start);
    if (drag.area) {
      const [x1, y1, x2, y2] = drag.area,
        [one, two] = [at({ x: x1, y: y1 }), at({ x: x2, y: y2 })];
      drag.area = [one.x, one.y, two.x, two.y];
    }
    if (!wet || wet.dries) return;
    wet.stroke.carried(at, by);
    wet.done = []; // Its finished pieces are drawn where it was.
  }
  // Where one side is in the picture, in its pixels, and the view of that side by itself. With no pair it's all of it.
  boxOf(side) {
    return this.pair?.boxes[side] ?? { x: 0, y: 0, ...this.size };
  }
  // A mark stays on the side it's on, never on the ground beside it.
  bounds() {
    return this.boxOf(this.drag?.side ?? this.markSide);
  }
  sideView(view, { x, y }) {
    return { ...view, x: view.x + x * view.scale, y: view.y + y * view.scale };
  }
  // Which side a comment is on, by its place in the doc, or by the file it was put on, which can have another name by now.
  sideOf(spot, index = null) {
    const of = (is) => this.pair?.pictures.findIndex(is) ?? -1,
      here = index === null ? -1 : of((one) => one.index === index),
      side = here < 0 ? of(({ src }) => src && src === spot.src) : here;
    return side < 0 ? this.markSide : side;
  }
  // The line divides the visible part, even when the rest is many screens wide.
  split(view = this.shown()) {
    const left = Math.max(0, view.x),
      top = Math.max(0, view.y),
      wide = Math.min(this.room.width, view.x + view.scale * this.size.width) - left,
      high = Math.min(this.room.full ?? this.room.height, view.y + view.scale * this.size.height) - top;
    return { left, top, wide, high, x: Math.round(this.pair.share * wide) };
  }
  sideAt(x = undefined) {
    if (!this.pair) return null;
    if (x === undefined) return this.pair.share > 0.5 ? 0 : 1;
    const split = this.split();
    return x < split.left + split.x ? 0 : 1;
  }
  compared(t, place, corner, moves, grows) {
    const [before, after] = this.pair.shown,
      { left, x } = this.phase === "open" ? this.split() : this.splitIn(place);
    // One that doesn't fill the frame stands in its place there, on a ground that the other one doesn't show through.
    const by = place.width / this.size.width,
      ground = () =>
        div()
          .absolute()
          .inset_0()
          .size_full()
          .bg(seenOver(t.background, lookOf(t).over)),
      within = (side, parts) => {
        const { x, y, width, height } = this.boxOf(side);
        if (Math.abs(width - this.size.width) < 1 && Math.abs(height - this.size.height) < 1) return parts;
        const box = grows(
          div()
            .id(`pair-side-${side}`)
            .absolute()
            .left(x * by)
            .top(y * by)
            .w(width * by)
            .h(height * by),
        );
        return [ground(), box.children(parts)];
      };
    return [
      ...within(1, [...(after.below ? [filling(after.below, corner)] : []), filling(after.path, corner), ...moves(1)]),
      grows(
        div()
          .id("pair-before-zoomed")
          .absolute()
          .left(0)
          .top(0)
          .w(left + x - place.x)
          .h_full()
          .overflow_hidden()
          .bg(t.background),
      ).child(
        grows(div().id("pair-before-whole").absolute().left(0).top(0).w(place.width).h(place.height)).children(
          within(0, [...[before.below, before.path].filter(Boolean).map((path) => filling(path, corner)), ...moves(0)]),
        ),
      ),
    ];
  }
  // The same for the whole of it in its place, as it stands in the page and on the way there.
  splitIn({ x, y, width, height }) {
    return { left: x, top: y, wide: width, high: height, x: Math.round(this.pair.share * width) };
  }
  slider(t, view, lift, place, grows) {
    const { left, top, wide, high, x } = this.phase === "open" ? this.split(view) : this.splitIn(place),
      [before, after] = this.pair.shown;
    const down = (e, cx, on) => {
      if (this.handOn() || this.drag || this.phase === "back") return; // On its way back a press turns it around, here too.
      cx.stop_propagation();
      if (e.click_count === 2) this.divide(0.5);
      else this.sliding = { off: on.left + this.at(e).x - x };
      cx.notify();
    };
    const grip = 12; // A 24px target along the line, plus the whole round handle.
    return grows(div().id("pair-over-zoomed").absolute().left(left).top(top).w(wide).h(high))
      .child(pairName(t, "zoomed", before.name, 0, x, lift))
      .child(pairName(t, "zoomed", after.name, 1, wide - x, lift))
      .child(
        div()
          .id("pair-grip-zoomed")
          .absolute()
          .left(x - grip)
          .top(0)
          .w(2 * grip)
          .h(high)
          .cursor_ew_resize()
          .on_mouse_down("left", (e, cx) => down(e, cx, { left: x - grip })),
      )
      .children(
        divider("zoomed", x, wide, high, Boolean(this.sliding), down, grows).map((el, i) =>
          i
            ? el.map(
                tipOn(t, "pair-handle-zoomed", {
                  title: "Drag the line to compare",
                  under: "Zoom in and drag the picture to pan.",
                }),
              )
            : el,
        ),
      );
  }
  divide(share) {
    this.pair.share = Math.max(0, Math.min(1, share));
    this.pair.save(this.pair.share);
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
    return this.view && (this.pair || this.zoomedIn()) ? placed(this.view, this.size, this.room) : this.fit();
  }
  aim() {
    return this.goal ?? this.shown();
  }
  middle() {
    return { x: this.room.width / 2, y: this.room.height / 2 };
  }

  jump(view) {
    this.goal = null;
    this.view = (this.pair ? view.scale === this.fit().scale : view.scale <= this.fit().scale) ? null : view;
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
        this.turned(cx);
      }
      this.moving = false;
    });
  }

  // The picture is somewhere else now, and so is ink still being drawn on it.
  turned(cx) {
    cx.notify();
    if (this.wet && this.pen) cx.notify(this.pen);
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

  // Space goes down: until it's let go, a press takes hold of the picture. `takes` runs once one has, and `seen` is whether the pointer says so,
  // and `here` whether what heard it still has the keyboard.
  holds({ takes = null, seen = true, here = () => true } = {}) {
    this.hand = { takes, seen, here, inFront: window()?.active !== false, pane: focused()?.pane };
  }
  // Whether it was still down. Herdr only tells who has the keyboard that it was let go, so it counts as that once this window isn't in front, or
  // you're in another pane or a box beside the picture.
  handOn() {
    const { inFront, pane, here } = this.hand ?? {};
    if (this.hand && ((inFront && window()?.active === false) || focused()?.pane !== pane || !here())) this.hand = null;
    return Boolean(this.hand);
  }
  // Takes hold of the picture. What's typed in a comment keeps the keyboard, and what's being drawn goes on.
  grasp(e, button) {
    const at = this.at(e);
    if (!at || !this.size || (this.drag && this.drag.by !== button)) return;
    if (this.handOn()) this.hand.takes?.();
    this.hauled = true;
    this.drag = { at, last: at, from: this.aim(), moved: true, by: button, grasped: true };
  }
  // Lets it go, and says whether that button had it.
  ungrasp(button) {
    if (!this.drag?.grasped || this.drag.by !== button) return false;
    this.drag = null;
    return true;
  }

  // `shape` is what a drag draws while you're commenting, or null.
  press(e, shape = null, cx = null) {
    if (this.drag?.grasped && this.drag.by !== "left") return;
    if (this.handOn()) return this.grasp(e, "left");
    const at = this.at(e);
    // The second press of a double click while commenting comes after the first put a pin there, whose box keeps the keyboard.
    if (!shape || e.click_count < 2) this.focus();
    if (!at) return;
    if (shape && this.pair) this.markSide = this.sideAt(at.x);
    if (e.click_count !== 2) this.entered = false;
    if (shape && this.size) this.begin(at, shape, cx);
    else this.drag = { at, last: at, from: this.size ? this.aim() : null, moved: false, by: "left" };
  }
  // On an area, { id, spot }, or on one of its handles, whose own corner is at `left` and `top`: Herdr says where the pointer is
  // from there. What's typed in its box keeps the keyboard.
  grab(e, { id, spot, side = null }, handle, left, top) {
    const inside = this.at(e),
      at = inside && { x: left + inside.x, y: top + inside.y },
      box = this.boxOf(side),
      area0 = areaOn(spot, box),
      { wide, high } = area0,
      [x, y] = [area0.x + box.x, area0.y + box.y],
      /** @type {import("./pins.js").Area} */
      area = [Math.round(x), Math.round(y), Math.round(x + wide), Math.round(y + high)];
    if (at)
      this.drag = /** @type {import("./picture-hand.js").Drag} */ ({
        at,
        last: at,
        moved: false,
        by: "left",
        kind: "grab",
        id,
        spot,
        side,
        shape: spot.shape === "ink" ? "box" : spot.shape,
        area,
        handle,
        start: this.pointAt(at),
      });
  }

  move(e, cx, marks = null) {
    if (this.sliding) {
      if (e.pressed_button !== "left" || !this.pair) this.sliding = null;
      else {
        const { left, wide } = this.split();
        this.divide((this.at(e).x - left - this.sliding.off) / wide);
      }
      cx.notify();
      return;
    }
    if (!this.drag || !this.size) return;
    // It was let go outside the window. What was drawn by then counts.
    if (e.pressed_button !== this.drag.by) {
      if (this.drag.kind) this.drawn(cx, marks);
      this.drag = null;
      cx.notify();
      return;
    }
    const at = this.at(e),
      dx = at.x - this.drag.at.x,
      dy = at.y - this.drag.at.y;
    if (this.inks(at, cx)) return;
    if (!this.drag.moved && Math.hypot(dx, dy) < DRAGGED) return;
    this.drag.moved = true;
    this.drag.last = at;
    if (this.drag.kind) {
      cx.notify();
      return;
    }
    this.jump(panned(this.drag.from, dx, dy, this.size, this.room));
    this.turned(cx);
  }

  // `marks` is what a comment put here does, as for `draw`, or null.
  release(e, cx, close, marks = null) {
    this.sliding = null;
    const { drag } = this;
    if (drag?.grasped) {
      if (this.ungrasp("left")) cx.notify();
      return;
    }
    if (drag?.kind) this.drawn(cx, marks);
    this.drag = null;
    cx.notify();
    if (!drag || drag.moved || drag.kind === "grab") return;
    if (!this.size || !over(this.shown(), this.size, drag.at)) {
      if (e.click_count < 2) close(cx); // The second half of a double click on the doc's image lands here.
      return;
    }
    if (drag.kind) {
      // On the ground beside one side there's nothing to comment on.
      const box = this.boxOf(this.markSide);
      if (!over(this.sideView(this.shown(), box), box, drag.at)) marks?.none();
      else if (e.click_count < 2) marks?.put(this.pixelOf(drag.start), cx);
    } else if (this.player) this.player.press();
    else if (e.click_count === 2) {
      if (!this.entered) this.go(this.fit(), cx);
    } else if (!this.zoomedIn()) {
      this.entered = true;
      const fit = this.fit();
      this.go(
        scaledTo(fit, this.pair && fit.scale >= 1 ? fit.scale * 2 : closer(fit), drag.at, this.size, this.room),
        cx,
      );
    }
  }

  wheel(e, cx, at = this.at(e) ?? this.middle()) {
    if (!this.size) return;
    const { modifiers: m = {}, delta_lines: lines } = e;
    const ui = settings().zoom ?? 1,
      pinching = m.control || m.platform,
      // Shift turns the wheel sideways, which Windows and macOS have done by now for most mice.
      delta = m.shift && !pinching && !e.delta.x ? { x: e.delta.y, y: 0 } : e.delta,
      sideways = !pinching && Math.abs(delta.x) > Math.abs(delta.y);
    // Up and down always zooms, since a fitted picture has nowhere to move to. A drag moves it, and so does a wheel that tilts or one with Shift.
    if (sideways) {
      this.jump(panned(this.aim(), delta.x / ui, delta.y / ui, this.size, this.room));
      this.turned(cx);
    } else if (lines) this.zoom(Math.exp(lines.y * PER_LINE), at, cx);
    else this.pinch(Math.exp(delta.y * (pinching ? PER_PINCH : PER_PIXEL)), at, cx);
    this.redrag();
  }

  pinch(by, at, cx) {
    if (!this.size) return;
    const from = this.aim();
    this.jump(scaledTo(from, from.scale * by, at, this.size, this.room));
    this.redrag();
    this.turned(cx);
  }

  // What the caption takes of the pane's width, and its lines.
  caption(room) {
    const across = Math.min(CAPTION, room.width - 2 * EDGE);
    if (this.pair) {
      const { pictures } = this.pair,
        rows = rowsOf(
          pictures.map(({ name }) => name),
          pictures.map(({ alt }) => plain(alt ?? "")),
        ),
        room = across - 2 * distance.side,
        { wide, tall } = rows.length ? pairWordsSize(rows, room) : { wide: 0, tall: 0 };
      return {
        rows,
        room,
        words: rows.length > 0,
        wide: wide + 2 * distance.side,
        tall: tall && Math.min(WORDS_MOST, tall) + GAP,
      };
    }
    const words = this.uncaptioned ? "" : plain(this.alt ?? ""),
      wide = across;
    return {
      words,
      wide,
      tall: words ? Math.min(LINES, Math.ceil(textPx(words, typeSize.ui) / Math.max(1, wide - 16))) * LINE + GAP : 0,
    };
  }

  // `among` is { at, of, step } with more than one picture on the page. It stays as it was while this fades out.
  // `copy` is the button that copies it, or null, and `ask` hears a right click. `comment` has the buttons for what you say of it, each
  // { label, draw(wide) }, with `wide` as 0 for its icon alone. `box` is what a comment is being written in: { id, draw(wide) }, with `at` for
  // one on a pin and `keys` as the name its keys are bound by. `back` is what a press beside the picture does.
  // `pins` are { id, spot, open, sent, words }, and `openPin` what a press on one does and `cardOn` puts its conversation on it. `marks` is what a comment put here does:
  // { put, draw, ink, reshape, none }, with `none` for a drag that came to nothing, `shape` as what a drag draws while you're commenting and
  // `pen` as what draws wet ink. `send` is the button that sends the comments, `sendWide` wide, and `line` what has to be said over the bar,
  // like what was just removed.
  draw(
    /** @type {Drawn} */ t,
    room,
    icons,
    close,
    {
      copy = null,
      player = null,
      ask = null,
      comment = null,
      box: written = null,
      shaded = false,
      back = close,
      pins = [],
      marks = null,
      openPin = null,
      cardOn = (_one, face, _where) => face,
      send = null,
      sendWide = 0,
      line: said = null,
      lineAt = null,
    } = {},
  ) {
    const { among } = this;
    this.player = player;
    const caption = this.caption(room),
      taken = EDGE + BAR + GAP + caption.tall;
    // It keeps the spare room once the box is gone, so the picture doesn't jump then.
    if (written && !written.at) this.spare = SPARE;
    const short = room.height - taken < LEAST;
    this.room = {
      width: room.width,
      full: room.height,
      height: short ? room.height : room.height - taken,
      spare: this.spare,
      ...(this.pair && { fitLimit: MOST }),
    };
    const { path, size, phase } = this,
      home = phase === "placed" || phase === "back",
      ms = pace(phase);
    const space = room.width - 2 * EDGE;
    const view = size && this.shown(),
      inside = view && this.zoomedIn();
    // Closer to its picture than to the bar. Over the picture, it's right above the bar.
    const under = (e) => (short ? e.bottom(EDGE + BAR + GAP) : e.top(this.room.height - GAP));
    const { corner, box, rim } = lookOf(t); // The corners and edge every menu has.
    const shape = (phase !== "back" && size && marks?.shape) || null,
      holds = this.drag?.kind ? this.drag : null,
      // What the whole window shows once a drag is under way. Ink says nothing more after its press, so it has that from there.
      dragged =
        this.sliding || this.drag?.moved || this.drag?.shape === "ink"
          ? lookOfDrag(this.sliding ? "slide" : this.drag, Boolean(inside))
          : null,
      hand = phase !== "back" && Boolean(size) && ((this.handOn() && this.hand.seen) || Boolean(this.drag?.grasped));
    // A drag can end over any of them.
    this.pen = marks?.pen ?? null;
    const quiet = (e) =>
      e
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_mouse_up("left", (e, cx) => {
          cx.stop_propagation();
          if (this.sliding || this.drag?.moved || this.wet?.dries === null) this.release(e, cx, back, marks);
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
        .px(distance.side)
        .flex()
        .items_center()
        .justify_center()
        .text_size(TEXT)
        .map(textStyle.label)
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
    const copyable = copy ?? (among && button("zoomed-copy", "copy", "This image can't be copied", () => {}, false));
    const place =
      home && this.from
        ? this.from
        : size && { x: view.x, y: view.y, width: size.width * view.scale, height: size.height * view.scale };
    const edge = cut(t);
    const across = (side) => div().id(`zoomed-${side}`).absolute().left(place.x).w(place.width).h(1).bg(edge);
    const faded = (el, out) => el.opacity(out ? 0 : 1).transition("opacity", ms),
      shade = (el) => faded(el, home),
      // Ease into the trip too: drawing the page underneath can cost the first frame, which
      // jumped up to 170px with an ease-out. The shade and controls still fade immediately.
      flight = { ...ms, easing: "ease-in-out" },
      moving = (el) => ["left", "top", "width", "height"].reduce((e, side) => e.transition(side, flight), el);
    // Its place can go on under the top of its page. What's under there stays out of sight until it's on its way.
    const { within } = this,
      seen = within && (home ? within : { x: 0, y: 0, ...room }),
      inSight = (id, el) =>
        seen
          ? moving(
              div()
                .id(`zoomed-sight-${id}`)
                .absolute()
                .left(seen.x)
                .top(seen.y)
                .w(seen.width)
                .h(seen.height)
                .overflow_hidden(),
            ).child(
              moving(
                div().id(`zoomed-still-${id}`).absolute().left(-seen.x).top(-seen.y).w(room.width).h(room.height),
              ).child(el),
            )
          : el;
    const bar = this.bar(t, {
      room,
      space,
      inside,
      view,
      button,
      word,
      copy: copyable,
      comment,
      send,
      sendWide,
    });
    const writes = Math.min(Math.max(WRITES, bar.wide), space);
    // On its way back the page under it takes the clicks again.
    const whole = div().id("zoomed").absolute().top(0).left(0).size_full().overflow_hidden(),
      stage =
        phase === "back"
          ? whole
          : whole
              .on_mouse_down("left", (e, cx) => {
                cx.stop_propagation();
                this.press(e, shape, cx);
                cx.notify();
              })
              .when(Boolean(ask), (e) => e.on_mouse_down("right", ask))
              .on_mouse_down("middle", (e, cx) => {
                cx.stop_propagation();
                this.grasp(e, "middle");
                cx.notify();
              })
              .on_mouse_up("middle", (_e, cx) => {
                cx.stop_propagation();
                if (this.ungrasp("middle")) cx.notify();
              })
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
                this.sliding
                  ? e.cursor_ew_resize()
                  : holds?.kind === "draw"
                    ? e.cursor_crosshair()
                    : holds
                      ? gripped(e, holds.handle)
                      : !inside
                        ? e.cursor_pointer()
                        : this.drag
                          ? e.cursor_grabbing()
                          : e.cursor_grab(),
              )
              .when(Boolean(dragged), (e) =>
                e
                  .on_window_mouse_up(this.drag?.by ?? "left", (e, cx) => {
                    if (this.drag?.by !== "middle") this.release(e, cx, back, marks);
                    else if (this.ungrasp("middle")) cx.notify();
                  })
                  .child(
                    dragCursor(dragged, (e) =>
                      e.on_scroll_wheel((e, cx) => {
                        cx.stop_propagation();
                        this.wheel(e, cx, this.drag?.last);
                      }),
                    ),
                  ),
              );
    const pictured = () => [this.below, path].filter(Boolean).map((one) => filling(one, corner));
    // Its controls stay in sight however much of it is past the edges, and clear of the bar. They're away while you mark it, so no spot is under them.
    const foot = size && {
      left: Math.max(0, place.x) + CONTROLS,
      right: Math.max(0, room.width - place.x - place.width) + CONTROLS,
      bottom: Math.max(room.height - place.y - place.height, inside ? EDGE + BAR : 0) + CONTROLS,
    };
    const playing = foot && player?.parts(room.width - foot.left - foot.right),
      moves = (side) => (playing?.sides ? [filled(playing.sides[side])] : []);
    const worded =
      caption.words && (path || this.loading)
        ? [
            under(shade(div().id("zoomed-caption")).absolute())
              .left(0)
              .right(0)
              .flex()
              .justify_center()
              // Zoomed in, it would lie over the picture, and a comment's box lies over it.
              .child(
                div()
                  .id("zoomed-words")
                  .when(Boolean(caption.rows), (e) => e.w(caption.wide))
                  .max_w(caption.wide)
                  .max_h(caption.rows ? WORDS_MOST : LINES * LINE)
                  .px(distance.side)
                  .overflow_hidden()
                  .text_size(typeSize.ui)
                  .line_height(`${LINE}px`)
                  .when(!caption.rows, (e) => e.text_center())
                  .text_color(t.foreground)
                  .opacity(inside || (written && !written.at) || said ? 0 : 1)
                  .transition("opacity", 120)
                  .child(
                    caption.rows
                      ? pairWords(t, caption.rows, caption.room, ({ words }) => pretty(words), this.pair.share)
                      : pretty(caption.words),
                  ),
              ),
          ]
        : [];
    return (
      stage
        .map(tipRoom(t, "zoomed", 12))
        .when(!shaded, (e) =>
          e.child(shade(div().id("zoomed-behind").absolute().top(0).left(0).size_full().bg(pictureShade(t)))),
        )
        .children(short ? [] : worded) // Under the picture on its way, which starts where they'll be.
        .child(
          size
            ? inSight(
                "picture",
                faded(
                  moving(
                    div().id("zoomed-picture").absolute().left(place.x).top(place.y).w(place.width).h(place.height),
                  ),
                  home && !this.from,
                )
                  .when(Boolean(shape) && holds?.kind !== "grab", (e) => e.cursor_crosshair())
                  .when(Boolean(this.pair), (e) => e.children(this.compared(t, place, corner, moves, moving)))
                  .when(Boolean(playing), (e) => e.on_hover(playing.hover))
                  .when(!this.pair, (e) => e.children([...pictured(), ...moves(0)]))
                  .when(!inside && !home, (e) =>
                    e.child(
                      boxEdge(t)
                        .id("zoomed-rim")
                        .rounded(corner - 1)
                        .border_color(`${t.foreground}33`),
                    ),
                  ),
              )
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
                        .rounded(corner - 1)
                    : this.loading
                      ? waitingIn(t, this.waits, this.room)
                      : div()
                          .max_w(Math.min(CAPTION, room.width - 48))
                          .text_size(typeSize.body)
                          .text_color(t.muted)
                          .child(noPicture(this.alt, this.src)),
                ),
        )
        .children(short ? worded : [])
        .children(
          (pins.length || holds || marks?.pen) && phase === "open" && view
            ? this.pair
              ? this.pair.shown.flatMap((_, side) => {
                  const cut = this.split(view),
                    edge = cut.left + cut.x;
                  const left = side ? edge : 0,
                    width = side ? room.width - edge : edge;
                  const some = pins.filter((one) => one.side === side);
                  if (this.pair.share === side || !width || (!some.length && this.markSide !== side)) return [];
                  return [
                    div()
                      .absolute()
                      .left(left)
                      .top(0)
                      .w(width)
                      .h_full()
                      .overflow_hidden()
                      .child(
                        div()
                          .absolute()
                          .left(-left)
                          .top(0)
                          .w(room.width)
                          .h_full()
                          .child(this.pinned(t, view, some, openPin, shape, side, cardOn)),
                      ),
                  ];
                })
              : [this.pinned(t, view, pins, openPin, shape, null, cardOn)]
            : [],
        )
        .when(Boolean(this.pair && view), (e) =>
          e.child(inSight("slider", this.slider(t, view, playing ? LIFT : 0, place, moving))),
        )
        .when(Boolean(playing && phase === "open" && !shape), (e) => e.child(atFoot(playing.bar, foot)))
        .when(Boolean(edge && inside && place.y < 0), (e) => e.child(across("top").top(0)))
        .when(Boolean(edge && inside && place.y + place.height > room.height), (e) =>
          e.child(across("bottom").bottom(0)),
        )
        // Over every pin and mark, so a press there takes hold of the picture too, and under the bar and a comment's box.
        .when(hand, (e) =>
          e.child(
            div()
              .id("zoomed-hand")
              .absolute()
              .top(0)
              .left(0)
              .size_full()
              .map((e) => (this.drag?.grasped ? e.cursor_grabbing() : inside ? e.cursor_grab() : e.cursor_default()))
              .on_mouse_down("left", (e, cx) => {
                cx.stop_propagation();
                this.press(e, shape, cx);
                cx.notify();
              })
              .on_mouse_up("left", (e, cx) => {
                cx.stop_propagation();
                this.release(e, cx, back, marks);
              }),
          ),
        )
        .child(
          quiet(
            shade(div().id("zoomed-close"))
              .absolute()
              .top(12)
              .right(12)
              .rounded(box)
              .border_1()
              .border_color(rim)
              .bg(t.popover)
              .p(FLOAT_PAD),
          ).child(button("zoomed-x", "x", { title: "Close", keys: ["Esc"] }, close)),
        )
        // The zoom stays there, dimmed, for a picture that can't be shown, so the arrows hold still.
        .when(Boolean(size || among), (e) =>
          e.child(
            shade(div().id("zoomed-tools"))
              .absolute()
              .bottom(EDGE)
              .left(bar.x)
              .child(
                quiet(
                  h_flex()
                    .id("zoomed-bar")
                    .on_hover((on, cx) => {
                      this.heldNumbers = on ? bar.numbers : null;
                      if (!on) cx.notify();
                    })
                    .map(tipRoom(t, "zoomed-bar", FLOAT_PAD))
                    .items_center()
                    .gap(APART)
                    .p(FLOAT_PAD)
                    .line_height(WORDS_TALL)
                    .rounded(box)
                    .border_1()
                    .border_color(rim)
                    .bg(t.popover)
                    .map(raised.menu),
                ).children(bar.parts),
              ),
          ),
        )
        // A thread on a mark belongs beside it, just like the box it was written in.
        .when(Boolean(said && lineAt && view), (e) =>
          e.child(
            this.beside(
              t,
              view,
              {
                id: "zoomed-said",
                at: lineAt,
                width: SAID,
                draw: () => div().rounded(box).border_1().border_color(rim).bg(t.popover).child(said),
              },
              room,
              quiet,
            ),
          ),
        )
        .when(Boolean(said && !lineAt && !(written && !written.at)), (e) =>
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
                    .border_color(rim)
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
                  .when(Boolean(written.keys), (el) => el.key_context(written.keys))
                  .w(writes)
                  .child(written.draw(writes).map(raised.menu)),
              ),
          ),
        )
    );
  }

  // What's in the bar, as { x, wide, parts }, with `x` as where it starts. Its left is for looking: which picture, how large, and a copy. Its right is for
  // saying something: Comment, Draw and Send. The one line in it is between the two. A pane with no room for it all leaves out the words
  // beside Comment and Draw, then Fit, then the zoom, then copy, which a right click has too, and then which picture it is. Nothing in it comes, goes
  // or grows as you use it, so a button is where you left it.
  bar(t, { room, space, inside, view, button, word, copy, comment, send, sendWide }) {
    const { among, size } = this,
      tools = comment ?? [],
      percent = size ? `${Math.round(view.scale * 100)}%` : "–",
      count = among ? `${among.at} of ${among.of}` : "",
      numbers =
        this.heldNumbers?.space === space
          ? this.heldNumbers
          : {
              space,
              count: figuresPx(count, TEXT),
              zoom: figuresPx(percent, typeSize.ui),
            },
      dimensions = (one) => `${one.size.width} × ${one.size.height}`,
      pixels = this.pair
        ? [
            ...new Set(
              this.pair.pictures
                .filter((one, side) => view.scale * this.boxOf(side).width > 2 * one.size.width)
                .map(dimensions),
            ),
          ].join(" / ")
        : "",
      has = {
        steps: Boolean(among),
        count: true,
        copy: true,
        zoom: true,
        fit: true,
        words: true,
        pixels: Boolean(pixels),
      };
    const wideOf = ({ label }) => (has.words && label ? Math.ceil(textPx(label, TEXT)) + ICON + 6 + 18 : ROW);
    const row = (all, gap) => {
      const some = all.filter((px) => px > 0);
      return some.reduce((sum, px) => sum + px, 0) + Math.max(0, some.length - 1) * gap;
    };
    const wide = ({ count, zoom }) => {
      const looks = [
          has.steps ? 2 * ROW + APART + (has.count ? count + APART : 0) : 0,
          has.zoom ? ZOOM + zoom : 0,
          has.pixels ? Math.ceil(textPx(pixels, TEXT)) : 0,
          has.fit ? fitPx() : 0,
          copy && has.copy ? ROW : 0,
        ],
        says = [row(tools.map(wideOf), APART), send ? sendWide : 0];
      return row([row(looks, KINDS), row(says, gap)], RULE) + 2 * FLOAT_PAD + 2;
    };
    let gap = KINDS;
    const most = {
      count: among ? figuresPx(`${among.of} of ${among.of}`, TEXT) : 0,
      zoom: figuresPx(`${MOST * 100}%`, typeSize.ui),
    };
    for (const one of ["words", "fit", "zoom", "copy", "count", "steps", "pixels"]) {
      if (one === "steps" && wide(most) > space) gap = APART;
      if (wide(most) > space) has[one] = false;
    }
    const step = (id, glyph, tip, by, on) => button(id, glyph, tip, (cx) => among.step(by, cx), on);
    const kinds = (all, gap) => h_flex().flex_none().gap(gap).items_center().children(all.filter(Boolean));
    const looks = [
      has.steps && [
        step(
          "zoomed-prev",
          "arrow-left",
          { title: among.names?.[0] ?? "Previous image", keys: ["←"] },
          -1,
          among.at > 1,
        ),
        has.count &&
          div()
            .id("zoomed-at")
            .w(numbers.count)
            .flex_none()
            .flex()
            .justify_center()
            .text_size(TEXT)
            .map(textStyle.label)
            .text_color(t.foreground)
            .child(figures(count, TEXT)),
        step(
          "zoomed-next",
          "arrow-right",
          { title: among.names?.[1] ?? "Next image", keys: ["→"] },
          1,
          among.at < among.of,
        ),
      ],
      has.zoom && [
        button(
          "zoomed-out",
          "minus",
          { title: "Zoom out", keys: ["−"] },
          (cx) => this.zoom(1 / STEP, this.middle(), cx),
          Boolean(inside || (this.pair && view.scale > 1)),
        ),
        word(
          "zoomed-real",
          div().w(numbers.zoom).flex().justify_center().child(figures(percent, typeSize.ui)),
          "Actual size",
          (cx) => this.real(cx),
        ),
        button(
          "zoomed-in",
          "plus",
          { title: "Zoom in", keys: ["+"] },
          (cx) => this.zoom(STEP, this.middle(), cx),
          Boolean(size),
        ),
      ],
      has.pixels && [div().text_size(TEXT).text_color(t.muted).whitespace_nowrap().child(pixels)],
      has.fit && [
        word(
          "zoomed-fit",
          "Fit",
          { title: "Fit to the window", keys: ["0"] },
          (cx) => this.go(this.fit(), cx),
          Boolean(inside || (this.pair && view.scale !== this.fit().scale)),
        ),
      ],
      copy && has.copy && [copy],
    ]
      .filter(Boolean)
      .map((kind) => kinds(kind, APART));
    const says = [
      tools.length &&
        kinds(
          tools.map((tool) => tool.draw(has.words ? wideOf(tool) : 0)),
          APART,
        ),
      send,
    ].filter(Boolean);
    return {
      numbers,
      wide: wide(numbers),
      // Once even the arrows are gone, give up the side margins before clipping Copy comments.
      x: Math.round(Math.max(0, (room.width - wide(numbers)) / 2)),
      parts: [
        looks.length && kinds(looks, KINDS),
        looks.length && says.length && floatRule(t),
        says.length && kinds(says, gap),
      ].filter(Boolean),
    };
  }

  // The pins and areas, over the picture wherever it's moved to. They fade in once it has grown, and a pin just put there drops onto its spot.
  // The area whose box is open can be moved and resized until it's sent.
  pinned(t, view, pins, open, tool = null, side = null, on = (_one, face, _where) => face) {
    const active = side === null || side === this.markSide,
      size = this.boxOf(side),
      frame = this.drag?.kind && (active || this.drag.kind === "grab") ? this.drawing() : null,
      // What's being drawn is counted from the corner of both, and a side's comments from its own.
      now = frame && {
        ...frame,
        area: frame.area.map((at, i) => at - (i % 2 ? size.y : size.x)),
      },
      of = [size.width, size.height],
      drawn =
        now?.kind === "draw"
          ? [{ id: "drawing", spot: { area: now.area, shape: now.shape, of }, open: true, drawing: true }]
          : [];
    view = this.sideView(view, size);
    const key = side === null ? "zoomed-pins" : `zoomed-pins-${side}`;
    const layer = fadedIn(div(), key, t.motion?.here(key) ?? true)
      .absolute()
      .top(0)
      .left(0);
    const under = []; // What an open area is moved by lies under every pin and line, so a pin in it can still be pressed.
    const all = pins.map((one) => (now?.id === one.id ? { ...one, spot: { ...spotTo(one.spot, now.area), of } } : one));
    const ink = marksOf(
      side === null ? "ink" : `ink-${side}`,
      all
        .filter(({ spot }) => spot.ink)
        .map(({ spot }) => ({
          ink: spot.ink.filter((stroke) => `${stroke}` !== this.wet?.kept),
          scale: (view.scale * size.width) / spot.of[0],
        })),
      view,
    );
    const over = [...all, ...drawn].flatMap((one) => {
      const { x, y, left = false } = spotOn(one.spot, size),
        id = `pin-${one.id}`,
        off = one.spot.area ? PIN_OFF : 0,
        at = { ...one, left, x: view.x + x * view.scale + (left ? -off : off), y: view.y + y * view.scale - off };
      const area = one.spot.area && this.onScreen(one.spot, view, size),
        { shape } = one.spot,
        holds = area && one.open && !one.sent && !one.drawing && tool !== "ink"; // With the marker a drag always draws.
      const outline =
        area && !one.spot.ink ? [ringOf(t, `area-${one.id}`, area, { shape, open: one.open, sent: one.sent })] : [];
      if (one.drawing) return outline;
      const grip = (name, handle, left, top) =>
        gripped(div().id(`${name}-${one.id}`).absolute().left(left).top(top), handle).on_mouse_down("left", (e, cx) => {
          if (this.handOn()) return; // The picture under it hears that one.
          cx.stop_propagation();
          this.grab(e, one, handle, left, top);
          cx.notify();
        });
      if (holds) under.push(grip("hold", null, area.x, area.y).w(area.wide).h(area.high));
      const handles =
        holds && !one.spot.ink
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
          pinPlace(at).child(
            on(
              one,
              pinFace(t, id, { ...at, open: one.open || Boolean(one.lit) })
                .accessibility_label(`Your comment: ${one.words ?? ""}`)
                .on_hover((on, cx) => one.points?.(on, cx))
                .on_mouse_down("left", (_e, cx) => {
                  this.hauled = false;
                  if (!this.handOn()) cx.stop_propagation();
                })
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  if (this.hauled) return; // The picture was moved by it.
                  open(one.id, cx);
                  cx.notify();
                }),
              {
                left,
                clear: clearOf(one.spot, size, size.height * view.scale),
                rise: riseOf(one.spot, size, size.height * view.scale),
              },
            ),
          ),
        );
      return [...outline, ...handles, pin];
    });
    return layer.children([
      ink.edge,
      ...(active && this.pen && this.wet ? [this.pen] : []),
      ink.red,
      ...under,
      ...over,
    ]);
  }
  onScreen(spot, view, size = this.size) {
    const { x, y, wide, high } = areaOn(spot, size);
    return { x: view.x + x * view.scale, y: view.y + y * view.scale, wide: wide * view.scale, high: high * view.scale };
  }
  // Whether a spot is out of the window, once you moved or zoomed the picture.
  isAway(spot, index = null) {
    if (!this.size || !this.room) return false;
    const box = this.boxOf(this.sideOf(spot, index)),
      view = this.sideView(this.shown(), box),
      { x, y } = spotOn(spot, box),
      across = view.x + x * view.scale,
      down = view.y + y * view.scale;
    return across < 0 || down < 0 || across > this.room.width || down > (this.room.full ?? this.room.height);
  }
  // A pin's box, beside it and clear of the bar, and of the close button where it reaches that. How tall it is says Herdr once it has drawn it.
  // It's out of the way while something is drawn or moved, and still there, so what's typed in it goes on.
  beside(t, view, { id, at, index = null, draw, keys = null, width = PIN_BOX }, room, quiet) {
    const box = this.boxOf(this.sideOf(at, index));
    view = this.sideView(view, box);
    const { x, y, left: toLeft = false } = spotOn(at, box),
      wide = Math.min(width, room.width - 2 * EDGE),
      pin = { x: view.x + x * view.scale, y: view.y + y * view.scale, left: toLeft },
      areaOf = (spot) => (spot.area ? this.onScreen(spot, view, box) : null);
    const spot = (top, area) =>
        besidePin(
          pin,
          { wide, tall: this.boxTall },
          { left: EDGE, top, right: room.width - EDGE, bottom: room.height - EDGE - BAR - GAP },
          area,
        ),
      by = (area) => {
        const first = spot(EDGE, area);
        return first.x + wide > room.width - CORNER ? spot(CORNER, area) : first;
      };
    // Beside the first stroke, so it doesn't jump as an arrow gets its head. It moves only off ink it would cover.
    const across = at.ink && (view.scale * box.width) / at.of[0],
      first = by(areaOf(at.ink ? { ...at, area: inkArea([at.ink[0]], { width: at.of[0], height: at.of[1] }) } : at)),
      covers = at.ink?.slice(1).some((stroke) =>
        pointsOf(stroke).some(([inkX, inkY]) => {
          const [px, py] = [view.x + inkX * across - first.x, view.y + inkY * across - first.y];
          return px > -GAP && px < wide + GAP && py > -GAP && py < this.boxTall + GAP;
        }),
      ),
      { x: left, y: top, side } = covers ? by(areaOf(at)) : first;
    return quiet(v_flex().id(id))
      .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
      .absolute()
      .left(left)
      .top(top)
      .w(wide)
      .when(Boolean(keys), (e) => e.key_context(keys))
      .opacity(this.drawing() || this.drag?.shape === "ink" ? 0 : 1)
      .transition("opacity", PICK)
      .on_size_change((size, cx) => {
        const tall = size.height / (settings().zoom ?? 1);
        if (Math.abs(tall - this.boxTall) > 0.5) {
          this.boxTall = tall;
          cx.notify();
        }
      })
      .child(
        // Out of its pin. Its own box moves with the picture, so what slides is inside it.
        pop(div(), t.motion?.here(id) ?? true, side ? slideFrom(side, 4) : {})
          .id(`${id}-in`)
          .child(draw(wide).map(raised.menu)),
      );
  }
}

// The same for the whole window, while a hand pans the picture, or draws on it, or moves or resizes an area.
const lookOfDrag = (drag, inside) =>
  drag === "slide"
    ? "sideways"
    : drag.kind === "draw"
      ? "crosshair"
      : drag.kind
        ? !drag.handle
          ? "move"
          : drag.handle[0] === drag.handle[1]
            ? "falling"
            : "rising"
        : inside || drag.grasped
          ? "grabbing"
          : null;
// The pointer over an area, or over the handle at that end of it.
const gripped = (el, handle) =>
  !handle ? el.cursor_move() : handle[0] === handle[1] ? el.cursor_nwse_resize() : el.cursor_nesw_resize();
// A handle, which shows on any picture as a pin does.
const dotOf = (t) =>
  ringedDot(div(), DOT, { width: 1.5, line: t.focus, fill: isDark(t) ? t.foreground : t.background });
