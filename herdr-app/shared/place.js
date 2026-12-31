// Where something that opens goes, one rule for every tooltip, card and menu: the side it's meant for, or, where it
// doesn't fit there, the side with more room. Along the other way its edge lines up with the edge of what it belongs to,
// by the same rule: from the left, or from the right near the window's right edge. Only what fits nowhere slides over what
// it belongs to, and Herdr does that by itself, since it keeps all that opens inside the window.

import { div } from "gpui-kit";
import { settings } from "herdr";

// How near the window's edge anything comes, in window px, which is where Herdr stops it too.
export const EDGE = 8;
// How short a room can come out at a zoom though the box fits it to the pixel.
export const HAIR = 0.01;
const OTHER = { above: "below", below: "above", left: "right", right: "left" };

// `room` is how far each side goes, and `need` how far it has to.
export const sideOf = (wanted, need, room) =>
  room[wanted] >= need - HAIR || room[wanted] >= room[OTHER[wanted]] ? wanted : OTHER[wanted];

// The window's edges at the person's zoom. A test has none, and then everything fits.
export function windowRoom() {
  const size = globalThis.window?.viewport_size?.(),
    zoom = settings()?.zoom ?? 1,
    edge = EDGE / zoom;
  return {
    left: edge,
    top: edge,
    right: size?.width ? size.width / zoom - edge : Infinity,
    bottom: size?.height ? size.height / zoom - edge : Infinity,
  };
}

// Where a box `size` goes that belongs to `box`, inside `room`: its `side`, and whether it ends where `box` does, for one
// over or under it at the right edge and for one beside it at the bottom, from where it grows up. `end` asks for that where
// both fit, and `gap` is what's kept between the two.
export function placed(box, { width, height }, side, { gap = 0, end = false, room = windowRoom() } = {}) {
  const over = side === "above" || side === "below",
    right = box.x + box.width,
    bottom = box.y + box.height;
  const from = sideOf(side, (over ? height : width) + gap, {
    above: box.y - room.top,
    below: room.bottom - bottom,
    left: box.x - room.left,
    right: room.right - right,
  });
  const along = over
    ? sideOf(end ? "left" : "right", width, { right: room.right - box.x, left: right - room.left }) === "left"
    : sideOf(end ? "above" : "below", height, { below: room.bottom - box.y, above: bottom - room.top }) === "above";
  return { side: from, end: along };
}

// Where a tooltip `width` wide stands along `box`, so it would look placed on purpose if it were always there: over the
// middle of what it names, then slid in only as far as the boxes around that have it. So one in the middle of a bar is
// centered and one at the bar's end ends where the bar's buttons do. `start` lines it up with where the words begin instead, for
// a line of them. `rooms` are those boxes, the smallest first, each { left, right } less its own padding. One that's narrower
// than the tooltip holds it by the edge that's nearer. Says which part of it is held, and where, since its real width is only
// known to a few percent.
export function along(box, width, rooms, start = false) {
  const middle = box.x + box.width / 2;
  /** @type {{ hold: "left" | "center" | "right", x: number }} */
  let at = start ? { hold: "left", x: box.x } : { hold: "center", x: middle };
  for (const { left, right } of rooms) {
    const from = at.x - { left: 0, center: width / 2, right: width }[at.hold],
      near = box.x - left - (right - box.x - box.width);
    if (width > right - left) {
      if (at.hold === "center" && Math.abs(near) >= 1)
        at = near < 0 ? { hold: "left", x: left } : { hold: "right", x: right };
    } else if (from < left) at = { hold: "left", x: left };
    else if (from + width > right) at = { hold: "right", x: right };
  }
  return at;
}

// The same for a card over a small thing in a wider part, like a ring at the sidebar's foot: how far its left edge is from the window's.
export function overMiddle(box, width, room) {
  const { hold, x } = along(box, width, [room]);
  return Math.max(room.left, x - { left: 0, center: width / 2, right: width }[hold]);
}

// The corner of what opens that's held to what it belongs to, by Herdr's name for it.
export const anchorOf = ({ side, end }) =>
  ({
    above: `bottom_${end ? "right" : "left"}`,
    below: `top_${end ? "right" : "left"}`,
    right: `${end ? "bottom" : "top"}_left`,
    left: `${end ? "bottom" : "top"}_right`,
  })[side];
// Where it slides in from, always out of what it belongs to.
export const slideFrom = (side, px) =>
  ({ above: { top: px }, below: { top: -px }, right: { left: -px }, left: { left: px } })[side];
// The gap to what it belongs to, as padding, since Herdr doesn't count a margin on the side it holds.
export const gapTo = (side, px) => (el) => el[{ above: "pb", below: "pt", right: "pl", left: "pr" }[side]](px);

// A box as an event has it, in window px, which a person's zoom has grown.
export const unzoomed = (box) => {
  const zoom = settings()?.zoom ?? 1;
  return box && { x: box.x / zoom, y: box.y / zoom, width: box.width / zoom, height: box.height / zoom };
};

// For what's only measured once it's drawn. It's settled as it opens and holds for as long as it's up, so nothing jumps
// from side to side while it's read. Where even the tallest it can be fits, that takes no measuring.
const LOAD = `tall-${Date.now()}`; // Herdr says a size only when it changes, and remembers it by the id through a reload.
export class Placing {
  constructor() {
    this.talls = new Map();
    this.now = null;
  }
  clear() {
    this.now = null;
  }
  // For the draw after the first: whatever it went by is what it keeps, so nothing waits out of sight on a size that never
  // comes. Says whether that changed anything.
  settle() {
    const { now } = this;
    if (!now || now.sure) return false;
    now.sure = true;
    return true;
  }
  // `most` is the tallest it gets, which it says back, as it was once it was settled. `sure` is false for a draw it can't be told from yet, so keep that one out of sight.
  at(id, box, width, most, side, { end = false, gap = 0 } = {}) {
    const want = `${id} ${side} ${end}`,
      { now } = this;
    if (now?.want === want && now.sure) return now;
    if (!box) return (this.now = { id, want, side, end, most, sure: true });
    const whole = placed(box, { width, height: most }, side, { end, gap }),
      had = this.talls.get(id),
      // One that was cut to less room than it has here, or that had more, would come out as tall as something else.
      tall = had && (had.most === most || (had.tall < had.most && had.tall <= most)) ? had.tall : undefined,
      fits = whole.side === side && whole.end === end;
    return (this.now = {
      id,
      want,
      most,
      ...(fits || tall === undefined ? whole : placed(box, { width, height: tall }, side, { end, gap })),
      sure: fits || tall !== undefined,
    });
  }
  // Goes on what's drawn, and says how tall it came out. `early` is whether it can still move, since nobody has seen it.
  measures(id, early, redraw) {
    return (el) =>
      el.child(
        div()
          .id(`${LOAD}-${id}`)
          .absolute()
          .inset_0()
          .on_size_change(({ height }, cx) => {
            const tall = height / (settings()?.zoom ?? 1) + 2; // Its line, which is around what's measured.
            const had = this.talls.get(id),
              most = this.now?.id === id ? this.now.most : undefined;
            this.talls.set(id, { tall, most });
            if (had?.tall === tall && had.most === most) return;
            if (this.now?.id === id && (!this.now.sure || early())) {
              this.now = null;
              redraw(cx);
            }
          }),
      );
  }
}
