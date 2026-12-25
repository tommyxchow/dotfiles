// A small bar for how much of something is gone, the same wherever a card says it: how full an agent is, and its share of today's use.

import { div } from "gpui-kit";

const METER_PX = 48;
const LEAST = 2; // Some of it is never drawn as none.

export function fullBar(t, { percent, high = false, width = METER_PX }) {
  const px = Math.round((width * Math.min(percent, 100)) / 100);
  return div()
    .w(width)
    .h(4)
    .flex_none()
    .rounded(2)
    .bg(t.input)
    .child(
      div()
        .w(percent > 0 ? Math.max(LEAST, px) : 0)
        .h_full()
        .rounded(2)
        .bg(high ? t.nearly_full : t.muted),
    );
}
