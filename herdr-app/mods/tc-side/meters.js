// The three meters at the sidebar's foot: a ring each, that fills with how much of it is used, around an icon that says what
// it is. All of one kind, so how full they are compares at a glance, each in its own color until it runs high. The icons are drawn for
// the 12px they get, a pixel to a line, since a 24px one shrunk to that is a smudge.

import { div, svg, PathBuilder } from "gpui-kit";
import { DRIFT, isStill } from "./shared/motion.js";
import { at } from "./shared/shapes.js";

export const RING = 22;
const THICK = 2,
  GLYPH = 12,
  FRAME = 33; // Thirty a second: a ring is small, and each one draws the whole foot.

// From the top, clockwise, a quarter at a time: Herdr finds an arc's center from its two ends, and in one long arc those come so
// close that the whole ring lands a pixel off.
const paths = new Map();
export function arc(size, thick, part) {
  const key = `${size} ${thick} ${part}`,
    r = (size - thick) / 2,
    c = size / 2;
  if (!paths.has(key)) {
    /** @type {(turn: number) => [number, number]} */
    const spot = (turn) => [c + r * Math.sin(turn * 2 * Math.PI), c - r * Math.cos(turn * 2 * Math.PI)],
      path = PathBuilder.stroke(thick).move_to(...spot(0));
    for (const end of [0.25, 0.5, 0.75, 1]) {
      path.arc_to(r, r, 0, false, true, ...spot(Math.min(end, part)));
      if (part <= end) break;
    }
    paths.set(key, path.build());
  }
  return paths.get(key);
}
// Any use at all shows, and only what's used up closes the ring. In steps of half a percent, so few paths are kept.
export const partOf = (used) =>
  used <= 0 ? 0 : used >= 100 ? 1 : Math.min(0.96, Math.max(0.04, Math.round(used * 2) / 200));

// One that isn't known is an empty ring with its icon faded.
export function meter(t, one, used, shown = used) {
  return ringed(t, one, used, shown, RING).child(
    svg(one.icon)
      .size(GLYPH)
      .flex_none()
      .text_color(colorAt(t, one, used)),
  );
}
const colorAt = (t, { high, color = t.muted }, used) => (used === null ? t.dim : used >= high ? t.nearly_full : color);
function ringed(t, one, used, shown, size) {
  const drawn = (part, color) =>
      globalThis.window
        .paint_path(arc(size, THICK, part), color)
        .absolute()
        .inset_0(),
    part = shown === null ? 0 : partOf(shown);
  return div()
    .id(`meter-${one.id}`)
    .relative()
    .size(size)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .child(drawn(1, at(t.muted, 0.25)))
    .when(part > 0, (el) => el.child(drawn(part, colorAt(t, one, used))));
}

// One of the folded sidebar's: its number stands where the icon does in the open one's, so it's as large as the ring of who's at work
// (rail.js). Which is which goes by color and order, and the card beside it names each. An icon in there too crowded the number (1/1).
export const DIAL = 26;
export function dial(t, one, used, number) {
  return ringed(t, one, used, used, DIAL).child(number);
}

// Takes each ring from one reading to the next, since Herdr can't move an arc by itself. Nothing runs while they hold still. Each step has
// Herdr lay out the whole window again, so there's one only once a ring has gone a pixel: ten at every reading, however small, came to a
// draw a second all day (2026-12-25).
const PIXEL = 100 / (Math.PI * (RING - THICK)); // As a share of the ring, in percent.
export class Easing {
  constructor() {
    this.going = new Map();
    this.waits = false;
  }
  // Where `id` is on its way to `to`. The first reading is simply there, and so is one less than a pixel off.
  at(id, to, cx, now = Date.now()) {
    const was = this.going.get(id),
      from = was && (was.to === null || now - was.at >= DRIFT.duration ? was.to : was.drawn);
    if (!was || to === null || from === null || isStill() || Math.abs(to - from) < PIXEL) {
      this.going.set(id, { from: to, to, at: 0, drawn: to });
      return to;
    }
    // Its first step is in this draw.
    if (was.to !== to) this.going.set(id, { from, to, at: now - FRAME });
    const one = this.going.get(id);
    one.drawn = this.where(one, now);
    this.run(cx);
    return one.drawn;
  }
  where({ from, to, at: start }, now) {
    const share = Math.min(1, Math.max(0, (now - start) / DRIFT.duration));
    return to + (from - to) * (1 - share) ** 3;
  }
  // The next draw, once a ring has gone a pixel or is there. Another draw can have taken it there first, and then this ends.
  run(cx) {
    const left = () => [...this.going.values()].filter(({ drawn, to }) => drawn !== to);
    if (this.waits || !cx || !left().length) return;
    this.waits = true;
    const look = (cx) => {
      const now = Date.now(),
        rings = left(),
        moved = rings.some((one) => Math.abs(this.where(one, now) - one.drawn) >= PIXEL),
        there = rings.filter((one) => this.where(one, now) === one.to);
      for (const one of there) one.drawn = one.to; // Or one that went away meanwhile, like the limit's, would be waited for each time.
      if (rings.length && !moved && !there.length) {
        cx.timer.after(FRAME, look);
        return;
      }
      this.waits = false;
      if (rings.length) cx.notify();
    };
    cx.timer.after(FRAME, look);
  }
}
