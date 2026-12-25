// The embers along the Inbox's top edge, there while something needs you and only then: a bank of them as wide as the sidebar, in the town's
// blocks and by its light (embers-bed.js has where they lie, draw-embers.mjs draws them). They're the red that means you, where the lamp
// was: that stood behind the first question's words. The light of the day (lamp.js) comes back once they're out.
//
// A few of them glow up and dim, slowly and never two together. Each is a slot one block tall over a wheel that turns, whose strength goes
// up and down around it, so a block gets brighter and never moves. Of all of Herdr's motion only what spins is drawn without the panel around it, and only in a
// panel's own view (docs/mods.md, "What a drawing costs"), so `glowing` belongs in the sidebar's own, and `bank` in the Inbox's.
//
// They go out in four pictures of one film, a step cooler each, which is four draws. A fade would be one for each frame.

import { div, image, svg } from "gpui-kit";
import { window } from "herdr";
import { GLOWS, HIGH, LONG, STAGES, live } from "./embers-bed.js";
import { isDark } from "./shared/look.js";
import { isStill } from "./shared/motion.js";
import { BLOCK } from "./town.js";

const OUT = STAGES.length, // The stage with none left.
  COOLS_MS = 170, // For each step as they go out, the last ones longer: about a second in all.
  LAST_MS = 420,
  CATCHES_MS = 90; // And as they catch.
const WHEEL = 40, // In px. Its ring is wide enough for three blocks, and far enough out that a block is all one strength.
  RING = 0.63; // How far out the middle of that ring is, as a share of half the wheel (ember.svg).

const themeOf = (t) => (isDark(t) ? "dark" : "light");
// Where a block of the picture is at this width: in the middle and cut at both sides, or larger where the sidebar is longer than it.
const placed = (wide) => {
  const px = BLOCK * Math.max(1, wide / (LONG * BLOCK));
  return { px, left: Math.round((wide - LONG * px) / 2) };
};

export class Embers {
  // `told()` draws the sidebar's own view, which the glowing ones are in, and `paint(cx)` only the one `bank` is in.
  constructor(told, paint) {
    Object.assign(this, { told, paint });
    this.stage = null; // 0 is lit and OUT is none, and null until it's known whether anything needs you.
    this.goal = null;
    this.live = null;
  }
  get lit() {
    return this.goal === 0 && this.stage === 0;
  }
  get out() {
    return this.goal === OUT && this.stage === OUT;
  }
  // As the Inbox is drawn, with whether something needs you. What it first is, it is at once, and so is what changes while nobody sees it.
  look(needs, shows, cx) {
    const goal = needs ? 0 : OUT;
    if (goal === this.goal) return;
    const isFirst = this.goal === null;
    this.goal = goal;
    this.turn = null;
    if (isFirst || !shows || isStill() || window()?.visible === false) {
      this.stage = goal;
      cx.timer.after(0, () => this.told());
      return;
    }
    cx.timer.after(0, () => this.told()); // The live ones go before the first step.
    this.step(cx, (this.turn = {}));
  }
  // `turn` is whose steps these are, so ones that were turned around never go on beside the new.
  step(cx, turn) {
    const { goal } = this,
      wait = goal === 0 ? CATCHES_MS : this.stage === OUT - 1 ? LAST_MS : COOLS_MS;
    cx.timer.after(wait, (cx) => {
      if (this.turn !== turn || this.stage === goal) return;
      this.stage += Math.sign(goal - this.stage);
      this.paint(cx);
      if (this.stage === goal) this.told();
      else this.step(cx, turn);
    });
  }

  // The film with the stage it's at in its window. In the Inbox, behind everything it says.
  bank(t, wide) {
    const { px, left } = placed(wide),
      high = HIGH * px;
    return div()
      .id("embers")
      .absolute()
      .top(0)
      .left(0)
      .w(wide)
      .h(high)
      .overflow_hidden()
      .children(
        this.stage === null
          ? []
          : [
              image(`mods/tc-side/embers-${themeOf(t)}.png`)
                .id("embers-film")
                .absolute()
                .left(left)
                .top(-this.stage * high)
                .w(LONG * px)
                .h(OUT * high),
            ],
      );
  }
  // The live ones, for over that in the sidebar's own view. With less motion asked for, or nobody to see it, they rest.
  // `isHeld` keeps them lit and still, for while the small town moves (town-moves.js).
  glowing(t, wide, isHeld = false) {
    if (!this.lit || isStill() || window()?.visible === false) return [];
    const { px, left } = placed(wide),
      color = GLOWS[themeOf(t)],
      far = (WHEEL / 2) * RING;
    this.live ??= live();
    return this.live
      .filter(({ x, wide: blocks }) => left + (x + blocks) * px > 0 && left + x * px < wide)
      .map(({ x, y, wide: blocks, at, round }) => {
        const turned = at * 2 * Math.PI;
        return div()
          .absolute()
          .left(left + x * px)
          .top(y * px)
          .w(blocks * px)
          .h(px)
          .overflow_hidden()
          .child(
            svg("mods/tc-side/ember.svg")
              .absolute()
              .left((blocks * px) / 2 - WHEEL / 2 - far * Math.cos(turned))
              .top(px / 2 - WHEEL / 2 - far * Math.sin(turned))
              .size(WHEEL)
              .text_color(color)
              .when(!isHeld, (el) => el.spin(round)),
          );
      });
  }
}
