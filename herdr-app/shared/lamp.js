// The light over Home, Docs and the Inbox: one soft light that hangs from the top edge, brightest over the first words, reaching across most of the
// width and gone before the far end. The edge it hangs from is lit with it. While something waits on you it's red. Otherwise it's the light of the
// time of day, which turns too slowly to see (day-light.js has the colors and the times). So red means you, and any other color is only the day.
//
// It was a pixel sky for an hour on 12/24, to go with the small town: "it doesn't feel professional enough" (Tommy). Pixels stay in the town.
//
// It changes at once, with nothing that moves. A wave of green rings as you finished looked like a radar and lagged (Tommy, 12/24), and
// so would a slow turn from red to the day: Herdr lays out the whole panel for each step of a fade, and a second of that had three times
// as many long frames on a busy PC as a change at once (55 to 17 over 34ms, in the same 15 seconds).
//
// Herdr has no shaders and draws a one-color svg anew at each size, which stopped the window for 430ms. So each light is a full-color
// picture, made once and stretched (draw-light.mjs), and all that ever changes is how much of each one shows. Herdr plays that by itself.

import { View, div, image } from "gpui-kit";
import { checking, panes, theme, window } from "herdr";
import { BRIGHTEST, DAY, RED, dayAt } from "./day-light.js";
import { apart } from "./gaps.js";
import { dress, isDark, mix } from "./look.js";
import { across, at as part, box, down, solid } from "./shapes.js";
import { hear, tell, told, wake } from "./tell.js";

// The color of a small mark that says whether something waits on you. Words in red take t.needs_words, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.needs : t.finished);

const themeOf = (t) => (isDark(t) ? "dark" : "light"),
  colorOf = (t, id) => [...DAY, RED].find((one) => one.id === id)[themeOf(t)][0];
// The headline's color, which catches a little of the light over it. A paler shade of it on dark and a darker one on light, or the page's biggest words would be fainter than the rest.
const CATCHES = { dark: 1 / 5, light: 1 / 5 },
  TOWARD = { dark: ["#ffffff", 3 / 5], light: ["#000000", 3 / 5] };
export function headlineColor(t, needs, now = Date.now()) {
  const { a, b, part } = dayAt(now),
    light = needs ? RED[themeOf(t)][0] : mix(colorOf(t, a), colorOf(t, b), part);
  return mix(t.foreground, mix(light, ...TOWARD[themeOf(t)]), CATCHES[themeOf(t)]);
}
// Small gray words that can stand right under the lamp, in the Inbox's heading and in the row over a page, where the usual gray is too faint.
export const underLamp = (t) => mix(t.muted, t.foreground, 0.7);
// While it's the same, so is the day's light.
export const dayKey = (now = Date.now()) => JSON.stringify(dayAt(now));
// Whoever looks first tells all the others, or a page and the row over it would turn at two moments, with a cut between them.
const TURN = "tc.day.light";
export function turnDay() {
  if (window()?.visible === false || told(TURN) === dayKey()) return;
  tell(TURN, dayKey());
  wake(TURN);
}

// The pictures' shape (draw-light.mjs), and how wide one gets: past that it would come down over a page's first cards.
const TALL = 200 / 1000,
  MOST = 1500;
// How far down it reaches over something that wide.
export const reach = (wide) => Math.round(Math.min(MOST, wide) * TALL);
// On and off is as a page comes in or is scrolled, and quick.
/** @type {Transition} */
const COMES = { duration: 120, easing: "linear" };
// The line it hangs from is lit too, brightest where the light is, or the light would start at nothing. From how far in, as the sidebar's own lines
// do beside a card's round corner (gaps.js), to which part of its width, and how strong. Paler than the light in the dark, and darker in the light.
const LINE = {
    from: 16,
    to: 0.86,
    strong: { dark: 0.6, light: 0.6 },
    toward: { dark: ["#ffffff", 0.25], light: ["#000000", 0.18] },
  },
  STEPS = 6; // Each side in this many pieces, soft at both ends: one straight fade showed as an edge where it stopped.
const SWELLS = 0.8; // How much of the red comes over itself at the top of a swell.
const soft = (share) => share * share * (3 - 2 * share);
function litLine(t, color, wide) {
  const name = themeOf(t),
    lit = mix(color, ...LINE.toward[name]),
    [starts, ends] = BRIGHTEST.map((one) => Math.round(wide * one)),
    strong = LINE.strong[name],
    piece = (from, to) =>
      Array.from({ length: STEPS }, (_, i) => {
        const [x, end] = [i, i + 1].map((n) => Math.round(from + ((to - from) * n) / STEPS)),
          [here, there] = [i, i + 1].map((n) => part(lit, strong * soft(n / STEPS))),
          [left, right] = x < end ? [x, end] : [end, x];
        return div()
          .absolute()
          .top(0)
          .left(left)
          .w(right - left)
          .h(1)
          .child(solid(box(0, 0, right - left, 1, 0), x < end ? across(here, there) : across(there, here)));
      });
  return [
    ...piece(LINE.from, starts),
    div()
      .absolute()
      .top(0)
      .left(starts)
      .w(ends - starts)
      .h(1)
      .bg(part(lit, strong)),
    ...piece(wide * LINE.to, ends),
  ];
}

// `on` is whether there's a light at all, `needs` whether it's the red, `wide` how wide what it hangs over is, `up` how far over its box's top it hangs, `line` whether
// its edge is lit too, and `swell` how far up the red has come for something new, from 0 to 1 (tc-side/swell.js).
export function lamp(t, id, { on, needs, wide, up = 0, line = !up, swell = 0, comes = COMES }, now = Date.now()) {
  const { a, b, part: turned } = dayAt(now),
    far = Math.min(MOST, wide),
    tall = reach(wide);
  // All are drawn from the start, so none has to be made at the moment it shows.
  const light = (name, shown, as = name) =>
    div()
      .id(`${id}-${as}`)
      .absolute()
      .top(-up)
      .left(0)
      .w(far)
      .h(tall)
      .opacity(shown)
      .child(
        image(`mods/tc-docs/light-${name}-${themeOf(t)}.svg`)
          .absolute()
          .top(0)
          .left(0)
          .w(far)
          .h(tall),
      )
      .children(line ? litLine(t, colorOf(t, name), far) : []);
  return div()
    .id(`${id}-lamp`)
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .h(tall - up)
    .overflow_hidden()
    .opacity(on ? 1 : 0)
    .transition("opacity", comes)
    .children([
      light(a, needs ? 0 : 1 - turned),
      light(b, needs ? 0 : turned),
      light(RED.id, needs ? 1 : 0),
      light(RED.id, needs ? SWELLS * swell : 0, "swell"),
    ]);
}

// ---- over a page and the row over it

// They're two mods' views (page-bar.js), so each draws its own part of the one light, in a view of its own that nothing else is in: the page
// around it isn't drawn for it. The page says what it is, and both hear of it at once.
export const HEAD = 32; // How tall that row is.
const LIGHT = "tc.docs.light";
export const lightIn = (pane) => told(LIGHT)?.[pane] ?? null;
// For a page that only now learns which pane it's in: after a reload its light was said long ago, so no news of it would come.
export const drawLight = () => wake(LIGHT);
// `light` is { on, needs, width }, or null for a page with none, whose light goes out where it was. Kept for each pane,
// since two pages can be side by side.
export function sayLight(pane, light) {
  const was = lightIn(pane) ?? {},
    says = light ?? { ...was, on: false };
  if (JSON.stringify(says) === JSON.stringify(was)) return;
  const there = new Set(panes().map((one) => one.pane)),
    others = Object.entries(told(LIGHT) ?? {}).filter(([other]) => there.has(other));
  tell(LIGHT, { ...Object.fromEntries(others), [pane]: says }, { quiet: true }); // Only the light draws for it, not each page.
  wake(LIGHT);
}
const LOOKS_EVERY = 60_000; // For whether the day's light has turned, which draws only this view.
// `own` is { pane(), down }: which pane it's over, and how far under this view's top the page starts.
export class Light extends View {
  init({ own }, cx) {
    this.own = own;
    hear(this, cx, [LIGHT], (cx) => cx.notify());
    hear(this, cx, [TURN], (cx) => lightIn(this.own.pane())?.on && cx.notify());
    if (checking()) return; // Herdr's check takes a timer still going at its end for a fault.
    cx.timer.every(LOOKS_EVERY, turnDay);
  }
  render() {
    const said = lightIn(this.own.pane()),
      t = dress(theme()),
      frame = div().absolute().inset_0().overflow_hidden();
    if (!said?.width) return frame;
    const { on, needs, width } = said;
    // The edge over a page is the pane's own, which nothing in it can draw on. With gaps the lit line lies against it and they look like one. With none there's
    // a bare pixel between them, and they'd be two lines side by side.
    const up = HEAD - this.own.down;
    return frame.child(lamp(t, "page", { on, needs, wide: width, up, line: !up && apart() }));
  }
}

// ---- a scrolled page

// It melts into the row over it, with no line between them, since one there read as a border: the last few px of it come up out of the
// row's color, short, so a small label just under the row is never faded whole. Herdr has no blur, so the row can't be glass.
export const MELTS = 8;
/** @type {Transition} */
const MELT = { duration: 120, easing: "ease-out" };
// A view of its own, so a page that's scrolled on or back isn't drawn for it. `own` is { down(), width }, and it's there from the start, so it can fade in.
export class PageEdge extends View {
  init({ own }) {
    this.own = own;
  }
  render() {
    return pageEdge(dress(theme()), this.own.down(), this.own.width);
  }
}
export const pageEdge = (t, on, wide) =>
  div()
    .id("page-edge")
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .h(MELTS)
    .opacity(on ? 1 : 0)
    .transition("opacity", MELT)
    .child(solid(box(0, 0, wide, MELTS, 0), down(t.background, part(t.background, 0))));
