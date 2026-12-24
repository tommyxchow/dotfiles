// The light over the Inbox, Home and Docs: one lamp behind the dark glass at the top edge. It says one thing, whether something
// waits on you: red while it does, a little stronger with more waiting, and green once nothing does. No other page has it, since
// none of them is about that. Red goes to ember on the lamp's warm side and to rose on the other, and green into teal.
//
// Herdr has no shaders, so a light is one mask (lamp.svg) in a color of the theme. The two never mix: red goes first and green
// comes up behind it, since red over green on its way is brown. Nothing in it moves at rest.

import { div, svg } from "gpui-kit";
import { isDark, mix } from "./look.js";
import { across, at, box, solid } from "./shapes.js";

const LAMP = "mods/tc-docs/lamp.svg",
  TALL = 1 / 4;
// Each light's three colors: the lamp's own, then its near side and its far one.
const HUES = {
  needs: (t) => [t.needs, mix(t.needs, t.wrong, 0.62), mix(t.needs, t.ansi5, 0.6)],
  clear: (t) => [mix(t.finished, t.decided, 0.4), t.finished, t.decided],
};
// The same two for a small mark that says it. Words in red take t.needs_words, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.needs : t.finished);
// How strong the red is with one thing waiting, two, and so on. More than five look the same: by then it's as strong as it gets.
const LEVELS = [0.74, 0.83, 0.9, 0.96, 1],
  CLEAR = 0.86;
export const levelOf = (waiting) => LEVELS[Math.min(LEVELS.length, Math.max(1, waiting ?? 1)) - 1];
// How bright the glass's edge is, where it's lit: more, and it reads as a red rule under the bar. A page has none, since its open tab
// comes down into it there. And how far a page's light fades toward its left side, or it would end there in one straight cut.
const LIP = 0.5,
  FADES = 190;
// The red is gone soon after the words say so, and the green takes its time, which happens once, as the last thing is answered. Any
// other change is quicker. What comes waits for the most of what goes, either way around.
const GOES = { duration: 400, easing: "ease-in-out" },
  COMES = { duration: 1400, delay: 250, easing: "ease-in-out" },
  STEPS = { duration: 500, easing: "ease-out" };
const QUICK = { duration: 250, easing: "ease-out" },
  RISES = { ...STEPS, delay: 180 },
  OUT = { duration: 160, easing: "ease-out" },
  FLARES = { duration: 1100, delay: 80, easing: "ease-out" };

// `hue` is "needs", "clear" or null for no light. `x` is where the lamp stands, over the page's first words, `reach` how
// far it lights to each side, `calm` how far the green does where that's less, `up` how far over its box the lamp is, and `page`
// whether it's over a page, which it fades into on its left. `flares` is for a green that comes all at once, as the confetti does,
// since the red is mostly out by then. `off` puts it out for now, whatever its color.
export function lamp(
  t,
  id,
  { hue, waiting = 1, x, reach, calm = reach, up = 0, strong = 1, page = false, flares = false, off = false },
) {
  const dark = isDark(t),
    by = (dark ? 1 : 0.8) * strong,
    high = Math.ceil(2.1 * reach * TALL);
  const pool = (color, part, middle, wide) =>
    svg(LAMP)
      .absolute()
      .top(0)
      .left(Math.round(middle - wide / 2))
      .w(wide)
      .h(wide * TALL)
      .text_color(at(color, part * by));
  const lip = (color, wide) => [
    solid(box(x - wide, 0, wide, 1, 0), across(at(color, 0), at(color, LIP * by))),
    solid(box(x, 0, wide, 1, 0), across(at(color, LIP * by), at(color, 0))),
  ];
  const lit = ([core, near, far], reach, wide = 2 * reach) => [
    pool(far, 0.24, x + reach * 0.42, wide * 1.05),
    pool(near, 0.22, x - reach * 0.22, wide * 0.8),
    pool(core, 0.34, x, wide * 0.66),
    pool(mix(core, "#ffffff", 0.35), 0.3, x, wide * 0.24),
    ...(page ? [] : lip(mix(core, "#ffffff", dark ? 0.35 : 0), reach * 0.9)),
  ];
  // Both are there with no light too, so one can go as the other comes.
  const shown = (name, level, policy, reach) =>
    div()
      .id(`${id}-${name}`)
      .absolute()
      .inset_0()
      .overflow_hidden()
      .opacity(hue === name ? level : 0)
      .transition("opacity", policy)
      .children(lit(HUES[name](t), reach));
  return div()
    .id(`${id}-lamp`)
    .absolute()
    .top(-up)
    .left(0)
    .right(0)
    .h(high)
    .overflow_hidden()
    .opacity(off ? 0 : 1)
    .transition("opacity", off ? OUT : STEPS)
    .child(
      shown(
        "needs",
        levelOf(waiting),
        hue === "needs" ? RISES : hue !== "clear" ? STEPS : flares ? QUICK : GOES,
        reach,
      ),
    )
    .child(shown("clear", CLEAR, hue === "needs" ? QUICK : hue !== "clear" ? STEPS : flares ? FLARES : COMES, calm))
    .when(page, (el) => el.child(solid(box(0, 0, FADES, high, 0), across(t.background, at(t.background, 0)))));
}

// Where it stands on a page whose words start at `left`: over the headline, wide enough to reach past it.
const overWords = (left) => ({ x: left + 150, reach: 420, strong: 0.8, page: true });
// The row over a page is another mod's (page-bar.js), so each draws its own part of the one lamp, which stands at the pane's top edge.
// `light` is what the page says of it, as { id, hue, waiting, left, flares, off }, and HEAD how tall that row is.
const HEAD = 32;
export const pageLamp = (t, { id, left, ...light }) => lamp(t, id, { ...light, ...overWords(left), up: HEAD });
export const headLamp = (t, { id, left, ...light }) =>
  div()
    .absolute()
    .inset_0()
    .overflow_hidden()
    .child(lamp(t, id, { ...light, ...overWords(left) }));
