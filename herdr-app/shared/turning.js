// A small window onto a wheel that turns behind it, which is how something in the hills or on Home goes on by itself and costs next to nothing
// (guide/motion.md, "What goes on by itself"): Herdr turns the wheel, a one-colored svg as large as `size`, and only what's under the window shows. Herdr paints it over
// everything else in the view it's in, which has to be a panel's own.
//
// The window is `far` px from the wheel's middle, `turned` of the way around it, or with `off` the wheel's middle is that far from the window's. `ms` is one turn.

import { div, svg } from "gpui-kit";

export function turning({ file, size, far = 0, wide, tall, color, ms, turned = 0, off = null, turns = true }) {
  const around = turned * 2 * Math.PI,
    [x, y] = off ? [off.x, off.up] : [-far * Math.sin(around), far * Math.cos(around)];
  return div()
    .w(wide)
    .h(tall)
    .overflow_hidden()
    .child(
      svg(`mods/tc-side/${file}`)
        .absolute()
        .left((wide - size) / 2 + x)
        .top((tall - size) / 2 + y)
        .size(size)
        .text_color(color)
        .when(turns, (el) => el.spin(ms)),
    );
}

// Hundreds of them at once, as fireworks are, where each call at each draw counts: `gathered` works out all it can once, for whoever keeps that, and `allTurning`
// draws them, with each color said once, by the box around those that have it, so
// where two colors overlap, either can be on top. Each is as above, with its own `left`, and its `top` or `bottom`.
// With `inOrder` only neighbors of one color share a box, so what comes later still lies on top.
export function gathered(all, { inOrder = false } = {}) {
  const colors = [];
  for (const { file, size, far = 0, wide, tall, color, ms, turned = 0, off = null, left, top, bottom } of all) {
    const around = turned * 2 * Math.PI,
      [by, up] = off ? [off.x, off.up] : [-far * Math.sin(around), far * Math.cos(around)],
      x = (wide - size) / 2 + by,
      y = (tall - size) / 2 + up;
    let own = inOrder ? colors.at(-1) : colors.find(([its]) => its === color);
    if (own?.[0] !== color) colors.push((own = [color, []]));
    own[1].push({ path: `mods/tc-side/${file}`, size, wide, tall, ms, left, top, bottom, x, y });
  }
  return colors;
}
export const allTurning = (colors) =>
  colors.map(([color, its]) => {
    const box = div().absolute().inset_0().text_color(color);
    for (const { path, size, wide, tall, ms, left, top, bottom, x, y } of its) {
      const at = div().absolute().left(left);
      box.child(
        (top === undefined ? at.bottom(bottom) : at.top(top))
          .w(wide)
          .h(tall)
          .overflow_hidden()
          .child(svg(path).absolute().left(x).top(y).size(size).spin(ms)),
      );
    }
    return box;
  });
