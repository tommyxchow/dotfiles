// The part of the sidebar under its top row, for the page buttons where that row has no room for them: a column with
// the sidebar folded, and a line in a very narrow one beside macOS's own buttons. Elsewhere it's only the space before the next part.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run } from "herdr";
import { PAGES_OPEN, PAGES_TOP as TOP, blocksTall } from "./shared/folded.js";
import { EDGE, TALL as BUTTON, pageColumn, pageLine, pagesPlace } from "./shared/page-buttons.js";
import { findNode, foldedTall } from "./shared/sidebar.js";

const ID = "pages",
  UNDER = 6;
const TALL = { top: PAGES_OPEN, line: TOP + BUTTON + UNDER };

// The part is as tall as what's in it. Herdr keeps the height, so it's asked for only when it's off.
export function fitPages() {
  const px = TALL[pagesPlace()] ?? blocksTall(true, foldedTall())[ID],
    now = findNode(layout(), ID)?.size?.px;
  if (now !== undefined && now !== px) run("layout.resize", { id: ID, px });
}

export function pagesRow(t) {
  const place = pagesPlace();
  if (place === "top") return div();
  return (
    place === "column"
      ? v_flex().items_center().children(pageColumn(t))
      : h_flex()
          .items_start()
          .pl(EDGE + 1)
          .child(pageLine(t))
  )
    .size_full()
    .pt(TOP);
}
