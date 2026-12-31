// Finds out where each filled or lined box in the kitchen sink is and how round, by one photo, since Herdr tells a mod no element's place. On
// asking, each is filled with a color of its own, and ../corners.mjs reads the photo. For the kitchen sink's own window only. It goes on
// after ink.js, which takes off what an earlier load put on.

import { div } from "gpui-kit";
import { numberBoxes } from "./box-colors.js";
import { isFloating, scrollsOf, upOf } from "./ink.js";
import { world } from "./sink-world.js";

// `all` is what has been drawn since it was turned on, by number, and `part` whose draw is under way.
export const shapes = (globalThis.sinkShapes ??= { on: false, all: [], part: null });
numberBoxes(Object.getPrototypeOf(div()), shapes, () => ({ part: shapes.part, world: world.now }));

const called = (el) => {
  for (let one = el; one; one = one.within) if (one.said || one.named) return String(one.said ?? one.named);
  return "";
};
// `partOf` names the page a world is of, and `field` is the color of what you type in. `line` is the side of something that a line is on, and `scrolls` each thing it's in that does, from the
// inside out.
const idOf = (el) => {
  for (let one = el; one; one = upOf(one)) if (one.named) return String(one.named);
  return "";
};
export const toldShapes = (partOf, field) =>
  shapes.all.map(({ el, line, part, world }, n) => ({
    n,
    corners: line ? [0, 0, 0, 0] : (el.corners ?? [0, 0, 0, 0]),
    tall: (!line && el.tall) || 0,
    id: idOf(el),
    says: called(el).slice(0, 60),
    part: partOf(world) ?? part,
    line,
    isField: Boolean(el.types) || (!line && el.fill === field),
    stretches: Boolean(el.stretches),
    floats: Boolean(el.raised) || isFloating(upOf(el)), // A fill laid over the whole of what it's in isn't over the page.
    scrolls: scrollsOf(el),
  }));
