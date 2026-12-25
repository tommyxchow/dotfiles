// The menu a right click opens on something in the page, where the pointer is. The page draws it over itself with
// `place`, and it gives the keyboard back as it closes (`back`), unless something else has it by then.

import { div } from "gpui-kit";
import { textPx } from "./shared/lines.js";
import { FLOAT_PAD, ROW, TEXT, dress, lookOf } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { EDGE, placed } from "./shared/place.js";

const WIDE = 150, // How wide it is, or as its words need.
  AROUND = 40;

export class RightMenu extends Menu {
  constructor(id, cx, back) {
    super(id, cx);
    this.back = back;
    this.rows = [];
    this.spot = null;
  }
  setOpen(open, cx) {
    const held = this.handle.is_focused();
    super.setOpen(open, cx);
    if (open) this.handle.focus();
    else if (held) this.back();
  }

  ask(rows, e, cx) {
    this.rows = rows;
    this.spot = e.position;
    this.setOpen(true, cx);
  }
  // `pane` is where the page is in the window, and `room` its size. It opens as every menu does (place.js), inside the page.
  place(theme, pane, room, zoom) {
    const t = dress(theme),
      x = (this.spot.x - pane.x) / zoom,
      y = (this.spot.y - pane.y) / zoom,
      tall = this.rows.length * ROW + 2 * FLOAT_PAD + 2 + lookOf(t).drop;
    const wide = Math.max(WIDE, ...this.rows.map(({ label }) => textPx(String(label ?? ""), TEXT) + AROUND));
    const { side, end } = placed({ x, y, width: 0, height: 0 }, { width: wide, height: tall }, "below", {
      room: { left: EDGE, top: 0, right: room.width - EDGE, bottom: room.height - EDGE },
    });
    return div()
      .absolute()
      .left(Math.max(EDGE, end ? x - wide : x))
      .top(Math.max(0, side === "above" ? y - tall : y))
      .child(this.list(t, this.rows, wide, { side, sure: true }));
  }
}
