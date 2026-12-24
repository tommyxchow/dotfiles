// What resting on "22 shipped today" in HQ's row opens: today as a small town, a building for each hour and a lit floor for each thing
// that shipped in it (town.js), over the newest of them as Home's list has them (shared/shipped.js), and a way on to the rest in
// Activity. The town is a picture drawn ahead of time (town-picture.js), with each floor something to point at and press. With none yet
// the card is the list alone, and longer.

import { div, image, svg } from "gpui-kit";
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
import { BLOCK, SAYS, WIDE, saysOf } from "./town.js";

// Wide enough that a title of about 45 letters takes one line, and most of the rest two.
const WIDTH = 390;
// A morning's worth, in a card short enough to read at a glance. It never leaves out just one, since the line for the rest takes its room.
const MOST = 7;
// Under the town, which has them all, and a slow day's are few enough to say each.
const NEWEST = 3,
  FEW = 5;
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
// The town is one width, so there the title gives way.
export function shippedWidth(rows, hasTown) {
  const usual = usualOf(rows);
  return hasTown
    ? WIDTH
    : WIDTH + Math.max(0, ...shownOf(rows, MOST).map(({ entry }) => placePx(inRepo(entry, true, usual))));
}
const placePx = (place) => (place ? textPx(place, TEXT) + GAP : 0);
const shownOf = (rows, most) => (rows.length > most + 1 ? rows.slice(0, most) : rows);

// The hours' names, right under the town.
const HOURS = 24;
// The count stands in the sky, which the town keeps free and dark enough for it, in both themes.
const COUNT = 34,
  LIGHT = "#ffffff",
  GLOWS = "#fff0c850"; // A floor pointed at is lit up more than the rest.
const rowId = (id) => `shipped-card-${id}`;
// What's new lights up building by building, from the morning on, slow enough to be seen as lamps coming on.
const LIGHTS_UP = { duration: 380, easing: "ease-out" },
  APART = 60,
  ALL_LIT = 700; // The last one starts no later than this.

// The town as the top of the card (hover-card.js, `head`). `scene` is what lies over `picture`, `day` what the words say of it, and
// `isUnlit` says whether what's new is still dark, or null with nothing to light.
export function shippedTown(t, rows, { picture, scene, day, isUnlit }, open) {
  const wide = WIDE * BLOCK,
    high = picture.high * BLOCK,
    curve = lookOf(t).box - 1,
    says = day && saysOf(day),
    of = new Map(rows.map((row) => [row.entry.id, row])),
    usual = usualOf(rows);
  const drawing = (file) => image(`shipped-town/${file}`).w(wide).h(high).rounded_t(curve).flex_none();
  const floor = ({ id, x, y, wide, high }) => {
    const { entry, words } = of.get(id),
      name = `floor-${id}`,
      isPointed = t.motion.has(rowId(id)), // Its line under the town says which floor it is.
      place = inRepo(entry, true, usual) ?? leftOut(projectIn(entry), true, usual);
    return div()
      .id(name)
      .absolute()
      .left(x)
      .top(y)
      .w(wide)
      .h(high)
      .rounded(2)
      .border_1()
      .border_color(isPointed ? LIGHT : "#ffffff00")
      .bg(isPointed ? GLOWS : "#ffffff00")
      .hover((s) => s.border_color(LIGHT).bg(GLOWS))
      .cursor_pointer()
      .on_click((_e, cx) => open(`shipped/${id}`, cx))
      .map(tipOn(t, name, { title: words, under: [clock(entry.at), place].filter(Boolean).join(" · ") }));
  };
  // The town before that, over it, in a strip for each building, so each can go by itself.
  const unlit = () => {
    const isDark = isUnlit();
    if (isDark === null) return [];
    const ends = [...scene.strips.slice(1).map(({ x }) => x), wide],
      later = Math.min(APART, ALL_LIT / Math.max(1, scene.strips.filter(({ isNew }) => isNew).length));
    let nth = -1;
    return scene.strips.map(({ x, isNew }, i) => {
      if (isNew) nth++;
      return div()
        .id(`town-unlit-${i}`)
        .absolute()
        .left(x)
        .top(0)
        .w(ends[i] - x)
        .h(high)
        .overflow_hidden()
        .opacity(isDark ? 1 : 0)
        .transition("opacity", { ...LIGHTS_UP, delay: Math.round(Math.max(0, nth) * later) })
        .child(div().absolute().left(-x).top(0).child(drawing(picture.before)));
    });
  };
  return {
    high: high + HOURS,
    // Only the card that's up asks for it.
    get el() {
      return div()
        .relative()
        .w(wide)
        .h(high + HOURS)
        .flex_none()
        .child(drawing(picture.file))
        .children(unlit())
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
        )
        .children(scene.floors.filter(({ id }) => of.has(id)).map(floor))
        .children(
          scene.hours.map(({ at, wide, words }) =>
            h_flex()
              .absolute()
              .left(at - wide / 2 - 4)
              .top(high + 5)
              .w(wide + 8)
              .justify_center()
              .text_size(TEXT - 1)
              .line_height("16px")
              .text_color(t.dim)
              .child(words),
          ),
        );
    },
  };
}

// `rows` are those of `shippedOn`, and `open` goes to Activity: to all that shipped, or to one entry among those.
export function shippedCard(t, rows, open, hasTown) {
  const shown = shownOf(rows, hasTown ? (rows.length <= FEW ? FEW : NEWEST) : MOST),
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
    .when(!hasTown, (el) =>
      el.child(
        h_flex()
          .gap(6)
          .pb(4)
          .child(div().font_semibold().child("Shipped today"))
          .child(div().text_color(t.dim).child(figures(rows.length, TEXT))),
      ),
    )
    .when(hasTown, (el) => el.mt(-PAD - 3)) // The hours' own room is enough over it.
    .children(
      shown.map(({ entry, words }) => {
        const id = rowId(entry.id),
          at = clock(entry.at),
          place = inRepo(entry, true, usual),
          hidden = leftOut(projectIn(entry), true, usual),
          room = WIDTH - 2 * CARD_SIDE - GAP - timePx - (hasTown ? placePx(place) : 0),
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
