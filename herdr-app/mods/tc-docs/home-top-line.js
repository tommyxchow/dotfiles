// The headline of Home in one slim line at the top, once you've scrolled past it: "7 things need you  3 are stuck until you answer". With nothing that
// needs you there's none. It lies over the page, so nothing moves for it, and one press goes back up.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { LEAD_TALL, textStyle } from "./shared/look.js";
import { textPx } from "./shared/lines.js";
import { leaveFor, leaveWords } from "./shared/leave.js";
import { HEAD, MELTS } from "./shared/page-edge.js";
import { at as part, box, down, solid } from "./shared/shapes.js";
import { headlineOf } from "./home-needs.js";
import { LEAD } from "./home-style.js";

const GAP = 12;

// What it says in `room`, as { says, stuck }, or null. The same words and number as the headline and the line beside it, for as far as they fit.
export function topWords(needs, room) {
  const { lead, says, needs: isNeeded } = headlineOf(needs);
  if (!isNeeded) return null;
  const words = [lead, says].filter(Boolean).join(" "),
    leave = leaveFor({}), // The headline itself is who keeps what was said.
    left = room - textPx(words, LEAD) - GAP,
    who = leave && "names" in leave && !leave.go ? leaveWords(leave, left, LEAD) : null,
    stuck = who?.why ? who.rest.replace(/\.$/, "") : "";
  return { says: words, stuck: stuck && textPx(stuck, LEAD) <= left ? stuck : "" };
}

// `up` goes back to the top.
export const topLine = (t, { says, stuck }, { left, width, up }) =>
  div()
    .relative()
    .w(width)
    .h(HEAD + MELTS)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // Or what it lies over is pressed too.
    .child(
      h_flex()
        .id("home-top-line")
        .w(width)
        .h(HEAD)
        .pl(left)
        .gap(GAP)
        .items_center()
        .bg(t.background)
        .cursor_pointer()
        .line_height(LEAD_TALL)
        .text_size(LEAD)
        .text_color(t.dim)
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => up(cx))
        .child(div().flex_none().map(textStyle.emphasis).text_color(t.foreground).child(says))
        .children(stuck ? [div().flex_none().child(stuck)] : []),
    )
    .child(
      div()
        .absolute()
        .top(HEAD)
        .left(0)
        .w(width)
        .h(MELTS)
        .child(solid(box(0, 0, width, MELTS, 0), down(t.background, part(t.background, 0)))),
    );
