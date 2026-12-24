// The light over the Inbox, Home and Docs: one lamp behind the dark glass at the top edge. It says one thing, whether something
// waits on you: red while it does, a little stronger with more waiting, and green once nothing does. No other page has it, since
// none of them is about that. Red goes to ember on the lamp's warm side and to rose on the other, and green into teal.
//
// Herdr has no shaders, so a light is one mask (lamp.svg) in a color of the theme. The two never mix: red goes first and green
// comes up behind it, since red over green on its way is brown. Nothing in it moves at rest.

import { div, svg } from "gpui-kit";
import { isDark, mix } from "./look.js";
import { across, at, box, down, solid } from "./shapes.js";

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
// comes down into it there. And how far a page's light fades toward each side, or it would end there in one straight cut.
const LIP = 0.5,
  FADES = 120;
// With another pane over the page, the light is gone before the edge between them, or it's cut there: a cover from the top down, this tall. Two
// steeper ones kept more light and ended in a band. It's BRIGHTER for what the cover takes.
const COVER = 104,
  BRIGHTER = 1.6;
// The red is gone soon after the words say so, and the green takes its time, which happens once, as the last thing is answered. Any
// other change is quicker. What comes waits for the most of what goes, either way around.
const GOES = { duration: 400, easing: "ease-in-out" },
  COMES = { duration: 1400, delay: 250, easing: "ease-in-out" },
  STEPS = { duration: 500, easing: "ease-out" };
const QUICK = { duration: 250, easing: "ease-out" },
  RISES = { ...STEPS, delay: 180 },
  FLARES = { duration: 1100, delay: 80, easing: "ease-out" };
const highOf = (reach) => Math.ceil(2.1 * reach * TALL);

// `hue` is "needs", "clear" or null for no light. `x` is where the lamp stands, over the page's first words, `reach` how
// far it lights to each side, `calm` how far the green does where that's less, `up` how far over its box the lamp is, and `page`
// whether it's over a page `wide` px wide, which it fades into on both sides. `inside` is for one with
// another pane over it. `flares` is for a green that comes all at once, as the confetti does,
// since the red is mostly out by then. `ends` is how far from each side the line it hangs from starts, where it doesn't reach them: the
// light is gone by the side too, or it would be cut there with no line over it.
export function lamp(
  t,
  id,
  {
    hue,
    waiting = 1,
    x,
    reach,
    calm = reach,
    up = 0,
    strong = 1,
    page = false,
    wide = 0,
    inside = false,
    flares = false,
    ends = 0,
  },
) {
  const dark = isDark(t),
    by = (dark ? 1 : 0.8) * strong * (inside ? BRIGHTER : 1),
    high = highOf(reach);
  const pool = (color, part, middle, wide) =>
    svg(LAMP)
      .absolute()
      .top(0)
      .left(Math.round(middle - wide / 2))
      .w(wide)
      .h(wide * TALL)
      .text_color(at(color, part * by));
  // Its light on the line itself starts no further out than the line does.
  const lip = (color, wide, from = Math.max(x - wide, ends || -Infinity)) => [
    solid(box(from, 0, x - from, 1, 0), across(at(color, LIP * by * (1 - (x - from) / wide)), at(color, LIP * by))),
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
    .child(
      shown(
        "needs",
        levelOf(waiting),
        hue === "needs" ? RISES : hue !== "clear" ? STEPS : flares ? QUICK : GOES,
        reach,
      ),
    )
    .child(shown("clear", CLEAR, hue === "needs" ? QUICK : hue !== "clear" ? STEPS : flares ? FLARES : COMES, calm))
    .when(ends > 0, (el) => {
      const wide = 2.5 * ends,
        past = () => div().absolute().top(0).w(ends).h(1).bg(t.chrome),
        side = (from, to) =>
          div()
            .absolute()
            .top(1)
            .w(wide)
            .h(high)
            .child(solid(box(0, 0, wide, high, 0), across(from, to)));
      return el
        .child(past().left(0))
        .child(past().right(0))
        .child(side(t.chrome, at(t.chrome, 0)).left(0))
        .child(side(at(t.chrome, 0), t.chrome).right(0));
    })
    .when(page, (el) =>
      el
        .child(solid(box(0, 0, FADES, high, 0), across(t.background, at(t.background, 0))))
        .child(solid(box(wide - FADES, 0, FADES, high, 0), across(at(t.background, 0), t.background)))
        .children(inside ? [solid(box(0, 0, wide, COVER, 0), down(t.background, at(t.background, 0)))] : []),
    );
}

// Where it stands on a page `wide` px wide: over its middle, and lighting most of its top. Over the headline alone it read as something in a
// corner. Past WIDEST it would come down over the first card, and under LEAST there'd be no light left to see.
const LEAST = 260,
  WIDEST = 720;
const overPage = (wide) => ({
  x: Math.round(wide / 2),
  reach: Math.round(Math.max(LEAST, Math.min(WIDEST, wide * 0.44))),
  strong: 0.85,
  page: true,
  wide,
});
// The row over a page is another view's (page-bar.js), so each draws its own part of the one lamp, which stands at the pane's top edge.
// `light` is what the page says of it, as { id, hue, waiting, flares, off, at, inside }, `wide` how wide both are, and HEAD how tall that row is.
export const HEAD = 32;
// Once the page is scrolled (`off`), it melts into that row with no line between them, since one there read as a border: a cover in the page's
// color takes the light out from behind the words, and one in the row leaves KEPT of it at the top and none at its foot. The light itself
// never changes, and both covers are as strong where they meet and take as long, so no moment of the way there or back has a cut. A light
// that fades by itself can't do that: its pools lie over each other, so half as strong isn't half as bright.
const KEPT = 0.7,
  COVERS = { duration: 100, easing: "linear" },
  CLEARS = { duration: 500, easing: "linear" };
// Herdr starts a fade as the draw that asked for it ends, and the page's ends 20 to 45ms after the row's. So the page says when both
// start, `at`, far enough ahead for a slow draw, and each waits for that: less on the way down, where words soon come under the row.
// They go at an even pace, so what lag is left hardly shows, since eased they'd be fastest in the middle.
const AHEAD = 120,
  AHEAD_DOWN = 80;
const startsAt = (off) => Date.now() + (off ? AHEAD_DOWN : AHEAD);
const waitFor = (at = 0) => Math.min(AHEAD, Math.max(0, at - Date.now()));
// Which way the light goes and since when, from what was `last` said of it and whether the page is scrolled now. One going out is let go out
// before it turns back: each half would turn at its own strength, a step apart. The other way that step is too small to see.
export function turned(last, off) {
  const goes = last?.off && !off && Math.abs(Date.now() - (last.at ?? 0)) < COVERS.duration + 40; // Either way, since a clock can be set back.
  return last && (goes || last.off === off) ? { off: last.off, at: last.at } : { off, at: startsAt(off) };
}
const cover = (id, { off, at }, wide, high, paint) =>
  faded(id, off, { ...(off ? COVERS : CLEARS), delay: waitFor(at) }, wide, high, paint);
// They're there from the start, so they can fade in.
const faded = (id, on, policy, wide, high, paint) =>
  div()
    .id(id)
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .h(high)
    .opacity(on ? 1 : 0)
    .transition("opacity", policy)
    .child(solid(box(0, 0, wide, high, 0), paint));
export const pageLamp = (t, { id, off, at, ...light }, wide) => {
  const place = overPage(wide);
  return div()
    .absolute()
    .inset_0()
    .overflow_hidden()
    .child(lamp(t, id, { ...light, ...place, up: HEAD }))
    .child(cover("page-cover", { off, at }, wide, highOf(place.reach), t.background));
};
// Herdr fades a pane you aren't in by its layout's `veil`, and not the row over it, so the row's light does it itself, or it's cut in two there.
const VEIL = 0.15;
export const headLamp = (t, { id, off, at: starts, ...light }, wide, veiled = false) =>
  div()
    .absolute()
    .inset_0()
    .overflow_hidden()
    .child(lamp(t, id, { ...light, ...overPage(wide) }))
    .child(cover("head-cover", { off, at: starts }, wide, HEAD, down(at(t.background, 1 - KEPT), t.background)))
    .when(veiled, (el) => el.child(div().id("head-veil").absolute().inset_0().bg(at(t.background, VEIL))));

// The last few px of a scrolled page come up out of the row's color, short, so a small label just under the row is never faded whole.
// It lies over the light too, so it comes once that's out and goes before it's back, when a page at its top has no words there to show it.
// Herdr has no blur, so the row can't be glass.
export const MELTS = 8;
const MELT = { duration: 120, delay: AHEAD_DOWN + COVERS.duration, easing: "ease-out" },
  AT_ONCE = { duration: 1 };
export const pageEdge = (t, on, wide) =>
  faded("page-edge", on, on ? MELT : AT_ONCE, wide, MELTS, down(t.background, at(t.background, 0)));
