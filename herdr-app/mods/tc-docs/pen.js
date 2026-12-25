// The marker's ink as it's drawn on screen (ink.js has the line itself): red, with a thin light edge under it, so it shows on a dark
// picture and on a red one.
//
// While the hand moves only `Pen` draws, a view of its own that holds nothing but the ink, so what a move costs is a few milliseconds and not
// all of Docs. Of a long line it draws only the last piece anew: the ones before it are kept as they were built.

import { PathBuilder, View, div } from "gpui-kit";
import { checking } from "herdr";
import { WET, calmed, curveOf, fewOf, inside, outlineOf, pointsOf } from "./ink.js";

export const RED = "#f0262e",
  LIGHT = "#ffffff";
const EDGE = 1.5, // In px on screen, and the least a line is wide on each side of its middle, for a picture shown small, and for the one in the page.
  LEAST = 1.5,
  SMALL = { edge: 1, least: 0.9 },
  OFF = 0.1, // How far, in px, what's drawn may be from the curve itself.
  PIECE = 16; // Points in one kept piece.
const DRIES = 170; // In ms: how long the ink takes to settle once it's let go.

const built = ({ sides, width }, more) =>
  sides.reduce((path, side) => path.add_polygon(side, false), PathBuilder.stroke(width + 2 * more)).build();
// What draws `points`, [x, y, r] in the picture's pixels, `scale` times as big. `edge` is how wide the light line around it is.
function lineOf(points, scale, { edge = EDGE, least = LEAST, fuller = 1, from = undefined, to = undefined } = {}) {
  const on = points.map(([x, y, r]) => [x * scale, y * scale, Math.max(least, r * scale * fuller)]);
  const line = outlineOf(curveOf(on, OFF, from, to)),
    one = !line.sides.length;
  return { edge, dots: line.dots, under: one ? null : built(line, edge), over: one ? null : built(line, 0) };
}
const painted = (path, color) => globalThis.window.paint_path(path, color).absolute().inset_0().size_full(),
  dot = ([x, y, r], more, color) =>
    div()
      .absolute()
      .left(x - r - more)
      .top(y - r - more)
      .size(2 * (r + more))
      .rounded(r + more)
      .bg(color);
// All of the light edge goes under all of the ink, so where lines cross there's no edge across them.
const edges = (lines) =>
  lines.flatMap(({ under, dots, edge }) => [
    ...(under ? [painted(under, LIGHT)] : []),
    ...dots.map((at) => dot(at, edge, LIGHT)),
  ]);
const reds = (lines) =>
  lines.flatMap(({ over, dots }) => [...(over ? [painted(over, RED)] : []), ...dots.map((at) => dot(at, 0, RED))]);

// Ink that's done, by its own numbers and how big it's shown, so a draw that changes neither builds nothing.
const KEPT = 60,
  kept = new Map();
function lineFor(stroke, scale, thin) {
  const key = `${scale}|${thin}|${stroke}`;
  const line = kept.get(key) ?? lineOf(pointsOf(stroke), scale, thin ? SMALL : {});
  kept.delete(key); // Back in as the last one used.
  kept.set(key, line);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  return line;
}
// The ink of every mark on a picture whose corner is at x and y, as { edge, red }: what's wet goes between the two, so it runs into the rest
// while it's drawn. `marks` are { ink, scale }, and `thin` is for the small picture in the page.
export function marksOf(id, marks, { x, y }, thin = false) {
  const lines = checking() ? [] : marks.flatMap(({ ink, scale }) => ink.map((stroke) => lineFor(stroke, scale, thin))),
    layer = (name, children) => div().id(`${id}-${name}`).absolute().left(x).top(y).children(children);
  return { edge: layer("edge", edges(lines)), red: layer("red", reds(lines)) };
}

// ---- while it's wet

// What a stroke is drawn with from the press until it has settled. `at()` is where the picture sits now.
export class Wet {
  constructor(stroke, at) {
    this.stroke = stroke;
    this.at = at;
    this.done = [];
    this.scale = 0;
    this.dries = null;
    this.kept = undefined; // The stroke as its comment has it, from when that's kept.
  }
  // From here on it settles: its shake goes, it's as thin as it will stay, and it's all on the picture, whose size is `size`.
  // Gives the points it ends with, and only those move on the way, so a long scribble settles as smoothly as a short line.
  dry(size, now = Date.now()) {
    const all = this.stroke.now(),
      ends = inside(calmed(all, this.stroke.px), size),
      few = fewOf(ends, this.stroke.px),
      pick = (points) => few.map((i) => points[i]);
    this.dries = { from: pick(all), to: pick(ends), at: now };
    return this.dries.to;
  }
  isDry(now = Date.now()) {
    return Boolean(this.dries) && now - this.dries.at >= DRIES;
  }
  lines(scale) {
    if (this.dries) {
      const part = Math.min(1, (Date.now() - this.dries.at) / DRIES),
        by = 1 - (1 - part) ** 3,
        { from, to } = this.dries;
      const points = from.map((at, i) => at.map((n, k) => n + (to[i][k] - n) * by));
      return [lineOf(points, scale, { fuller: WET + (1 - WET) * by })];
    }
    if (scale !== this.scale) Object.assign(this, { scale, done: [] }); // The wheel zoomed halfway.
    const points = this.stroke.now(),
      piece = (from, to) => {
        const start = Math.max(0, from - 1);
        return lineOf(points.slice(start, to + 2), scale, { fuller: WET, from: from - start, to: to - start });
      };
    // One is kept once the points its end leans on are there for good.
    while ((this.done.length + 1) * PIECE + 3 < points.length)
      this.done.push(piece(this.done.length * PIECE, (this.done.length + 1) * PIECE));
    return [...this.done, piece(this.done.length * PIECE, points.length - 1)];
  }
}

// `of()` gives what's wet now, or null.
export class Pen extends View {
  init({ of }) {
    this.of = of;
  }
  render() {
    const wet = checking() ? null : this.of();
    if (!wet) return div();
    const { x, y, scale } = wet.at();
    const lines = wet.lines(scale);
    return div()
      .absolute()
      .left(x)
      .top(y)
      .children([...edges(lines), ...reds(lines)]);
  }
}
