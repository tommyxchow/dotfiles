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
