// The moment an agent finishes, as light on the mark that's already there: its amber ring turns into a bead of hot glass, which
// cools to green and leaves the check. It plays once, as the turn ends in front of you. The check stays until you've opened that agent.
// One that ended while Herdr wasn't in front has nobody to play to, so it has only the check.

import { div, svg } from "gpui-kit";
import { isDark, mix } from "./look.js";
import { NEXT, isStill } from "./motion.js";
import { at, box, down, solid } from "./shapes.js";

// How long the green of something good stays before it goes, in ms: the window's light once nothing needs you, the bead of an agent that
// finished, and the light behind the check of answers that went. Tommy, 12/28: "that green thing should linger longer". Each holds still and
// only then fades, since Herdr lays out the whole panel at each step of a fade. No press waits for one and no row is held by one.
export const LINGERS = { light: 20_000, finished: 2600, sent: 900 };

const BEAD = "mods/tc-side/bead.svg",
  SIZE = 10;
// It cools before it goes, and what goes shows the check that was under it all along.
const COOLS = { duration: 620, delay: 180, easing: "ease-in-out" },
  GOES = { duration: 420, easing: "ease-out" };

// Which agents just finished. The list tells it how each stands on every draw, with its own `cx`, since it's the list that has to
// be drawn again and a row may have no view yet. `at` is "before" on the first draw after one finished in front of you, "after"
// while that cools and stays, "goes" as it fades, and null otherwise. `checks` says whether it still has its check, which outlasts what played.
export class Finishes {
  constructor() {
    this.was = new Map();
    this.now = new Map();
  }
  // Only these are listed. One that's closed is forgotten, and so is one whose machine is away, since it can come back finished long ago.
  keep(ids) {
    for (const map of [this.was, this.now]) for (const id of map.keys()) if (!ids.has(id)) map.delete(id);
  }
  // `missed` when nobody could have seen it: Herdr wasn't in front, or has only just come back.
  see(id, state, cx, missed) {
    const was = this.was.get(id);
    this.was.set(id, state);
    if (state !== "done") {
      this.now.delete(id);
      return;
    }
    if (was !== "working" || !cx) return;
    const one = this.set(id, missed ? "played" : "before");
    if (missed) return;
    cx.timer.after(NEXT, (cx) => {
      if (this.now.get(id) !== one) return;
      this.plays(id, cx);
      cx.notify();
    });
  }
  // One of its own each time, so a timer from the last one never ends the next.
  set(id, phase) {
    const one = { phase };
    this.now.set(id, one);
    return one;
  }
  plays(id, cx) {
    const steps = (phase, ms, then) => {
      const one = this.set(id, phase);
      cx.timer.after(ms, (cx) => {
        if (this.now.get(id) !== one) return;
        then(cx);
        cx.notify();
      });
    };
    steps("after", LINGERS.finished, () => steps("goes", GOES.duration + 100, () => this.set(id, "played")));
  }
  // The list was folded away: one that ends now doesn't play once it's back. Its check stays until `state` says you've opened it.
  folds(states) {
    this.was.clear();
    for (const id of this.now.keys())
      if (states.get(id) === "done") this.set(id, "played");
      else this.now.delete(id);
  }
  at(id) {
    const phase = this.now.get(id)?.phase;
    return !phase || phase === "played" ? null : phase;
  }
  checks(id) {
    return this.now.has(id);
  }
}

const part = (id, on, policy) =>
  div()
    .id(id)
    .absolute()
    .inset_0()
    .opacity(on ? 1 : 0)
    .transition("opacity", policy);
const glow = (color, size, x, y) =>
  svg(BEAD)
    .absolute()
    .left(x - size / 2)
    .top(y - size / 2)
    .size(size)
    .text_color(color);

// The bead over the mark, its middle at `x`, `y` of a box it may shine out of. Herdr plays it from two draws, one with everything
// where it starts and one with where it ends.
export function bead(t, id, phase, x, y) {
  const starts = phase === "before",
    dark = isDark(t),
    hot = mix(t.working, "#ffffff", dark ? 0.45 : 0.12); // Paled as much in light, it's only khaki.
  const ball = (color) => [
    solid(
      box(x - SIZE / 2, y - SIZE / 2, SIZE, SIZE, SIZE / 2),
      down(mix(color, "#ffffff", 0.3), mix(color, "#000000", 0.28)),
    ),
    solid(box(x - 2.5, y - 3.5, 3, 2, 1), at("#ffffff", 0.8)),
  ];
  return div()
    .id(`${id}-bead`)
    .absolute()
    .inset_0()
    .child(
      part(`${id}-all`, phase !== "goes", GOES).children([
        glow(at(t.finished, dark ? 0.5 : 0.34), 36, x, y),
        ...ball(t.finished),
        part(`${id}-hot`, starts, COOLS).children([glow(at(hot, dark ? 0.6 : 0.42), 42, x, y), ...ball(hot)]),
      ]),
    );
}

// The small one of the family, for something of yours that's really done: its check stands as it is, and behind it green light goes,
// from the middle out. `starts()` as it's done, and `draw` wherever its check is, in a box the light may shine out of.
const MIDDLE = { duration: 300, easing: "ease-out" },
  AROUND = { duration: 520, delay: 120, easing: "ease-out" },
  LATEST = 1000, // One nobody drew by then has nobody to play to, and never plays as you come back.
  GONE = AROUND.delay + AROUND.duration + 100;
export function shine(t, id, phase, x, y) {
  const starts = phase === "before",
    dark = isDark(t);
  return [
    part(`${id}-shine`, starts, AROUND).child(glow(at(t.finished, dark ? 0.55 : 0.36), 52, x, y)),
    part(`${id}-shine-middle`, starts, MIDDLE).child(glow(at(t.finished, dark ? 0.45 : 0.3), 28, x, y)),
  ];
}
export class Shine {
  constructor() {
    this.one = null;
  }
  starts(now = Date.now()) {
    this.one = isStill() ? null : { phase: "before", at: now, runs: false };
  }
  at(now = Date.now()) {
    if (this.one && now - this.one.at > (this.one.runs ? LATEST + LINGERS.sent + GONE : LATEST)) this.one = null;
    return this.one?.phase ?? null;
  }
  // `cx` is the view's that draws it. Nothing is drawn again at its end, since by then there's nothing to see.
  draw(t, id, x, y, cx, now = Date.now()) {
    if (!this.at(now)) return [];
    const { one } = this;
    if (one.phase === "before" && cx && !one.runs) {
      one.runs = true;
      cx.timer.after(LINGERS.sent, (cx) => {
        one.phase = "after";
        cx.notify();
      });
    }
    return shine(t, id, one.phase, x, y);
  }
}
