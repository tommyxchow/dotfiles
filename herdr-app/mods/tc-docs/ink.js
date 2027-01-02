// The marker's ink: how a hand's moves become a line, smooth, thicker where it's slow and thinner where it's fast, with round ends.
// Only numbers here, so the page draws from it (pen.js), and the crop a session gets too (close-up.mjs).
//
// A stroke is [x, y, r, x, y, r, …]: the points its line goes through, each with half its width there, in the picture's own pixels.
// So it zooms with the picture, and a few dozen numbers hold it.
//
// How a stroke is thinned by its speed, evened out as it's drawn and led to the pointer's own place at its end is after perfect-freehand,
// which Excalidraw draws with (https://github.com/steveruizok/perfect-freehand, MIT, Copyright (c) 2021 Stephen Ruiz Ltd). None of its code is here:
// it draws a filled outline, which Herdr fills with holes where a line crosses itself.

const WIDE = 10; // How wide a slow line is on screen.
const THIN = 0.6, // A fast one's share of that. Under 0.58, a line can't be drawn as `outlineOf` does.
  FAST = 2.6, // In px a millisecond: a loop around a button is drawn at about 1, and a long underline at 3.
  EVEN = 5, // How far, in px, the line takes to follow a turn, which is what takes the shake out of it.
  WEIGHS = 26, // And its width to follow a change of speed.
  NEXT = 2.5; // The least from one point to the next.
export const WET = 1.1; // How much fuller it is until the hand lets go.

const widthAt = (speed) => {
  const part = Math.min(1, speed / FAST);
  return (WIDE / 2) * (1 - (1 - THIN) * Math.sin((part * Math.PI) / 2));
};

// A turn of the line as sharp as an arrow's head, which stays one as the rest is evened out.
function isCorner(before, at, after) {
  const [inX, inY, outX, outY] = [at[0] - before[0], at[1] - before[1], after[0] - at[0], after[1] - at[1]];
  return inX * outX + inY * outY <= 0.5 * Math.hypot(inX, inY) * Math.hypot(outX, outY);
}
const halfway = (before, at, after) => at.map((n, i) => (before[i] + 2 * n + after[i]) / 4);
// A point halfway to where the two beside it have it, or as it is with only one beside it.
function evened(before, at, after) {
  if (!before || !after) return at;
  const [x, y, r] = halfway(before, at, after);
  return isCorner(before, at, after) ? [at[0], at[1], r] : [x, y, r];
}

// One being drawn. `px` is how big a pixel of the screen is on the picture, which the wheel can change halfway.
export class Stroke {
  constructor(x, y, at, px) {
    this.px = px;
    this.points = [[x, y, widthAt(0.6) * px]];
    this.tip = [x, y];
    this.speed = 0.6; // A hand is on its way already when it's first heard, so a line doesn't start as a blot.
    this.heard = { x, y, at };
  }
  to(x, y, at, px) {
    this.px = px;
    const { heard, points } = this,
      went = Math.hypot(x - heard.x, y - heard.y) / px;
    this.tip = [x, y];
    if (went < NEXT) return;
    // Several moves can come with one time on them.
    const speed = went / Math.max(1, at - heard.at),
      [lastX, lastY, lastR] = points.at(-1),
      far = Math.hypot(x - lastX, y - lastY) / px,
      follows = 1 - Math.exp(-far / EVEN);
    this.speed += (speed - this.speed) * (1 - Math.exp(-went / WEIGHS));
    this.heard = { x, y, at };
    points.push([
      lastX + (x - lastX) * follows,
      lastY + (y - lastY) * follows,
      lastR + (widthAt(this.speed) * px - lastR) * (1 - Math.exp(-went / WEIGHS)),
    ]);
    // Two back from the pointer, where a hand no longer sees it move.
    const back = points.length - 3;
    if (back > 0) points[back] = evened(points[back - 1], points[back], points[back + 1]);
  }
  // The picture under it got another size, where a point is `at` it and everything is `by` times as big.
  carried(at, by) {
    const to = (from) => {
      const { x, y } = at({ x: from[0], y: from[1] });
      return [x, y];
    };
    this.points = this.points.map((point) => [...to(point), point[2] * by]);
    this.tip = to(this.tip);
    this.heard = { ...this.heard, ...at(this.heard) };
    this.px *= by;
  }
  // As it is now, up to right under the pointer.
  now() {
    const { points, tip } = this,
      [x, y, r] = points.at(-1);
    return Math.hypot(tip[0] - x, tip[1] - y) > r / 20 ? [...points, [...tip, r]] : points;
  }
}

// ---- let go

// Its points evened out some more, the two ends held, so what a hand does between two points is gone, and so are the flats a mouse makes by
// saying only whole pixels. The closer they are, the more times over, for about the same stretch of line each time: `CALM`, in px on screen.
// That alone draws every bend in, and a ring around an icon would shrink onto it. So what it took is evened out as often and put back: that's
// the shape, and what's left out is the shake.
const CALM = 12;
export function calmed(points, px) {
  let now = points,
    long = 0;
  for (let i = 1; i < points.length; i++)
    long += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const apart = long / Math.max(1, points.length - 1) / px,
    times = Math.max(2, Math.min(8, Math.round(2 * (CALM / apart) ** 2)));
  for (let i = 0; i < times; i++) now = now.map((at, k) => evened(now[k - 1], at, now[k + 1]));
  const held = now.map((at, k) => !k || k === now.length - 1 || isCorner(now[k - 1], at, now[k + 1]));
  let took = points.map(([x, y], k) => [x - now[k][0], y - now[k][1]]);
  for (let i = 0; i < times; i++) took = took.map((at, k) => (held[k] ? at : halfway(took[k - 1], at, took[k + 1])));
  return now.map(([x, y, r], k) => [x + took[k][0], y + took[k][1], r]);
}
// The same with all of its ink on a picture of that size, since what's marked is on it: a loop around something at its edge runs along that.
export const inside = (points, { x: left = 0, y: top = 0, width, height }) =>
  points.map(([x, y, r]) => {
    const within = (at, from, most) =>
      from + Math.max(Math.min(r, most / 2), Math.min(Math.max(most - r, most / 2), at - from));
    return [within(x, left, width), within(y, top, height), r];
  });
// Which few of them make the same line, by their place: one for each turn of about ten degrees, or each stretch.
// A long scribble has fewer, since every panel holds a copy of all comments, but never so few that its loops lose their shape.
const TURN = 0.14,
  STRETCH = 40,
  POINTS = 110,
  COARSEST = 4;
export function fewOf(points, px, fine = 1) {
  const kept = [0];
  let turned = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]],
      way = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]),
      last = points[kept.at(-1)];
    turned += Math.atan2(Math.sin(way), Math.cos(way)); // With its side, so what shake is left cancels out.
    if (Math.abs(turned) < TURN * fine && Math.hypot(b[0] - last[0], b[1] - last[1]) < STRETCH * fine * px) continue;
    kept.push(i);
    turned = 0;
  }
  if (points.length > 1) kept.push(points.length - 1);
  return kept.length > POINTS && fine < COARSEST ? fewOf(points, px, Math.min(COARSEST, fine * 1.4)) : kept;
}
// Points as one list of numbers.
export function strokeOf(points, px) {
  const parts = 10 ** Math.max(0, Math.ceil(Math.log10(4 / px))), // A quarter of a pixel on screen.
    round = (n) => Math.round(n * parts) / parts;
  return points.flatMap(([x, y, r]) => [round(x), round(y), Math.max(1, Math.round(r * parts * 4)) / (parts * 4)]);
}
export const pointsOf = (stroke) =>
  Array.from({ length: Math.floor(stroke.length / 3) }, (_, i) => stroke.slice(3 * i, 3 * i + 3));

// ---- the line through its points

// Points close enough together to draw as straight pieces, on a curve through all of `points` (centripetal Catmull-Rom, which makes no loop
// of its own where they're unevenly far apart). No straight piece is further than `off` from the curve, so a bend gets many and a straight
// stretch one, and what draws them has little to do. `from` and `to` are which stretch of it.
const TURNS = 0.3; // The most two pieces turn from each other, well under a corner (`outlineOf`).
export function curveOf(points, off, from = 0, to = points.length - 1) {
  if (points.length < 2) return points;
  const out = [points[from]];
  for (let i = from; i < to; i++) {
    const [b, c] = [points[i], points[i + 1]],
      a = points[i - 1] ?? b,
      d = points[i + 2] ?? c,
      apart = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (!apart) continue;
    const root = (p, q) => Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])),
      [t1, t2, t3] = [root(a, b), root(b, c), root(c, d)];
    const ways = [0, 1].map((k) => [
      t1 ? c[k] - b[k] + t2 * ((b[k] - a[k]) / t1 - (c[k] - a[k]) / (t1 + t2)) : c[k] - b[k],
      t3 ? c[k] - b[k] + t2 * ((d[k] - c[k]) / t3 - (d[k] - b[k]) / (t2 + t3)) : c[k] - b[k],
    ]);
    // How far the curve bends away from the straight line to the next point, at both ends of it.
    const bends = [0, 1].reduce((sum, k) => {
      const [x, y] = [ways[0][k], ways[1][k]],
        [dx, dy] = [c[0] - b[0], c[1] - b[1]];
      return sum + Math.abs(Math.atan2(dx * y - dy * x, dx * x + dy * y));
    }, 0);
    const many = Math.max(1, Math.min(24, Math.ceil(Math.max(Math.sqrt((apart * bends) / (8 * off)), bends / TURNS))));
    for (let n = 1; n <= many; n++) {
      const s = n / many,
        [s2, s3] = [s * s, s * s * s];
      const at = (k) =>
        (2 * s3 - 3 * s2 + 1) * b[k] +
        (s3 - 2 * s2 + s) * ways[k][0] +
        (3 * s2 - 2 * s3) * c[k] +
        (s3 - s2) * ways[k][1];
      out.push([at(0), at(1), b[2] + (c[2] - b[2]) * s]);
    }
  }
  return out;
}

// What to draw so that Herdr fills a line of changing width: `sides`, open lines to stroke `width` wide with flat ends, and `dots`, [x, y, r],
// that round its ends and its corners. Each side runs as far inside the ink's own edge as half of `width`, so it reaches the edge on one side and
// past the middle on the other. A stroke, unlike a fill, has no holes where it lies over itself. It takes no half width under 0.58 of the largest.
// Stroked 2px wider, with dots 1px bigger, it's the same ink with an edge of 1px around it.
const CORNER = 0.6;
export function outlineOf(curve) {
  const width = 1.15 * curve.reduce((most, [, , r]) => Math.max(most, r), 0),
    last = curve.length - 1,
    dots = [curve[0]],
    sides = [];
  let one = [],
    other = [];
  const turnOf = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)),
    ways = [];
  for (let i = 0; i < last; i++) ways.push(Math.atan2(curve[i + 1][1] - curve[i][1], curve[i + 1][0] - curve[i][0]));
  const at = ([x, y, r], way) => {
    const d = r - width / 2,
      [across, down] = [Math.sin(way) * d, -Math.cos(way) * d];
    one.push([x + across, y + down]);
    other.push([x - across, y - down]);
  };
  for (let i = 0; i <= last && last; i++) {
    const before = ways[i - 1] ?? ways[i],
      after = ways[i] ?? before,
      by = turnOf(before, after);
    if (Math.abs(by) < CORNER) {
      at(curve[i], before + by / 2);
      continue;
    }
    at(curve[i], before);
    sides.push(one, other);
    [one, other] = [[], []];
    dots.push(curve[i]);
    at(curve[i], after);
  }
  if (last) {
    sides.push(one, other);
    dots.push(curve[last]);
  }
  return { sides, dots, width };
}

// ---- where it is

// The whole pixels of the picture that strokes take in, their width too, as an area is kept: [x1, y1, x2, y2].
export function inkArea(ink, { width, height }) {
  const all = [Infinity, Infinity, -Infinity, -Infinity];
  for (const stroke of ink)
    for (const [x, y, r] of curveOf(pointsOf(stroke), 0.5)) {
      all[0] = Math.min(all[0], x - r);
      all[1] = Math.min(all[1], y - r);
      all[2] = Math.max(all[2], x + r);
      all[3] = Math.max(all[3], y + r);
    }
  const within = (at, most) => Math.max(0, Math.min(most, at)),
    [x1, y1] = [within(Math.floor(all[0]), width - 1), within(Math.floor(all[1]), height - 1)];
  return [
    x1,
    y1,
    Math.max(x1 + 1, within(Math.ceil(all[2]), width)),
    Math.max(y1 + 1, within(Math.ceil(all[3]), height)),
  ];
}
// Where its pin stands, { x, y, left }: on the first stroke, so it stays put as more are added. On a loop that's the point furthest up and to
// the right, since a pin and its box go that way. On a line that ends somewhere else, like an arrow, it's where the hand started, and with
// `left` they go to the left of it: what an arrow points at is at its other end, and a pin there would cover it.
export function inkPin(ink) {
  const first = pointsOf(ink[0]),
    [from, to] = [first[0], first.at(-1)],
    [x1, x2, y1, y2] = [0, 1].flatMap((k) => [
      Math.min(...first.map((at) => at[k])),
      Math.max(...first.map((at) => at[k])),
    ]);
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) > Math.hypot(x2 - x1, y2 - y1) / 2) {
    const left = from[0] <= to[0];
    return { x: from[0] + (left ? -from[2] : from[2]), y: from[1] - from[2], left };
  }
  let best = null;
  for (const at of first) if (!best || at[0] - at[1] > best[0] - best[1]) best = at;
  return { x: best[0], y: best[1], left: false };
}
// Ink taken from one area to another, moved and as much bigger.
export const inkMoved = (ink, from, to) => {
  const by = (to[2] - to[0]) / (from[2] - from[0]),
    round = (n) => Math.round(n * 1000) / 1000;
  return ink.map((stroke) =>
    pointsOf(stroke).flatMap(([x, y, r]) => [
      round(to[0] + (x - from[0]) * by),
      round(to[1] + (y - from[1]) * by),
      round(r * by),
    ]),
  );
};
// Whether a new stroke is on or right beside what's drawn already. `px` is how big a pixel of the screen is on the picture.
const BESIDE = 24;
export const isBeside = ([x1, y1, x2, y2], [a1, b1, a2, b2], px) =>
  a1 < x2 + BESIDE * px && a2 > x1 - BESIDE * px && b1 < y2 + BESIDE * px && b2 > y1 - BESIDE * px;
