// The part of the sidebar under its top row, for the page buttons where that row has no room for them: a column with
// the sidebar folded, and a line in a very narrow one beside macOS's own buttons. Elsewhere it's only the space before the next part.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run } from "herdr";
import { PAGES_OPEN, PAGES_TOP as TOP, PEEK_MS, blocksTall } from "./shared/folded.js";
import { EDGE, pageColumn, pageLine, pagesPlace, sidebarWidth } from "./shared/page-buttons.js";
import { sidePanel } from "./shared/frame.js";
import { ROW } from "./shared/look.js";
import { SIDEBAR, expanded, findNode, foldedTall, startOf } from "./shared/sidebar.js";

const ID = "pages",
  UNDER = 6;
// The line is under the top row, and first in the panel, as far from its edge as from its sides.
const lineTop = PAGES_OPEN + EDGE,
  tallAs = {
    top: () => PAGES_OPEN,
    line: () => lineTop + ROW + UNDER,
    column: () => blocksTall(true, foldedTall())[ID],
  };

// The part is as tall as what's in it. Herdr keeps the height, so it's asked for only when it's off.
export function fitPages() {
  const px = tallAs[pagesPlace()](),
    now = findNode(layout(), ID)?.size?.px;
  if (now !== undefined && now !== px) run("layout.resize", { id: ID, px });
}

// A slice of the sidebar's panel, as each of its parts is (frame.js).
export function sidebarPages(t) {
  const width = sidebarWidth();
  if (t.motion) t.motion.tipsAfter = expanded(width) ? undefined : PEEK_MS;
  return sidePanel(t, { y: startOf(findNode(layout(), SIDEBAR.id), ID), width, narrow: !expanded(width) }, pages(t));
}
function pages(t) {
  const place = pagesPlace();
  if (place === "top") return div();
  return (
    place === "column"
      ? v_flex().items_center().children(pageColumn(t))
      : h_flex().items_start().pl(EDGE).child(pageLine(t))
  )
    .size_full()
    .pt(place === "line" ? lineTop : TOP);
}
