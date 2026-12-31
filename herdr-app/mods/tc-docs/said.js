// A few words beside the pointer that say what a press just did, where nothing on the page would show it,
// like "Copied the path to data.csv". They go by themselves, and take no clicks while they're there.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { TEXT, ROW, ICON, lookOf, raised, WORDS_TALL } from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { textPx } from "./shared/lines.js";
import { NEXT, GONE_MS, pop } from "./shared/motion.js";

const STAYS = 2400; // Long enough to read a long file's name.
const WIDE = 420,
  PAD = 10,
  GAP = 7,
  EDGE = 8,
  OFF = 12, // How far it is from the pointer.
  OVER = 8; // And from what it's over.

export class Said {
  constructor() {
    this.now = null;
  }

  // `at` is where the pointer is in the pane, or null for the middle of it. With only `over`, they're in the middle too, over
  // what stands at the height that gives. `done` puts a check before the words.
  say(words, at, done, cx) {
    const now = (this.now = { words, at, done, up: false });
    const later = (ms, then) =>
      cx.timer.after(ms, (cx) => {
        if (this.now === now) {
          then();
          cx.notify();
        }
      });
    later(NEXT, () => {
      now.up = true;
    });
    later(STAYS, () => {
      now.up = false;
    });
    later(STAYS + GONE_MS, () => {
      this.now = null;
    });
    cx.notify();
  }
  leave() {
    this.now = null;
  }

  // Over the pointer, or under it at the top of the page, and always inside the page.
  draw(t, room) {
    const { words, at, done, up } = this.now,
      { corner, rim } = lookOf(t),
      most = Math.min(WIDE, room.width - 2 * EDGE);
    const wide = Math.min(most, Math.ceil(textPx(words, TEXT) * 1.05) + 2 * PAD + 2 + (done ? ICON + GAP : 0)),
      { x = 0, y } = at && !at.over ? at : { y: at ? at.over() + OFF - OVER : room.height / 2 },
      under = y < ROW + 2 * OFF;
    const place = h_flex().id("said-at").absolute();
    // In the middle it goes by its own width, since `wide` is a guess that's a little over.
    return (
      at && !at.over
        ? place.left(Math.max(EDGE, Math.min(x - OFF, room.width - wide - EDGE)))
        : place.left(0).w(room.width).justify_center()
    )
      .top(y + (under ? OFF + 8 : -ROW - OFF))
      .role("status")
      .accessibility_label(words)
      .child(
        pop(h_flex(), up, { top: under ? -4 : 4 })
          .id("said")
          .min_h(ROW)
          .max_w(most)
          .px(PAD)
          .gap(GAP)
          .items_center()
          .rounded(corner)
          .border_1()
          .border_color(rim)
          .bg(t.popover)
          .map(raised.tip)
          .font_family(uiFont())
          .text_size(TEXT)
          .line_height(WORDS_TALL)
          .text_color(t.foreground)
          .when(done, (e) => e.child(svg("mods/tc-docs/check.svg").size(ICON).flex_none().text_color(t.finished)))
          .child(div().min_w(0).truncate().child(words)),
      );
  }
}
