// The shapes a real-feel piece is made of: a box with round corners, whole or as an edge with its middle left out, and a
// light on one that falls off to both sides of where it stands. Sizes are px, since a corner in percent stretches.

import { Background, PathBuilder, div } from "gpui-kit";

// How far a curve's handle is from its corner for a quarter of a circle.
const ROUND = 0.5523;
const made = new Map();
const kept = (key, make) => {
  let it = made.get(key);
  if (!it) {
    if (made.size > 400) made.clear();
    made.set(key, (it = make()));
  }
  return it;
};

// One box as part of a path, from `x0` to `x1` of it. A side that was cut is straight.
function boxed(path, { x, y, w, h, r }, x0 = x, x1 = x + w) {
  const left = x0 <= x ? r : 0,
    right = x1 >= x + w ? r : 0,
    k = 1 - ROUND,
    b = y + h;
  path.move_to(x0 + left, y).line_to(x1 - right, y);
  if (right) path.cubic_bezier_to(x1, y + r, x1 - r * k, y, x1, y + r * k);
  path.line_to(x1, b - right);
  if (right) path.cubic_bezier_to(x1 - r, b, x1, b - r * k, x1 - r * k, b);
  path.line_to(x0 + left, b);
  if (left) path.cubic_bezier_to(x0, b - r, x0 + r * k, b, x0, b - r * k);
  path.line_to(x0, y + left);
  if (left) path.cubic_bezier_to(x0 + r, y, x0, y + r * k, x0 + r * k, y);
  return path.close();
}
const inner = ({ x, y, w, h, r }, by) => ({
  x: x + by,
  y: y + by,
  w: w - 2 * by,
  h: h - 2 * by,
  r: Math.max(0, r - by),
});
export const paint = (path, fill) => globalThis.window.paint_path(path, fill).absolute().inset_0().size_full();

export const box = (x, y, w, h, r) => ({ x, y, w, h, r: Math.min(r, w / 2, h / 2) });
// From one color at the top to another at the bottom, or from left to right.
export const down = (from, to, start = 0, end = 1) =>
  Background.linear_gradient(180, Background.stop(from, start), Background.stop(to, end));
export const across = (from, to, start = 0, end = 1) =>
  Background.linear_gradient(90, Background.stop(from, start), Background.stop(to, end));
// A color at `part` of its strength.
/** @returns {Color} */
export const at = (color, part) =>
  `#${color.slice(1, 7)}${Math.round(Math.max(0, Math.min(1, part)) * 255)
    .toString(16)
    .padStart(2, "0")}`;

// `edge` leaves only that much of it, all the way around.
export const solid = (it, fill, edge = 0) =>
  paint(
    kept(JSON.stringify([it, edge]), () => {
      const path = boxed(PathBuilder.fill(), it);
      return (edge ? boxed(path, inner(it, edge)) : path).build();
    }),
    fill,
  );

// What the two round corners at one end of a box leave of it, over a square one, `past` px outside of what it's drawn in.
const tips = (end, r, fill, past) =>
  ["left", "right"].map((side) => {
    const at = (x) => (side === "left" ? x : r - x),
      down = (y) => (end === "top" ? y : r - y),
      k = r * (1 - ROUND);
    const shape = kept(`tip ${end} ${r} ${side}`, () =>
      PathBuilder.fill()
        .move_to(at(0), down(0))
        .line_to(at(r), down(0))
        .cubic_bezier_to(at(0), down(r), at(k), down(0), at(0), down(k))
        .close()
        .build(),
    );
    return div().absolute()[end](-past)[side](-past).size(r).child(paint(shape, fill));
  });
export const topTips = (r, fill, past = 0) => tips("top", r, fill, past);
export const footTips = (r, fill, past = 0) => tips("bottom", r, fill, past);

// A box as wide as what it's in and `tall`, for one whose width only Herdr knows. A place in a path is px or a share, never both, so its
// right end is a piece of its own, a px over the rest, where two of one color leave no seam. So only for a color that isn't see-through.
export function stretched(tall, round, fill) {
  const r = Math.min(round, tall / 2),
    k = r * (1 - ROUND),
    b = tall;
  const rest = kept(`rest ${tall} ${r}`, () =>
    PathBuilder.fill()
      .move_to("100%", 0)
      .line_to("100%", b)
      .line_to(r, b)
      .cubic_bezier_to(0, b - r, k, b, 0, b - k)
      .line_to(0, r)
      .cubic_bezier_to(r, 0, 0, k, k, 0)
      .close()
      .build(),
  );
  if (!r) return [globalThis.window.paint_path(rest, fill).absolute().inset_0()];
  const end = kept(`end ${tall} ${r}`, () =>
    PathBuilder.fill()
      .move_to(0, 0)
      .line_to(1, 0)
      .cubic_bezier_to(r + 1, r, r + 1 - k, 0, r + 1, k)
      .line_to(r + 1, b - r)
      .cubic_bezier_to(1, b, r + 1, b - k, r + 1 - k, b)
      .line_to(0, b)
      .close()
      .build(),
  );
  return [
    globalThis.window.paint_path(rest, fill).absolute().top(0).left(0).right(r).h(tall),
    globalThis.window
      .paint_path(end, fill)
      .absolute()
      .top(0)
      .right(0)
      .w(r + 1)
      .h(tall),
  ];
}

// Light that stands at `x` on the box and is gone `reach` px to each side, as two halves, since a gradient has two colors.
export function lit(it, x, reach, color, peak, edge = 0) {
  const c = Math.max(it.x + it.r + 1, Math.min(it.x + it.w - it.r - 1, x)),
    end = it.x + it.w;
  const half = (from, to, fill) =>
    paint(
      kept(JSON.stringify([it, edge, Math.round(from * 2), Math.round(to * 2)]), () => {
        const path = boxed(PathBuilder.fill(), it, from, to),
          hole = inner(it, edge);
        return (edge ? boxed(path, hole, Math.max(from, hole.x), Math.min(to, hole.x + hole.w)) : path).build();
      }),
      fill,
    );
  // What's left of it at the box's own end, where that comes first.
  const left = (far) => Math.max(0, 1 - far / reach) * peak,
    share = (far) => Math.min(1, reach / far);
  return [
    half(it.x, c, across(at(color, left(c - it.x)), at(color, peak), 1 - share(c - it.x), 1)),
    half(c, end, across(at(color, peak), at(color, left(end - c)), 0, share(end - c))),
  ];
}

// Many boxes as one drawing, for a chart with a hundred bars: an element each is most of what its draw takes. Each is { x, y, w, h, r }.
// `pathOf` is the part of it to keep, where they're the same in many draws. `edge` leaves only that much of each, all the way around.
export const pathOf = (all, edge = 0) => {
  const path = PathBuilder.fill();
  for (const { x, y, w, h, r = 0 } of all) {
    const it = box(x, y, w, h, r);
    boxed(path, it);
    if (edge) boxed(path, inner(it, edge));
  }
  return path.build();
};
export const boxes = (all, fill) => paint(pathOf(all), fill);
