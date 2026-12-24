// What resting on "22 shipped today" in HQ's row opens: each thing that shipped today, as Home's list has it
// (shared/shipped.js), and a way on to the rest of it in Activity.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { GAP } from "./parts.js";
import { figures } from "./shared/figures.js";
import { clock } from "./shared/format.js";
import { CARD_SIDE } from "./shared/hover-card.js";
import { noLoneWord, textPx, wordLines } from "./shared/lines.js";
import { ICON, TEXT, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { inRepo, leftOut, projectIn, usualIn } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";

// Wide enough that a title of about 45 letters takes one line, and most of the rest two.
const WIDTH = 390;
// A morning's worth, in a card short enough to read at a glance. It never leaves out just one, since the line for the rest takes its room.
const MOST = 7;
// How far a row's highlight reaches past its words, and the room over and under them.
const REACH = 6,
  PAD = 5,
  LINE = 19;

// With several projects on the go a row names its own before the time, as Home's do, and the card is that much wider, so
// a title keeps its room.
const CARD = {};
const usualOf = (rows) =>
  usualIn(
    CARD,
    "shipped",
    rows.map(({ entry }) => projectIn(entry)),
  );
export function shippedWidth(rows) {
  const usual = usualOf(rows);
  return WIDTH + Math.max(0, ...shownOf(rows).map(({ entry }) => placePx(inRepo(entry, true, usual))));
}
const placePx = (place) => (place ? textPx(place, TEXT) + GAP : 0);
const shownOf = (rows) => (rows.length > MOST + 1 ? rows.slice(0, MOST) : rows);

// `rows` are those of `shippedOn`, and `open` goes to Activity: to all that shipped, or to one entry among those.
export function shippedCard(t, rows, open) {
  const shown = shownOf(rows),
    usual = usualOf(rows),
    more = rows.length - shown.length,
    { corner } = lookOf(t),
    // Every time gets the widest one's room, so the names before them line up.
    timePx = Math.max(...shown.map(({ entry }) => textPx(clock(entry.at), TEXT)));
  const pressed = (id, what) =>
    h_flex()
      .id(id)
      .mx(-REACH)
      .px(REACH)
      .py(PAD)
      .gap(GAP)
      .rounded(corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => open(what, cx));
  return v_flex()
    .mb(-PAD) // The last row's own room is enough under it.
    .child(
      h_flex()
        .gap(6)
        .pb(4)
        .child(div().font_semibold().child("Shipped today"))
        .child(div().text_color(t.dim).child(figures(rows.length, TEXT))),
    )
    .children(
      shown.map(({ entry, words }) => {
        const id = `shipped-card-${entry.id}`,
          at = clock(entry.at),
          place = inRepo(entry, true, usual),
          hidden = leftOut(projectIn(entry), true, usual),
          room = WIDTH - 2 * CARD_SIDE - GAP - timePx,
          lines = noLoneWord(wordLines(words, TEXT, room, 2), TEXT, room),
          isCut = lines.at(-1).endsWith("…") && !words.endsWith("…");
        return pressed(id, `shipped/${entry.id}`)
          .items_start()
          .map(tipOn(t, id, isCut && hidden ? { title: words, under: hidden } : isCut ? words : hidden))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .children(lines.map((words) => div().h(LINE).line_height(`${LINE}px`).truncate().child(words))),
          )
          .children(
            [place, at]
              .filter(Boolean)
              .map((said) =>
                (said === at ? h_flex().w(timePx).justify_end() : div())
                  .flex_none()
                  .line_height(`${LINE}px`)
                  .text_color(t.dim)
                  .child(said),
              ),
          );
      }),
    )
    .when(more > 0, (el) =>
      el.child(
        pressed("shipped-card-more", "shipped")
          .items_center()
          .text_color(t.muted)
          .hover((s) => s.text_color(t.foreground))
          .child(div().line_height(`${LINE}px`).child(`${more} more in Activity`))
          .child(
            svg("mods/tc-docs/arrow-right.svg")
              .size(ICON - 2)
              .flex_none(),
          ),
      ),
    );
}
