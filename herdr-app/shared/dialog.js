// The box in the middle of the window that asks something before anything happens, over the rest of the window, which
// Herdr dims. `openDialog` opens it, tc-ask says what's in it, and `dialog` draws it: a title, whatever is asked, and
// its buttons at the right. One at a time, whichever mod asked: a key pressed again puts a new one in its place.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, openOverlay, props } from "herdr";
import { LINE_TALL, TEXT, lookOf, typeSize, textStyle } from "./look.js";
import { panelKeys, pop } from "./motion.js";
import { pastes } from "./paste.js";
import { SHADE, shaded } from "./open-menu.js";
import { windowRoom } from "./place.js";
import { tipRoom } from "./tip.js";
import { pretty } from "./pretty.js";

// How wide it is, and the room inside its edge. Its words are about 55 letters a line.
const WIDE = 400,
  PAD = 18;
export const INSIDE = WIDE - 2 * (PAD + 1);

// The room round it for its shadow, as much over it as under it, so it's still in the window's middle. Less in a small window, where Herdr starts
// a box that doesn't fit at the top: `TALLEST` is one with a full list in it.
const TALLEST = 320;
const around = () => {
  const { left, top, right, bottom } = windowRoom(),
    half = (room, size, most) => Math.max(0, Math.min(most, Math.floor((room - size) / 2))),
    side = half(right - left, WIDE, SHADE.left),
    end = half(bottom - top, TALLEST, SHADE.bottom);
  return { left: side, right: side, top: end, bottom: end };
};

const last = (globalThis[Symbol.for("tc.dialog")] ??= { id: null });
export function openDialog(given) {
  if (last.id) closeOverlay(last.id);
  // With no height it's as tall as what it says, also when that changes.
  const { left, right } = around();
  last.id = openOverlay({ mod: "tc-ask", kind: "dialog", frame: "none", width: left + WIDE + right, props: given });
}
export const shut = () => closeOverlay(props().overlay);

// What the keyboard is on has a ring around it, whatever opened the box, since that's what Enter presses.
const GAP = 2,
  RING = 2;
export const ringed = (t, on, el, corner = lookOf(t).corner) =>
  div()
    .relative()
    .flex_none()
    .when(on, (e) =>
      e.child(
        div()
          .absolute()
          .top(-GAP - RING)
          .bottom(-GAP - RING)
          .left(-GAP - RING)
          .right(-GAP - RING)
          .rounded(corner + GAP + RING)
          .border(RING)
          .border_color(t.focus),
      ),
    )
    .child(el);

// Where Tab goes from `on`, or back with Shift, around the end.
export const nextStop = (stops, on, step) => stops[(stops.indexOf(on) + step + stops.length) % stops.length];

// `shown` is false for its first draw, so it can fade in. `keys` is told of each key, and answers whether it was for it. A press on
// the box itself takes the keyboard, and `pressed` can put it back where it was.
export function dialog(t, { title, shown, handle, keys, pressed = null, body = [], buttons }) {
  const { box, rim } = lookOf(t);
  return pop(div(), shown)
    .id("dialog")
    .w_full()
    .child(
      shaded(
        v_flex()
          .id("dialog-box")
          .map(tipRoom(t, "dialog-box", PAD))
          .role("dialog")
          .accessibility_label(title)
          .track_focus(handle)
          .w_full()
          .p(PAD)
          .rounded(box)
          .border_1()
          .border_color(rim)
          .bg(t.popover)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .text_color(t.foreground)
          .when(Boolean(pressed), (el) =>
            el.on_mouse_up("left", (_e, cx) => pressed(cx)).on_mouse_up("right", (_e, cx) => pressed(cx)),
          )
          .map(
            panelKeys(t, (e, cx) => {
              // A dictation is for the chat, and answers nothing here. In a box to type in, that one takes it first.
              if (pastes(e, cx)) return shut();
              if (e.key === "escape") shut();
              else if (!keys(e, cx)) return;
              cx.stop_propagation();
              cx.notify();
            }),
          )
          .child(div().text_size(typeSize.summary).line_height("21px").map(textStyle.title).child(pretty(title)))
          .children(body)
          .child(h_flex().mt(PAD).gap(12).justify_end().children(buttons)),
        shut,
        null,
        around(),
      ),
    );
}
