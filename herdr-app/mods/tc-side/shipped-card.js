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
import { turning } from "./town-wheels.js";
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
// How long that takes for a building in each of `strips`, until about half of the last one is lit.
export const litMs = (strips) => {
  const news = strips.filter(({ isNew }) => isNew).length;
  return Math.round(Math.max(0, news - 1) * apartOf(news)) + LIGHTS_UP.duration / 2;
};
const apartOf = (news) => Math.min(APART, ALL_LIT / Math.max(1, news));
// Then the rocket goes up, and at the top gives way to the one in the picture. The smoke on the ground is there as it leaves.
const GOES_UP = { duration: 1300, easing: "ease-in-out" },
  SMOKES = { duration: 450, easing: "ease-out" },
  IS_UP = { duration: 180, easing: "ease-out" },
  SOFT = 4,
  SOFT_PX = 7;
// One that flies stands there for a moment and leaves out of the top, as its smoke goes. How long each takes, for who counts it (town-picture.js).
const LEAVES = { duration: 950, easing: "ease-in" },
  GOES = { duration: 600, easing: "ease-out" };
export const LAUNCH = { up: GOES_UP.duration, stands: 650, leaves: LEAVES.duration };
// What moves comes in as softly once the lights are on, and what flies a while after the one that left, so it reads as that one coming by.
const COMES = { duration: 700, easing: "ease-out" },
  COMES_BY = { duration: 900, easing: "ease-out", delay: 900 };

// The town as the top of the card (hover-card.js, `head`). `scene` is what lies over `picture`, `day` what the words say of it, and
// `unlit` says how what's new lights up, or null with nothing to light (`TownPicture.unlit`),
// `alive` what moves (`TownPicture.alive`), and `again(cx)` plays the launch once more.
export function shippedTown(t, rows, { picture, scene, day, unlit, alive, again }, open) {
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
  const unlitTown = (night) => {
    if (!night) return [];
    const { isDark, launch, isAgain, leaves } = night,
      ends = [...scene.strips.slice(1).map(({ x }) => x), wide],
      later = apartOf(scene.strips.filter(({ isNew }) => isNew).length);
    if (leaves) return leaving(leaves === "goes", launch);
    let nth = -1;
    const strips = (isAgain ? [] : scene.strips).map(({ x, isNew }, i) => {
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
    return launch ? launched(launch, isDark, litMs(isAgain ? [] : scene.strips), strips) : strips;
  };
  // Over the town without it: the picture it stood in goes, and the rocket by itself goes up out of the top.
  const leaving = (isGone, { to }) => [
    div()
      .id("town-stood")
      .absolute()
      .top(0)
      .left(0)
      .opacity(isGone ? 0 : 1)
      .transition("opacity", GOES)
      .child(drawing(picture.file)),
    div()
      .id("town-leaves")
      .absolute()
      .left(0)
      .top(isGone ? -to - SOFT_PX : 0)
      .transition("top", LEAVES)
      .child(drawing(picture.rocket)),
  ];
  // The town with its lights on and nothing on the pad lies between the picture and the dark one. All of it goes as the rocket leaves, but
  // for the sky the rocket has yet to go through, which ends where its flame is. The long line of light has no rocket, and is its own.
  const launched = ({ x, wide: across, from, to, ground }, isWaiting, delay, strips) => {
    const goes = { ...GOES_UP, delay },
      done = { ...IS_UP, delay: delay + GOES_UP.duration };
    // A piece of `file`, that's gone once it's over.
    const piece = (id, file, { left = 0, wide: its = wide, high: tall = high, solid = 1 }, fades = done) =>
      div()
        .id(id)
        .absolute()
        .left(left)
        .top(0)
        .w(its)
        .h(tall)
        .overflow_hidden()
        .opacity(isWaiting ? solid : 0)
        .transition("opacity", fades)
        .child(file);
    const ready = (left = 0) => div().absolute().left(-left).top(0).child(drawing(picture.ready));
    // The picture has the light of the flame around it, so the sky without it ends softly, in pieces inside each other.
    const sky = Array.from({ length: SOFT }, (_, i) => {
      const out = (SOFT - 1 - i) * SOFT_PX,
        left = Math.max(0, x - out);
      return piece(`town-sky-${i}`, ready(left), {
        left,
        wide: Math.min(wide, x + across + out) - left,
        high: Math.max(0, (isWaiting ? from : to) + out - (SOFT_PX * (SOFT - 1)) / 2),
        solid: 1 / (SOFT - i),
      }).transition("height", goes);
    });
    const rocket = () =>
      div()
        .id("town-rocket-up")
        .absolute()
        .left(0)
        .top(isWaiting ? from - to : 0)
        .transition("top", goes)
        .child(drawing(picture.rocket));
    return [
      piece("town-ready", ready(), {}, { ...SMOKES, delay }),
      ...sky,
      ...strips,
      ...(picture.rocket ? [piece("town-rocket", rocket(), { high: ground })] : []),
    ];
  };
  return {
    high: high + HOURS,
    // Only the card that's up asks for it.
    get el() {
      const night = unlit(),
        { flies, isIn, isGoing, behind, before, over, falls } = alive(),
        isStanding = Boolean(night?.launch) && !night.leaves,
        every = (id) => div().id(id).absolute().top(0).left(0).w(wide).h(high),
        turn = (one) => turning(one, { left: 0, bottom: 0, px: BLOCK });
      return div()
        .relative()
        .w(wide)
        .h(high + HOURS)
        .flex_none()
        .child(drawing(flies && !isStanding ? picture.ready : picture.file))
        .children(unlitTown(night))
        .child(
          every("town-flies")
            .child(
              every("town-comes-by")
                .opacity(isIn && !isGoing ? 1 : 0)
                .transition("opacity", COMES_BY)
                .children(behind.map(turn)),
            )
            // What stands before the sky once more, so what flies goes behind it. It doesn't fade in with that, or it would be seen through it.
            .children(behind.length ? [div().absolute().top(0).left(0).child(drawing(picture.front))] : [])
            .child(
              every("town-comes-over")
                .opacity(isIn && !isGoing ? 1 : 0)
                .transition("opacity", COMES_BY)
                .children(before.map(turn)),
            ),
        )
        .child(
          every("town-lives")
            .opacity(isIn ? 1 : 0)
            .transition("opacity", COMES)
            .children(over.map(turn)),
        )
        .child(every("town-falls").children(falls.map(turn)))
        .when(flies && isIn && !isGoing, (el) =>
          el.child(
            div()
              .id("town-again")
              .absolute()
              .top(0)
              .left(SAYS.left + SAYS.wide)
              .right(0)
              .h(high)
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
