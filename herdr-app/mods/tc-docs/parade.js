// A surprise on a big day: once more has shipped than on any day of the last week, by a good way, every session that shipped
// something today walks across the top of Home in single file, two of them with a sign over their heads that says so, and one late and running to catch up. It
// comes once a day, the first time the top of Home is looked at from then on, and never while an agent's work has gone wrong. With less motion
// asked for they stand there with their sign for the rest of the day instead.
//
// To change it: LEAST and BEATS say what a big day is, STANDS has them stand there on every computer, and MOST is how many walk.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { drawAnimal } from "./shared/animals.js";
import { CHARACTERS, drawing } from "./shared/figure.js";
import { SMALL } from "./home-style.js";
import { dayOf } from "./shared/activity.js";
import { openActivity } from "./shared/open-page.js";
import { textPx } from "./shared/lines.js";
import { lookOf, shortCorner, textStyle } from "./shared/look.js";
import { HELD, isStill } from "./shared/motion.js";
import { programMark } from "./shared/program-mark.js";
import { showOnly } from "./shared/projects.js";
import { keptForDay, shippedIn } from "./shared/shipped.js";
import { withPastAnimal } from "./shared/who.js";
import { toldKept } from "./shared/tell.js";
import { MARKS } from "./shared/work-states.js";
import { HQ_ANIMAL } from "./shared/agent-animals.js";

const LEAST = 20,
  BEATS = 1.5,
  STANDS = false,
  MOST = 12;
const KEY = "parade";
const SIZE = 36,
  PITCH = 44,
  PX_A_SECOND = 170,
  LATE = 150,
  SIGN_PAD = 10;
// They wait out of sight this long, since they're drawn in a view of their own, which takes a moment to be there (row-views.js).
const READY = 250;
// How tall it all is: the sign, and those under it who hold it up.
export const HIGH = 48,
  SIGN = 21;

// { n, crew } on a day that's big by now, or null: how many shipped, and each session once, the first to ship first. `entries` are the
// log's, newest first, for the days it has. With no day before today there's nothing to beat.
export const bigDay = keptForDay((entries, day) => {
  const days = Map.groupBy(
      entries.filter(({ kind }) => kind === "shipped"),
      ({ at }) => dayOf(at),
    ),
    today = days.get(day) ?? [];
  days.delete(day);
  const before = Math.max(0, ...[...days.values()].map((some) => shippedIn(some).length)),
    n = shippedIn(today).length;
  if (!before || n < LEAST || n < before * BEATS) return null;
  return {
    n,
    crew: [
      ...new Set(
        today
          .map(({ by }) => by)
          .filter(Boolean)
          .reverse(),
      ),
    ],
  };
});

export class Parade {
  constructor() {
    this.on = null;
    this.waits = false;
  }

  // Called as Home draws. `seen` is whether someone's looking at the top of it, and until they are it `waits`. It's what to draw, or null.
  look(log, cx, seen, now = Date.now()) {
    this.waits = false;
    if (isStill()) this.on = null; // The system says so only after the first draw.
    if (this.on) return this.on;
    if (
      !log.ready ||
      (localStorage.getItem(KEY) === dayOf(now) && !STANDS && !isStill()) ||
      Object.values(toldKept(MARKS) ?? {}).includes("wrong")
    )
      return null;
    const big = bigDay(log.entries, now);
    if (!big) return null;
    const crew = big.crew
        .slice(0, MOST)
        .map((name) => withPastAnimal(log.apps.names.get(name.toLowerCase()), name) ?? null),
      says = `${big.n} shipped, the most in a week`;
    if (STANDS || isStill()) return { says, crew, stands: true };
    if (!seen) {
      this.waits = true;
      return null;
    }
    localStorage.setItem(KEY, dayOf(now)); // Asked for every time above, since another Home may be open.
    this.on = { says, crew, walks: false };
    cx.timer.after(READY, (cx) => {
      if (this.on) {
        this.on = { ...this.on, walks: true };
        cx.notify();
      }
    });
    return this.on;
  }
  // Takes them away once they're across a page `width` wide, or their legs would go on out of sight.
  across(shown, width, cx) {
    if (!shown?.walks || this.ends) return;
    this.ends = true;
    cx.timer.after(takesOf(shown, width) + READY, (cx) => {
      this.on = null;
      this.ends = false;
      cx.notify();
    });
  }
}

// One of them. Its legs take turns and the whole of it bobs with each step. One with no character (shared/figure.js) has no legs and only bobs.
function walker(t, app, i, walks, holds = false) {
  const who = CHARACTERS[app?.icon ?? "icons/claude.svg"],
    step = (name, up) =>
      drawing(t, who, name, SIZE)
        .absolute()
        .left(0)
        .id(`parade-${name}-${i}`)
        .when(walks, (e) => e.loop("top", { from: up ? -3 : 0, to: up ? 0 : -3, period: 320 }));
  const box = (el) =>
    div()
      .id(`parade-bob-${i}`)
      .absolute()
      .left(0)
      .top(0)
      .size(SIZE)
      .when(walks, (e) => e.loop("top", { from: i % 2 ? 0 : -2, to: i % 2 ? -2 : 0, period: 320 }))
      .children(el);
  // HQ flies along.
  if (app?.animal === HQ_ANIMAL)
    return div()
      .relative()
      .size(SIZE)
      .flex_none()
      .child(box([drawAnimal(HQ_ANIMAL, "right", SIZE)]));
  if (who)
    return div()
      .relative()
      .size(SIZE)
      .flex_none()
      .children([
        step("legs-1", false),
        step("legs-2", true),
        box([drawing(t, who, holds ? "carries" : "body", SIZE)]), // Nobody has the day's hat on.
      ]);
  return div()
    .relative()
    .size(SIZE)
    .flex_none()
    .child(box([programMark(app, 22, t.foreground).mt(8).ml(7)]));
}

const signOf = (says) => Math.ceil(textPx(says, SMALL)) + 2 * SIGN_PAD + 2,
  longOf = ({ says, crew }) => signOf(says) + PITCH * crew.length + LATE;
const takesOf = (shown, width) => Math.round(((width + longOf(shown)) / PX_A_SECOND) * 1000);
// Across a page `width` wide, with those that stand starting at `left`.
export function parade(t, shown, { width, left }) {
  const { says, crew, stands = false, walks = false } = shown,
    sign = signOf(says),
    { card, line } = lookOf(t),
    takes = takesOf(shown, width);
  // One in front, two under the sign, and the rest behind it, the first to ship first. With only one or two they hold the sign.
  const front = crew.length > 2 ? crew.slice(0, 1) : [],
    holders = crew.slice(front.length, front.length + 2),
    behind = crew.slice(front.length + holders.length),
    at = holders.length > 1 ? [0.76, 0.24] : [0.5];
  const one = (app, i) =>
    div()
      .w(PITCH)
      .flex_none()
      .child(walker(t, app, i, walks));
  const held = div()
    .relative()
    .w(sign)
    .h(HIGH)
    .flex_none()
    .children(
      holders.map((app, i) =>
        div()
          .absolute()
          .bottom(0)
          .left(Math.round(sign * at[i] - SIZE / 2))
          .child(walker(t, app, `holds-${i}`, walks, true)),
      ),
    )
    .child(
      h_flex()
        .id("parade-sign")
        .cursor_pointer()
        .on_click(() => {
          showOnly(null); // The day is every project's.
          openActivity("shipped");
        })
        .absolute()
        .top(0)
        .left(0)
        .w(sign)
        .h(SIGN)
        .items_center()
        .justify_center()
        .whitespace_nowrap()
        .rounded(shortCorner(t, SIGN))
        .border_1()
        .border_color(line)
        .bg(card)
        .text_size(SMALL)
        .map(textStyle.label)
        .text_color(t.foreground)
        .child(says),
    );
  const file = h_flex()
    .id("parade-file")
    .absolute()
    .top(0)
    .items_end()
    .children([
      ...behind
        .map((app, i) => {
          if (i < behind.length - 1 || i < 2) return one(app, i);
          // The last has further to come, so it goes faster, and is with the rest by the time they're nearly across.
          return div()
            .id("parade-late")
            .relative()
            .left(walks || stands ? 0 : -LATE)
            .transition("left", walks ? { duration: takes * 0.8, delay: takes * 0.1, easing: "ease-in-out" } : HELD)
            .child(one(app, i));
        })
        .reverse(),
      held,
      ...front.map((app) => one(app, "front")),
    ]);
  return stands
    ? file.left(left)
    : file
        .left(walks ? width : -longOf(shown))
        .transition("left", walks ? { duration: takes, easing: "linear" } : HELD);
}
