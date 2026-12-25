// The box you type in, the same on every screen: sunk below the page, with a search icon, and a blue ring
// while it has the keyboard.

import { div, svg } from "gpui-kit";
import { h_flex, Input } from "gpui-base";
import { TEXT, ROW, ICON, WORDS_TALL, lookOf, nested } from "./look.js";
import { figures } from "./figures.js";
import { lit } from "./motion.js";
import { tipOn } from "./tip.js";

// How far the ring reaches past the box, so whatever holds one leaves that much around it.
const RING = 3;

// Its shape: the icon starts 8px in with the box's line, and what ends it stops 8px in, which is where a row's do.
const box = (t, id) =>
  h_flex()
    .id(id)
    .h(ROW)
    .pl(7)
    .pr(7)
    .gap(7)
    .items_center()
    .line_height(WORDS_TALL)
    .rounded(lookOf(t).corner)
    .border_1()
    .bg(lookOf(t).field);
const glass = (color) => svg("mods/tc-docs/search.svg").size(ICON).flex_none().text_color(color);

// `input` is its InputState and `focused` whether it has the keyboard. `note` is a word on what was found,
// drawn at the end, and `clear`, given once there's something to clear, empties the box and leaves the keyboard in it.
// `search` off leaves out the icon, for a box that takes a name. `folds` is for one that's gone once it's cleared (fold-field.js).
export function field(
  /** @type {Theme} */ t,
  id,
  input,
  focused,
  { note = "", clear = null, search = true, folds = false } = {},
) {
  const { corner, fieldOver, fieldLine, fieldLineOver, faint } = lookOf(t);
  return (
    div()
      .relative()
      .flex_none()
      // Its own layer behind the box, since a box takes only the shadows the kit names.
      .when(focused, (e) =>
        e.child(
          div()
            .absolute()
            .top(-RING)
            .bottom(-RING)
            .left(-RING)
            .right(-RING)
            .rounded(corner + RING)
            .border(RING)
            .border_color(`${t.focus}38`),
        ),
      )
      .child(
        box(t, id)
          .when(Boolean(clear), (e) => e.pr(3))
          .when(!search, (e) => e.pl(9))
          .border_color(focused ? t.focus : fieldLine)
          .cursor_text()
          .when(!focused, (e) => e.hover((s) => s.border_color(fieldLineOver).bg(fieldOver)))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .when(search, (e) => e.child(glass(focused ? t.foreground : faint)))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .h_full()
              .child(Input.new(input).h_full().w_full().text_size(TEXT).text_color(t.foreground)),
          )
          .when(Boolean(note), (e) =>
            e.child(div().id(`${id}-note`).flex_none().text_size(TEXT).text_color(faint).child(figures(note, TEXT))),
          )
          .when(Boolean(clear), (e) =>
            e.child(
              lit(t, `${id}-clear`, div(), { radius: nested(corner, 4) })
                .size(20)
                .flex_none()
                .flex()
                .items_center()
                .justify_center()
                .cursor_pointer()
                .text_color(faint)
                .hover((s) => s.text_color(t.foreground))
                .map(tipOn(t, `${id}-clear`, "Clear"))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  clear(cx);
                  if (!folds) input.focus();
                  cx.notify();
                })
                .child(svg("mods/tc-docs/x.svg").size(12)),
            ),
          ),
      )
  );
}
