// The menu a right click opens on something in the page, where the pointer is. The page draws it over itself with
// `place`, and it gives the keyboard back as it closes (`back`), unless something else has it by then.

import { div } from "gpui-kit";
import { FLOAT_PAD, ROW, dress, lookOf } from "./shared/look.js";
import { Menu } from "./shared/menu.js";

const WIDE = 150, INSET = 8; // How wide it is, and how near the page's side it comes.

export class RightMenu extends Menu {
  constructor(id, cx, back) { super(id, cx); this.back = back; this.rows = []; this.spot = null; }
  setOpen(open, cx) { const held = this.handle.is_focused(); super.setOpen(open, cx); if (open) this.handle.focus(); else if (held) this.back(); }

  ask(rows, e, cx) { this.rows = rows; this.spot = e.position; this.setOpen(true, cx); }
  // `pane` is where the page is in the window, and `room` its size. Near the page's right or bottom edge it opens the other way.
  place(theme, pane, room, zoom) {
    const t = dress(theme), x = (this.spot.x - pane.x) / zoom, y = (this.spot.y - pane.y) / zoom, tall = this.rows.length * ROW + 2 * FLOAT_PAD + 2 + lookOf(t).drop;
    return div().absolute().left(Math.max(INSET, x + WIDE > room.width - INSET ? x - WIDE : x)).top(Math.max(0, y + tall > room.height - INSET ? y - tall : y)).child(this.list(t, this.rows, WIDE));
  }
}
