// The moment an agent finishes, as light on the mark that's already there: its amber ring turns into a bead of hot glass, which
// cools to green and leaves the check. It plays once, as the turn ends in front of you. The check stays until you've opened that agent.
//
// One that ended while Herdr wasn't in front has nobody to play to. It leaves a small light behind its check instead, which stays
// as it is until you've looked at that agent, so what finished without you is told from what you watched finish.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { isDark, mix } from "./look.js";
import { NEXT } from "./motion.js";
import { at, box, down, solid } from "./shapes.js";

const BEAD = "mods/tc-side/bead.svg",
  PLAYS = 1500,
  SIZE = 10;
// It cools before it goes, and what goes shows the check that was under it all along.
const COOLS = { duration: 620, delay: 180, easing: "ease-in-out" },
  GOES = { duration: 420, delay: 1040, easing: "ease-out" };
// Looked at, a light left on goes out.
const OUT = { duration: 400, easing: "ease-out" };

// Which agents just finished, and which did so without you. The list tells it how each stands on every draw, with its own `cx`,
// since it's the list that has to be drawn again and a row may have no view yet. `at` is "before" on the first draw after one
// finished, "after" while that plays, "left" while its light waits for you, "seen" while that goes out, and null otherwise.
// `checks` says whether it still has its check, which outlasts what played.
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
      const phase = this.at(id);
      if (state !== "idle") this.now.delete(id); // It went on to something newer, which its mark says.
      else if (phase === "left" && cx) this.goes(id, "seen", OUT.duration, cx);
      else if (phase !== "seen") this.now.delete(id);
      return;
    }
    if (was !== "working" || !cx) return;
    const one = this.set(id, missed ? "left" : "before");
    if (!missed)
      cx.timer.after(NEXT, (cx) => {
        if (this.now.get(id) === one) {
          this.goes(id, "after", PLAYS, cx);
          cx.notify();
        }
      });
  }
  // One of its own each time, so a timer from the last one never ends the next.
  set(id, phase) {
    const one = { phase };
    this.now.set(id, one);
    return one;
  }
  goes(id, phase, ms, cx) {
    const one = this.set(id, phase);
    cx.timer.after(ms + 100, (cx) => {
      if (this.now.get(id) !== one) return;
      if (phase === "after") this.set(id, "played");
      else this.now.delete(id);
      cx.notify();
    });
  }
  // The list was folded away: one that ends now has no light once it's back. What was left on stays until `state` says you've opened it.
  folds(states) {
    this.was.clear();
    for (const [id, { phase }] of this.now)
      if (phase === "seen" || states.get(id) !== "done") this.now.delete(id);
      else if (phase !== "left") this.set(id, "played");
  }
  at(id) {
    const phase = this.now.get(id)?.phase;
    return !phase || phase === "played" ? null : phase;
  }
  checks(id) {
    return this.now.has(id) && this.at(id) !== "seen";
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
      part(`${id}-all`, starts, GOES).children([
        glow(at(t.finished, dark ? 0.5 : 0.34), 36, x, y),
        ...ball(t.finished),
        part(`${id}-hot`, starts, COOLS).children([glow(at(hot, dark ? 0.6 : 0.42), 42, x, y), ...ball(hot)]),
      ]),
    );
}
// What the light left on means, on hover.
export const LEFT = "Finished while you were away";
// The light left on, small enough to stay inside its row, or going out once you've looked. On a dark page it glows under the check.
// On a pale one light is only a smudge, so there the check itself turns into a filled one, over the plain one.
const DISC = 14;
export const leftUnder = (t) => isDark(t);
export const leftOn = (t, id, phase, x, y) =>
  part(`${id}-left`, phase === "left", OUT).child(
    isDark(t)
      ? glow(at(t.finished, 0.85), 26, x, y)
      : h_flex()
          .absolute()
          .left(x - DISC / 2)
          .top(y - DISC / 2)
          .size(DISC)
          .items_center()
          .justify_center()
          .rounded_full()
          .bg(t.finished)
          .child(svg("mods/tc-docs/check.svg").size(10).flex_none().text_color(t.background)),
  );
