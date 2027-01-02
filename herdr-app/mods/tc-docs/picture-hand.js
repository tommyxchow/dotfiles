// What a held button draws on a picture: a press is a pin, a drag an area (pins.js) or, with the marker, ink (ink.js). The enlarged picture
// (image-view.js) and the one in the page (page-hand.js) are both this, so a mark is made the same way on either.
// Whoever extends it says where the picture is, as `shown()`, and what a mark does is `marks`, as `draw` in image-view.js has it.

import { settings } from "herdr";
import { isStill } from "./shared/motion.js";
import { areaFrom, areaMoved, areaSized, handleAt } from "./pins.js";
import { Stroke, inkArea, strokeOf } from "./ink.js";
import { Wet } from "./pen.js";

export const DRAGGED = 4; // A press that moves less than this is a click.
const TINY = 10; // An area smaller than this on screen, both ways, was a click by a hand that moved, so it's a pin.

/**
 * What a held button is doing: moving the picture, or with a `kind`, drawing an area on it or moving one of those.
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{
 *   at: Spot, last: Spot, moved: boolean, by: string, from?: object, grasped?: boolean,
 *   kind?: "draw" | "grab", shape?: string, start?: Spot, id?: string, side?: number | null, spot?: any,
 *   area?: import("./pins.js").Area, handle?: [number, number] | null,
 * }} Drag
 */
export class PictureHand {
  /** @type {{ width: number, height: number } | null} */
  size = null;
  /** @type {Drag | null} */
  drag = null;
  wet = null; // The ink that isn't a comment's yet, from the press until it has settled,
  pen = null; // and the small view that draws it.
  closed = false;
  // Where the picture is: its corner, and how many times its own pixels it's shown.
  /** @returns {{ x: number, y: number, scale: number }} */
  shown() {
    return { x: 0, y: 0, scale: 1 };
  }

  // The part of it a mark stays in, in its own pixels: all of it, or one side of a pair (image-view.js).
  bounds() {
    return { x: 0, y: 0, ...this.size };
  }

  // A press at `at` with a tool on, which draws `shape`.
  begin(at, shape, cx) {
    const start = this.pointAt(at);
    this.drag = { at, last: at, moved: false, by: "left", kind: "draw", shape, start };
    if (shape !== "ink") return;
    // The ink is there with the press. What was still settling is done.
    this.wet = new Wet(new Stroke(start.x, start.y, Date.now(), 1 / this.shown().scale), () => this.shown());
    if (this.pen) cx?.notify(this.pen);
  }
  // The pointer is at `at` while it draws ink, and only that is drawn again, from the first pixel on. Says whether it was ink.
  inks(at, cx) {
    const { drag, wet } = this;
    if (drag?.shape !== "ink" || !wet) return false;
    const { x, y } = this.pointAt(at);
    wet.stroke.to(x, y, Date.now(), 1 / this.shown().scale);
    drag.last = at;
    drag.moved ||= Math.hypot(at.x - drag.at.x, at.y - drag.at.y) >= DRAGGED;
    if (this.pen) cx.notify(this.pen);
    return true;
  }
  // The area being drawn, moved or resized, as the pointer has it now, or null. It's worked out each time, since the wheel can
  // move the picture under a pointer that holds still.
  drawing() {
    const { drag, size } = this;
    if (!drag?.kind || !drag.moved || !size || drag.shape === "ink") return null;
    const box = this.bounds(),
      inBox = (spot) => ({ x: spot.x - box.x, y: spot.y - box.y }),
      // Worked out from the corner of what it stays in, and given back in the picture's pixels.
      /** @type {(area: import("./pins.js").Area, by: number) => import("./pins.js").Area} */
      moved = ([x1, y1, x2, y2], by) => [x1 + by * box.x, y1 + by * box.y, x2 + by * box.x, y2 + by * box.y],
      to = inBox(this.pointAt(drag.last)),
      start = inBox(drag.start),
      { shape, handle } = drag;
    if (drag.kind === "grab") {
      const was = moved(drag.area, -1);
      if (!handle) return { ...drag, area: moved(areaMoved(was, to.x - start.x, to.y - start.y, box), 1) };
      // From where on the handle it was taken, so it doesn't jump to the pointer.
      const [x1, y1, x2, y2] = was,
        on = handleAt({ x: x1, y: y1, wide: x2 - x1, high: y2 - y1 }, shape, handle);
      return {
        ...drag,
        area: moved(areaSized(was, shape, handle, { x: on.x + to.x - start.x, y: on.y + to.y - start.y }, box), 1),
      };
    }
    // One that only passed beside the picture has none of it.
    const misses = (one, two, most) => Math.max(one, two) <= 0 || Math.min(one, two) >= most;
    return misses(start.x, to.x, box.width) || misses(start.y, to.y, box.height)
      ? null
      : { ...drag, area: moved(areaFrom(start, to, box), 1) };
  }
  // Escape lets go of what's being drawn or moved, and says whether something was. A press that hasn't moved yet puts no pin after it either.
  letGo(cx = null) {
    const had = Boolean((this.drag?.kind || this.drag?.grasped) && this.drag.moved);
    if (this.drag?.kind || this.drag?.grasped) this.drag = null;
    if (this.wet && !this.wet.dries) this.unwet(cx);
    return had;
  }
  unwet(cx) {
    this.wet = null;
    if (this.pen) cx?.notify(this.pen);
  }

  // Where on the picture a point in the pane is, in its own pixels, between them and past its edges too.
  pointAt({ x, y }) {
    const { x: left, y: top, scale } = this.shown();
    return { x: (x - left) / scale, y: (y - top) / scale };
  }
  // Which of its pixels that's in, or the nearest one.
  pixelOf({ x, y }) {
    const box = this.bounds(),
      within = (at, from, most) => from + Math.max(0, Math.min(most - 1, Math.floor(at - from)));
    return { x: within(x, box.x, box.width), y: within(y, box.y, box.height) };
  }

  // The stroke just let go, kept as part of a comment while it settles on screen. One that hardly went anywhere is a pin.
  inked(cx, marks) {
    const { wet, drag, size } = this;
    // The doc was saved without its picture.
    if (!size) {
      this.unwet(cx);
      return;
    }
    const { points, px } = wet.stroke,
      box = this.bounds(),
      along = [0, 1].map((k) => points.map((at) => at[k])),
      [wide, high] = along.map((all) => Math.max(...all) - Math.min(...all)),
      misses = along.some((all, k) => {
        const [from, most] = [
          [box.x, box.width],
          [box.y, box.height],
        ][k];
        return Math.max(...all) <= from || Math.min(...all) >= from + most;
      });
    if (misses || !drag.moved || Math.max(wide, high) < TINY * px) {
      this.unwet(cx);
      if (drag.moved && !misses) marks?.put(this.pixelOf(drag.start), cx);
      else if (misses) marks?.none();
      return;
    }
    const stroke = strokeOf(wet.dries?.to ?? wet.dry(box), px); // Let go a second time, after Herdr stopped the first halfway, it's the same one.
    marks?.ink(stroke, inkArea([stroke], size), px, cx);
    if (isStill() || !this.pen || !marks) {
      this.unwet(cx);
      return;
    }
    wet.kept ??= `${stroke}`; // Until then the comment leaves this one to the pen.
    cx.spawn(async (cx) => {
      while (this.wet === wet && !wet.isDry() && !this.closed) {
        cx.notify(this.pen);
        await cx.sleep(8);
      }
      if (this.wet !== wet) return;
      this.unwet(cx);
      cx.notify();
    });
  }

  // What a drag drew or moved, once it's let go.
  drawn(cx, marks) {
    if (this.drag?.shape === "ink" && this.wet) {
      this.inked(cx, marks);
      return;
    }
    const now = this.drawing(),
      { drag } = this;
    if (!marks) return;
    if (!now) {
      if (this.drag?.moved) marks.none(); // All of it was beside the picture.
      return;
    }
    if (now.kind === "grab") {
      // One that was only moved says how far, so its size stays what it was, however the picture is scaled.
      marks.reshape(now.id, now.area, now.handle ? null : [0, 1].map((k) => now.area[k] - drag.area[k]), now.spot);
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

  // The pointer inside the pane, in the sizes the page is laid out in.
  at(e) {
    const zoom = settings().zoom ?? 1,
      at = e.local_position;
    return at && { x: at.x / zoom, y: at.y / zoom };
  }
}
