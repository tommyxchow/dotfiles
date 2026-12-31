// The part of the gap beside the sidebar that Herdr doesn't drag from. Its own grip is 3px either side of where the sidebar ends, and with Pane
// gaps that's the gap's far side, so more than half of what looks like the edge did nothing (measured 2026-12-25). The sidebar draws that
// part itself, so this lies over no words and no button. Between two panes the gap is Herdr's, whose grip has all but its outermost px.

import { div } from "gpui-kit";
import { layout, settings } from "herdr";
import { dragCursor } from "./drag-cursor.js";
import { HERDRS_REACH } from "./edges.js";
import { FRAME } from "./folded.js";
import { SIDEBAR, boundedWidth, findNode, resizeSidebar, withinWindow } from "./sidebar.js";

let held = null; // The press, starting width, last applied width and layout bounds.

// `width` is the sidebar's, `top` how far down its part of the panel starts, and `free` whether it has the gap. A drag that makes it a strip,
// which has none, still goes on.
export function sidebarGrip(width, top, free) {
  if (!free && !held) return null;
  return div()
    .id("sidebar-grip")
    .absolute()
    .right(HERDRS_REACH)
    .top(top)
    .bottom(0)
    .w(FRAME - HERDRS_REACH)
    .cursor_col_resize()
    .on_mouse_down("left", (e, cx) => {
      const sidebar = findNode(layout(), SIDEBAR.id);
      const px = boundedWidth(withinWindow(width), sidebar);
      held = { x: e.position.x, px, now: px, sidebar };
      cx.notify();
    })
    .when(Boolean(held), (el) =>
      el
        .on_window_mouse_move((e, cx) => {
          if (!held) return;
          if (e.pressed_button !== "left") return letGo(cx); // It was let go outside the window.
          const zoom = settings().zoom ?? 1;
          const px = Math.round(held.px + (e.position.x - held.x) / zoom);
          held.now = resizeSidebar(withinWindow(px, zoom), held.sidebar, held.now);
        })
        .on_window_mouse_up("left", (_e, cx) => letGo(cx))
        .child(dragCursor("column")),
    );
}
function letGo(cx) {
  held = null;
  cx.notify();
}
