// The picture a question in the Inbox is about, small under its words. It's the one in its doc (tc-docs, `pictureOf`), and a press
// opens it big beside the sidebar (shared/ask-picture.js).

import { settings } from "herdr";
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { AskCopies } from "./shared/ask-copies.js";
import { lengthOn } from "./shared/clip-mark.js";
import { imageCopier } from "./shared/doc-images.js";
import { bigPicture } from "./shared/ask-picture.js";
import { distance, ICON, inCorner, lookOf, raised } from "./shared/look.js";
import { pictureBlock } from "./shared/page.js";

// How tall it can be, so the choices under it stay in sight: less of a window that's short, as one with a larger interface is.
const MOST = 120,
  LEAST = 64,
  PART = 0.11;

const COPIES = "ask-images",
  copy = imageCopier(COPIES);
export class AskPictures extends AskCopies {
  constructor() {
    super(COPIES, copy, { high: 2 * MOST, wide: 800 });
    this.over = null;
  }

  // In a list, for none while it isn't read or is gone. `room` is how wide it can be, and `of` the question's id.
  draw(t, name, of, { picture }, room, press) {
    const { path, size, gone, clip = null, slow = false } = this.of(picture, t) ?? {};
    if (!size || gone) return [];
    const id = `ask-picture-${name}`,
      up = bigPicture() === of,
      { corner, line, rim } = lookOf(t),
      sign = inCorner(corner),
      tall = (globalThis.window?.viewport_size?.().height ?? 1080) / (settings().zoom ?? 1);
    const scale = Math.min(1, (room - 2) / size.width, Math.max(LEAST, Math.min(MOST, tall * PART)) / size.height),
      wide = Math.round(size.width * scale),
      high = Math.round(size.height * scale);
    // Its room, while its small copy is made, so the choices under it stay where they are.
    if (!path)
      return [
        pictureBlock(t, id, wide + 2, high + 2, slow)
          .mt(distance.ends)
          .mb(distance.next),
      ];
    // No tooltip: over it, it'd cover the question, and under it the first choice.
    return [
      div()
        .id(id)
        .relative()
        .w(wide + 2)
        .h(high + 2)
        .mt(distance.ends)
        .mb(distance.next)
        .flex_none()
        .rounded(corner)
        .border_1()
        .border_color(up ? t.muted : line)
        .overflow_hidden()
        .cursor_pointer()
        .on_hover((on, cx) => {
          if (on) this.over = id;
          else if (this.over === id) this.over = null;
          cx.notify();
        })
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.over = null;
          press(cx);
        }) // Herdr never says the pointer left one the picture came over.
        .child(
          image(path)
            .w(wide)
            .h(high)
            .rounded(corner - 1),
        )
        .children(lengthOn({ clip }, wide, corner))
        .when(this.over === id, (el) =>
          el.child(
            h_flex()
              .absolute()
              .top(sign.gap - 1) // It's placed inside the picture's line.
              .right(sign.gap - 1)
              .size(ICON + 8)
              .items_center()
              .justify_center()
              .rounded(sign.corner)
              .border_1()
              .border_color(rim)
              .bg(t.popover)
              .map(raised.tip)
              .child(
                svg(`mods/tc-docs/${up ? "x" : clip ? "play" : "maximize-2"}.svg`)
                  .size(ICON)
                  .text_color(t.foreground),
              ),
          ),
        ),
    ];
  }
}
