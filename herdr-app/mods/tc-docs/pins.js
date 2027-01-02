// A comment on one spot or one area of a picture. While you're commenting on the enlarged picture, a click puts a pin there and
// a drag draws a box, or whatever shape a hand draws with the marker (ink.js), and the comment's box opens beside it. What's sent says where it is, what's marked there, and
// has a close-up of it (close-up.mjs).
// A pin is a comment like any other (comments.js), whose part also has `spot`: { x, y, of, src, file }, in the picture's
// own pixels, with the size it had, its address in the doc, and Herdr's copy of it that was on screen. An area has
// `area`, [x1, y1, x2, y2] from the top left, and `shape` in place of x and y, and its pin stands on its edge. A "box" is that area, "ink"
// has the marker's strokes in `ink` and the area around them, and a "circle" fills it. Nothing draws a circle any more, and
// comments from before the marker still have one.

import { div, svg } from "gpui-kit";
import { isDark, lookOf, raised, textStyle } from "./shared/look.js";
import { isStill } from "./shared/motion.js";
import { uiFont } from "./shared/interface-font.js";
import { NEW, ringedMark, unreadDot } from "./shared/news-dot.js";
import { ringed } from "./shared/ringed.js";
import { closeUps, pinOf, isPagesCopy } from "./shared/close-ups.js";
import { placeOf } from "./comment-store.js";
import { inkMoved, inkPin } from "./ink.js";

// The pin on the enlarged picture, as big as the least a hand hits, and the one on the page, where the picture is smaller.
export const PIN = 24,
  SMALL_PIN = 18;
// The check on a sent one, by the pin's size: each leaves whole pixels around it, or its strokes would be soft on one side.
const CHECK = { [PIN]: 14, [SMALL_PIN]: 12 };
// Its number's size, with two digits still clear of the line around it.
const DIGITS = { [PIN]: 13, [SMALL_PIN]: 10.5 };
const RIM = 2,
  TIP = 4; // The line around a pin, and how round its tip is outside that, so it's still a little round inside.
export const PIN_BOX = 320; // How wide a pin's comment is: two or three short lines, so it covers little of what it's about.

// A drop whose sharp corner is on the spot, up and to the right of it, so it never covers what it's about. A mark in a mock-up is
// a violet ring with a number: this has neither. The picture under it doesn't change with the theme, so a pin doesn't either: light
// while it waits, dark once it's sent, and each with a line of the other around it, so it shows on any picture. With more than one on a picture
// it has its `number`, which its row under the picture has too, and alone it has a check once it's sent. `news` is an answer you haven't read.
// A mark that goes `left` stands to the left of its spot instead. It's drawn here as it is, and `pinAt` puts it on its spot.
// In a row it's `flat`, with nothing under it to stand off from.
export function pinFace(
  t,
  id,
  { open = false, sent = false, left = false, number = null, news = false, flat = false },
  size = PIN,
) {
  const [light, dark] = isDark(t) ? [t.foreground, t.background] : [t.background, t.foreground],
    went = sent && !open,
    line = open || went ? light : dark,
    rounds = (el, inset) => {
      const round = el.rounded(size / 2 - inset);
      return left ? round.rounded_br(TIP - inset) : round.rounded_bl(TIP - inset);
    };
  return rounds(div().id(id), 0)
    .relative()
    .flex_none()
    .size(size)
    .flex()
    .items_center()
    .justify_center()
    .when(!flat, raised.tip)
    .map((e) => ringed(e, { width: RIM, line, fill: open ? t.focus : went ? dark : light, rounds }))
    .when(number !== null, (e) =>
      e.child(
        div()
          .id(`number-${id}`)
          .text_size(DIGITS[size])
          .line_height(`${size}px`)
          .map(textStyle.mark)
          .text_color(open || went ? light : dark)
          .font_family(uiFont())
          .child(String(number)),
      ),
    )
    .when(number === null && went, (e) =>
      e.child(svg("mods/tc-docs/check-bold.svg").size(CHECK[size]).text_color(light)),
    )
    .when(news, (e) => e.child(ringedMark(left ? RIM : size - RIM, RIM, NEW, line, unreadDot(t)).id(`news-${id}`)));
}
// Where a pin stands for its spot at x and y.
export const pinPlace = ({ x, y, left = false }, size = PIN) =>
  div()
    .absolute()
    .left(left ? x - size - 1 : x + 1)
    .top(y - size - 1);
// The same for the small one on a picture in the page, `wide` and `high` there, for a spot in the picture's own pixels.
export function smallPinAt(spot, size, wide, high) {
  const at = spotOn(spot, size),
    off = spot.area ? PIN_OFF / 2 : 0;
  return {
    left: at.left,
    x: (at.x * wide) / size.width + (at.left ? -off : off),
    y: (at.y * high) / size.height - off,
  };
}
export const pinAt = (t, id, at, size = PIN) => pinPlace(at, size).child(pinFace(t, id, at, size));

// How far an area's pin stands off its line, so it's clear of the handle there.
export const PIN_OFF = 6;
// The line around an area, just outside it so nothing in it is covered. The box is { x, y, wide, high } on screen. In the colors of its pin,
// with the other color on its outer side only: on both, one state was a single line on a dark picture and a double one on a light one.
export function ringOf(t, id, { x, y, wide, high }, { shape, open = false, sent = false }) {
  const [light, dark] = isDark(t) ? [t.foreground, t.background] : [t.background, t.foreground],
    went = sent && !open,
    line = 2,
    out = line + 2;
  const ring = (el, by, width, color) =>
    el
      .absolute()
      .left(by)
      .top(by)
      .w(wide + 2 * (out - by))
      .h(high + 2 * (out - by))
      .border(width)
      .border_color(color)
      .rounded(shape === "circle" ? (wide + 2 * (out - by)) / 2 : Math.max(0, out + 1 - by));
  return div()
    .id(id)
    .absolute()
    .left(x - out)
    .top(y - out)
    .child(ring(div(), 0, 1, open || went ? light : dark))
    .child(ring(div(), 1, line, open ? t.focus : went ? dark : light));
}

// What a drag over a picture does, for the tooltip that says you can (shared/tip-face.js): the pointer goes over an area once, and the pin
// for its comment comes up. Drawn, since an animated picture would go round for as long as it's there. With less motion asked for,
// or with a tooltip right before it, it's the end of that at once.
const DRAG = { x: 72, y: 22, wide: 104, high: 44 },
  DRAGS = { duration: 600, delay: 150, easing: "ease-in-out" },
  /** @type {Transition} */
  PINS = { duration: 150, delay: 720, easing: "ease-out" };
export const DRAGGED = {
  wide: 240, // As wide as its words under it.
  tall: 88,
  draw(/** @type {Drawn} */ t, up) {
    // With less motion it's all there from the start, and stays so while the tooltip fades.
    const there = up || isStill();
    const { x, y, wide, high } = DRAG,
      moves = (el, ...sides) => (isStill() ? el : sides.reduce((e, side) => e.transition(side, DRAGS), el)),
      block = (left, top, w, h) => div().absolute().left(left).top(top).w(w).h(h).rounded(3).bg(`${t.foreground}26`);
    return div()
      .id("dragged")
      .relative()
      .w(this.wide)
      .h(this.tall)
      .overflow_hidden()
      .rounded(6)
      .border_1()
      .border_color(lookOf(t).line)
      .bg(t.background)
      .child(block(12, 12, 40, 62))
      .child(block(80, 30, 88, 8))
      .child(block(80, 46, 60, 8))
      .child(block(214, 38, 14, 36))
      .child(
        moves(
          div()
            .id("dragged-area")
            .absolute()
            .left(x)
            .top(y)
            .w(there ? wide : 0)
            .h(there ? high : 0),
          "width",
          "height",
        )
          .border(2)
          .border_color(t.focus)
          .rounded(4),
      )
      .child(
        moves(
          div()
            .id("dragged-pointer")
            .absolute()
            .left((there ? x + wide : x) - 3)
            .top((there ? y + high : y) - 3),
          "left",
          "top",
        ).child(svg("mods/tc-docs/pointer.svg").size(16).text_color(t.foreground)),
      )
      .child(
        div()
          .id("dragged-pin")
          .absolute()
          .left(0)
          .top(0)
          .opacity(there ? 1 : 0)
          .map((el) => (isStill() ? el : el.transition("opacity", PINS)))
          .child(pinAt(t, "dragged-drop", { x: x + wide + PIN_OFF - 6, y: y + 2, open: true }, SMALL_PIN)),
      );
  },
};

// The most of a picture a drag from one point to another takes in, in whole pixels.
/** @returns {Area} */
export function areaFrom(from, to, { width, height }) {
  const side = (one, two, most) => {
    const [a, b] = [one, two].map((at) => Math.max(0, Math.min(most, at))),
      start = Math.min(most - 1, Math.floor(Math.min(a, b)));
    return [start, Math.max(start + 1, Math.ceil(Math.max(a, b)))];
  };
  const [x1, x2] = side(from.x, to.x, width),
    [y1, y2] = side(from.y, to.y, height);
  return [x1, y1, x2, y2];
}
// An area moved, which stops whole at the picture's edge.
/**
 * @typedef {[number, number, number, number]} Area Its left, top, right and bottom.
 * @param {Area} area
 * @returns {Area}
 */
export function areaMoved([x1, y1, x2, y2], dx, dy, { width, height }) {
  const x = Math.round(Math.max(-x1, Math.min(width - x2, dx))),
    y = Math.round(Math.max(-y1, Math.min(height - y2, dy)));
  return [x1 + x, y1 + y, x2 + x, y2 + y];
}
// One dragged by a handle to `to`: a box by its corner, with the far one held, and a circle around its middle.
/** @returns {Area} */
export function areaSized([x1, y1, x2, y2], shape, [right, down], to, size) {
  if (shape !== "circle") return areaFrom({ x: right ? x1 : x2, y: down ? y1 : y2 }, to, size);
  const x = (x1 + x2) / 2,
    y = (y1 + y2) / 2,
    r = Math.max(1, Math.min(Math.hypot(to.x - x, to.y - y), x, y, size.width - x, size.height - y)),
    wide = Math.max(1, Math.floor(2 * r)),
    left = Math.round(x - wide / 2),
    top = Math.round(y - wide / 2);
  return [left, top, left + wide, top + wide];
}

// What an area's spot is once its area is `area`: ink goes along with it.
export const spotTo = (spot, area) => ({
  ...spot,
  area,
  ...(spot.ink && { ink: inkMoved(spot.ink, spot.area, area) }),
});

// Where its handles are, each with the way it goes: a box's corners, and the same four places on a circle.
const HALF = Math.SQRT1_2;
/** @type {[number, number][]} */
export const HANDLES = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
export const handleAt = ({ x, y, wide, high }, shape, [right, down]) =>
  shape === "circle"
    ? { x: x + (wide / 2) * (1 + (right ? HALF : -HALF)), y: y + (high / 2) * (1 + (down ? HALF : -HALF)) }
    : { x: x + right * wide, y: y + down * high };

// Where a pin's box goes, `wide` by `tall`, in a pane whose room for it is { left, top, right, bottom }: at the pin's right, and with no
// room there over it, or else under the spot. What was pinned is around the pin's corner, down and to the left of it, so a box at
// its left would cover that. It slides along to stay whole. One on an area, { x, y, wide, high }, goes on the first side of that with
// room for it, and only over an area that fills the pane. `side` is where that is of it, or null over it. A pin that goes `left` has its box at the left first.
export function besidePin({ x, y, left: toLeft = false }, { wide, tall }, { left, top, right, bottom }, area = null) {
  const GAP = 8,
    CLEAR = 28,
    within = (at, least, most) => Math.max(least, Math.min(most, at)),
    after = Math.max(x + 1 + PIN, area ? area.x + area.wide + 4 : 0) + GAP; // CLEAR is about a button's height.
  const before = area ? (toLeft ? Math.min(area.x, x - 1 - PIN) : area.x) - 4 - GAP - wide : 0;
  if (toLeft && before >= left) return { x: before, y: within(y - PIN - 1, top, bottom - tall), side: "left" };
  if (after + wide <= right) return { x: after, y: within(y - PIN - 1, top, bottom - tall), side: "right" };
  if (area) {
    const above = Math.min(area.y - 4, y - PIN - 1) - GAP - tall,
      below = area.y + area.high + 4 + GAP,
      along = within(area.x + area.wide - wide, left, right - wide);
    if (before >= left) return { x: before, y: within(area.y - 4, top, bottom - tall), side: "left" };
    if (above >= top) return { x: along, y: above, side: "above" };
    return below + tall <= bottom
      ? { x: along, y: below, side: "below" }
      : { x: right - wide, y: bottom - tall, side: null };
  }
  const over = y - PIN - 1 - GAP - tall;
  return {
    x: within(x + 1 + PIN - wide, left, right - wide),
    y: over >= top ? over : within(y + CLEAR, top, bottom - tall),
    side: over >= top ? "above" : "below",
  };
}

// How far what a pin is about reaches under the pin, on a picture drawn `high`, for a card that has to go under it.
const ROUND_SPOT = 24; // What's left in view around a spot with no area.
export function clearOf(spot, size, high) {
  const { area, ink, of } = spot;
  if (!area) return ROUND_SPOT;
  const by = high / size.height,
    down = ink ? size.width / of[0] : size.height / of[1];
  return Math.max(ROUND_SPOT, (area[3] * down - spotOn(spot, size).y) * by + PIN_OFF);
}
// How far over its pin's top an area reaches: ink's pin stands at its side.
export function riseOf(spot, size, high, pin = PIN) {
  if (!spot.area) return 0;
  const by = high / size.height,
    over = spotOn(spot, size).y - areaOn(spot, size).y;
  return Math.max(0, over * by - pin + PIN_OFF);
}
// Where a spot is on a picture of `size`, which can have been drawn again at another one. An area's is where its pin stands.
export function spotOn(spot, size) {
  if (spot.ink) {
    const { x, y, left } = inkPin(spot.ink),
      by = size.width / spot.of[0];
    return { x: x * by, y: Math.min(size.height, y * by), left };
  }
  if (spot.area) return handleAt(areaOn(spot, size), spot.shape, [1, 0]);
  return { x: (spot.x / spot.of[0]) * size.width, y: (spot.y / spot.of[1]) * size.height };
}
// Ink keeps its shape, so it goes by the width alone.
export function areaOn({ area: [x1, y1, x2, y2], ink, of }, { width, height }) {
  const across = width / of[0],
    down = ink ? across : height / of[1];
  return { x: x1 * across, y: y1 * down, wide: (x2 - x1) * across, high: (y2 - y1) * down };
}

// What each pin's close-up is, by the comment's id. Nothing here stops a send: a pin with none still says its spot.
export async function lookClose(doc, comments, copy) {
  const pins = comments
    .filter(({ on }) => on.spot)
    .map((comment) => {
      const { spot } = comment.on,
        { index, changed } = placeOf(doc, comment.on);
      return pinOf(comment, doc.path, changed ? spot.src : (doc.blocks[index]?.src ?? spot.src));
    });
  if (!pins.length) return {};
  // Of one marked before it was enlarged the script says whether it changed, from the name of the page's own copy (`isPagesCopy`).
  // Any other copy is named by what's in its file, so another name now is another picture, unless the script finds that every pixel is the same, as
  // after docs-pictures packed it. It was the light one in a light theme.
  const copies = new Map(
    await Promise.all(
      [...new Set(pins.flatMap(({ files: [seen, file] }) => (isPagesCopy(seen) ? [] : [file])))].map(
        /** @returns {Promise<[string, string[]]>} */ async (file) => [
          file,
          [await copy(file).catch(() => null)]
            .flatMap((now) => [now?.path, now?.light])
            .map((path) => path?.split("/").at(-1)),
        ],
      ),
    ),
  );
  const files = Object.fromEntries(
    pins.map(({ id, files: [seen, file] }) => [
      id,
      { file, changed: !isPagesCopy(seen) && !copies.get(file).includes(seen.split("/").at(-1)) },
    ]),
  );
  const found = await closeUps(
    pins.map((pin) => ({ ...pin, changed: files[pin.id].changed, light: Boolean(copies.get(pin.files[1])?.[1]) })),
  );
  return Object.fromEntries(pins.map(({ id }) => [id, { ...files[id], ...found[id] }]));
}
