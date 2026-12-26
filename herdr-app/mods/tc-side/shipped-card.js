// What resting on "22 shipped today" in HQ's row opens: the Bay's hills (town-scene.js), the same as at the sidebar's bottom, with an oak for each of
// them and the count in the sky, over the newest of them as Home's list has them (shared/shipped.js), and a way on to the rest in Activity. On a
// day with more than yesterday a rocket goes up from behind the hills and stands in the sky.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { GAP } from "./parts.js";
import { clock } from "./shared/format.js";
import { CARD_SIDE } from "./shared/hover-card.js";
import { textPx, wordLines } from "./shared/lines.js";
import { ICON, TEXT, isDark, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { inRepo, leftOut, projectIn, usualIn } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";
import { ROCKET, drawnRows } from "./town-crew.js";
import { CELL, HIGH, fogOf, layer, scene, skyOver } from "./town-scene.js";
import { saysOf } from "./town.js";

// Wide enough that a title of about 45 letters takes one line, and most of the rest two.
export const SHIPPED_WIDTH = 390;
const WIDTH = SHIPPED_WIDTH;
// Short enough to read at a glance. It never leaves out just one, since the line for the rest takes its room.
const MOST = 5;
// How far a row's highlight reaches past its words, and the room over and under them.
const REACH = 6,
  PAD = 5,
  LINE = 19;

const CARD = {};
const usualOf = (rows) =>
  usualIn(
    CARD,
    "shipped",
    rows.map(({ entry }) => projectIn(entry)),
  );
const placePx = (place) => (place ? textPx(place, TEXT) + GAP : 0);
const shownOf = (rows) => (rows.length > MOST + 1 ? rows.slice(0, MOST) : rows);

// The count stands in the sky, which is dark enough up there at every hour.
const COUNT = 34,
  LIGHT = "#ffffff",
  SAYS = { left: 14, top: 11 };
const rowId = (id) => `shipped-card-${id}`;
/** @type {Transition} */
const GOES_UP = { duration: 1300, easing: "ease-out" },
  FLIES = { right: 144, top: 14 }; // Where it stands in the sky, in px.

// The card's hills, so they're asked for as soon as there's a card to open. While the ones for another light or count are made it has those it had, and
// null before there were any.
/** @type {{ dark: boolean, its: any } | null} */
let had = null;
export const shippedHills = (t, rows, redraw) => {
  const its = scene(
    {
      wide: (WIDTH - 2) / CELL,
      now: Date.now(),
      dark: isDark(t),
      shipped: rows.length,
      round: (lookOf(t).box - 1) / CELL,
    },
    t.motion.cx,
    redraw,
  );
  if (its) had = { dark: isDark(t), its };
  return its ?? (had?.dark === isDark(t) ? had.its : null);
};
// They're the top of the card (hover-card.js, `head`). `day` is what the words say of it (`dayIn` in town.js), `isUp` whether the rocket has
// gone up, and `again(cx)` sends it up once more. `on(its, wide)` is what moves and stands on the hills (`onCardAs` in town-strip.js).
export function shippedTown(/** @type {Drawn} */ t, rows, { day, isUp, again, on }, its) {
  const wide = WIDTH - 2,
    high = HIGH * CELL,
    part = (paths) => (its ? [layer(its, paths(its), wide)] : []),
    says = day && saysOf(day);
  return {
    high,
    // Only the card that's up asks for it.
    get el() {
      return div()
        .relative()
        .w(wide)
        .h(high)
        .flex_none()
        .overflow_hidden()
        .when(!its, (el) => el.rounded_t(lookOf(t).box - 1).bg(skyOver(Date.now())))
        .children(part(({ back }) => back))
        .when(Boolean(its && day?.beats), (el) =>
          el.child(
            div()
              .id("town-rocket")
              .absolute()
              .right(FLIES.right)
              .top(isUp ? FLIES.top : high)
              .transition("top", isUp ? GOES_UP : { duration: 1 }) // Behind the hills again at once, or it would sink there first.
              .child(drawnRows(ROCKET, its.tint)),
          ),
        )
        .children(part(() => fogOf(its, 0)))
        .children(part(({ front }) => front))
        .children(its ? on(its, wide) : [])
        .when(Boolean(day?.beats), (el) =>
          el.child(
            div()
              .id("town-again")
              .absolute()
              .top(0)
              .right(0)
              .w(wide / 2)
              .h(high / 2)
              .cursor_pointer()
              .map(tipOn(t, "town-again", "Launch it again"))
              .on_click((_e, cx) => again(cx)),
          ),
        )
        .child(
          h_flex()
            .absolute()
            .left(SAYS.left)
            .top(SAYS.top)
            .gap(8)
            .items_center()
            .text_color(LIGHT)
            .child(div().text_size(COUNT).line_height(`${COUNT}px`).font_semibold().child(String(rows.length)))
            .child(
              v_flex()
                .line_height("17px")
                .child(div().font_semibold().child("shipped today"))
                .when(Boolean(says), (el) => el.child(div().child(says))),
            ),
        );
    },
  };
}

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
    .children(
      shown.map(({ entry, words }) => {
        const id = rowId(entry.id),
          at = clock(entry.at),
          place = inRepo(entry, true, usual),
          hidden = leftOut(projectIn(entry), true, usual),
          room = WIDTH - 2 * CARD_SIDE - GAP - timePx - placePx(place),
          lines = wordLines(words, TEXT, room, 2),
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
