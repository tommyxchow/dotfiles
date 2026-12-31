// The pointer's look while something is dragged. An element's own cursor ends where that element does, and a button inside it has another, so
// what's dragged lays this over the whole window until it's let go: a hand that slides off a line still holds it. It takes the clicks and hovers
// under it meanwhile, so the drag ends on `on_window_mouse_up`, and on a move with the button up, as when it was let go outside the window.
//
// It's drawn by what's dragged, and only while that moves (`.when(dragged, (el) => el.child(dragCursor("grabbing")))`), so it goes with the drag however
// that ends. A new thing to drag has it too, or shared/drag-cursor.test.mjs fails. `over` adds what a drag still hears,
// like the wheel.

import { Popup } from "gpui-base";
import { div } from "gpui-kit";

const LOOKS = {
  grabbing: (el) => el.cursor_grabbing(), // Something you hold: a tab, or a picture or a board you pan.
  sideways: (el) => el.cursor_ew_resize(), // A line that goes left and right over something, like a before and after.
  column: (el) => el.cursor_col_resize(), // The edge between two things side by side.
  row: (el) => el.cursor_row_resize(), // The one between two over each other.
  arrow: (el) => el.cursor_default(), // A scroll bar.
  crosshair: (el) => el.cursor_crosshair(),
  move: (el) => el.cursor_move(),
  falling: (el) => el.cursor_nwse_resize(), // A corner at the top left or the bottom right.
  rising: (el) => el.cursor_nesw_resize(),
};
export const dragCursor = (look, over = (el) => el) => {
  const { width, height } = globalThis.window?.viewport_size?.() ?? { width: 3840, height: 2160 };
  return (
    Popup.new("drag-cursor", div().size_full())
      .absolute()
      .top(0)
      .left(0)
      .w(0)
      .h(0)
      .anchor("top_left")
      // Twice the window, since Herdr moves a popup only as far as the window's corner, and that far it always reaches.
      .content(
        LOOKS[look](
          div()
            .id("drag-cursor-over")
            .w(2 * width)
            .h(2 * height),
        ).map(over),
      )
  );
};
