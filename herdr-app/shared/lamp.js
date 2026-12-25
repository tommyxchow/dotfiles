// The light over Home, Docs and the Inbox: one lamp at the top edge, over the headline. While something waits on you it's red. Otherwise
// it's the light of the time of day, which turns too slowly to see (day-light.js has the colors and the times). So red means you, and any
// other color is only the day. The sidebar's Inbox has only the day's: its red is embers along its edge (tc-side/embers.js).
//
// It changes at once, with nothing that moves. A wave of green rings as you finished looked like a radar and lagged (Tommy, 12/24), and
// so would a slow turn from red to the day: Herdr lays out the whole panel for each step of a fade, and a second of that had three times
// as many long frames on a busy PC as a change at once (55 to 17 over 34ms, in the same 15 seconds).
//
// Herdr has no shaders and draws a one-color svg anew at each size, which stopped the window for 430ms. So each light is a full-color
// picture, made once and stretched (draw-light.mjs), and all that ever changes is how much of each one shows. Herdr plays that by itself.

import { View, div, image } from "gpui-kit";
import { checking, panes, theme, window } from "herdr";
import { DAY, RED, dayAt } from "./day-light.js";
import { dress, isDark, mix } from "./look.js";
import { across, at as part, box, down, solid } from "./shapes.js";
import { hear, tell, told, wake } from "./tell.js";

// The color of a small mark that says whether something waits on you. Words in red take t.needs_words, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.needs : t.finished);

const themeOf = (t) => (isDark(t) ? "dark" : "light"),
  colorOf = (t, id) => DAY.find((one) => one.id === id)[themeOf(t)][0];
// The headline's color, which catches a little of the light over it. A paler shade of it on dark and a darker one on light, or the page's biggest words would be fainter than the rest.
const CATCHES = { dark: 1 / 3, light: 2 / 5 },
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

// The pictures' shape, and where in one the lamp is, as parts of its width (draw-light.mjs).
const TALL = 200 / 600,
  LAMP = 260 / 600;
// How far down one that wide reaches.
export const reach = (wide) => Math.round(wide * TALL);
// On and off is as a page comes in or is scrolled, and quick.
const COMES = { duration: 120, easing: "linear" };
const FADES = 240, // How far from a page's sides it fades, or it would end there in one straight cut.
  STEPS = 6, // In this many pieces, soft at both ends: one straight fade showed as an edge where it stopped.
  COVER = 104; // The same from the top, with another pane over the page.
const soft = (share) => 1 - share * share * (3 - 2 * share);

// `on` is whether there's a light at all, `needs` whether it's the red, `x` where the lamp is, `wide` how far it reaches from end to end, `up`
// how far over its box's top it hangs, `room` how wide that box is, and `inside` whether something lies over its top. `ends` is how
// far from each side it's out, and `fades` over how much more it comes in, over a `ground` in that color.
export function lamp(
  t,
  id,
  { on, needs, x, wide, up = 0, room, inside = false, ends = 0, fades = FADES, ground, comes = COMES },
  now = Date.now(),
) {
  const { a, b, part: turned } = dayAt(now),
    tall = reach(wide),
    clear = part(ground, 0);
  // All are drawn from the start, so none has to be made at the moment it shows.
  const light = (name, shown) =>
    image(`mods/tc-docs/light-${name}-${themeOf(t)}.svg`)
      .id(`${id}-${name}`)
      .absolute()
      .top(-up)
      .left(Math.round(x - wide * LAMP))
      .w(Math.round(wide))
      .h(tall)
      .opacity(shown);
  const side = (edge) =>
    Array.from({ length: STEPS }, (_, i) => {
      const [out, into] = [i, i + 1].map((n) => part(ground, soft(n / STEPS))),
        piece = fades / STEPS;
      return div()
        .absolute()
        .top(0)
        .bottom(0)
        [edge](ends + i * piece)
        .w(piece)
        .child(solid(box(0, 0, piece, tall, 0), edge === "left" ? across(out, into) : across(into, out)));
    });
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
      ...side("left"),
      ...side("right"),
      ...(ends ? ["left", "right"].map((edge) => div().absolute().top(0).bottom(0)[edge](0).w(ends).bg(ground)) : []),
      ...(inside ? [solid(box(0, -up, room, COVER, 0), down(ground, clear))] : []),
    ]);
}

// ---- over a page and the row over it

// They're two mods' views (page-bar.js), so each draws its own part of the one light, in a view of its own that nothing else is in: the page
// around it isn't drawn for it. The page says what it is, and both hear of it at once.
export const HEAD = 32, // How tall that row is.
  LAMP_X = 170; // How far into a headline the lamp is: near its middle, and far enough from the page's side to fade before it.
const LIGHT = "tc.docs.light";
export const lightIn = (pane) => told(LIGHT)?.[pane] ?? null;
// For a page that only now learns which pane it's in: after a reload its light was said long ago, so no news of it would come.
export const drawLight = () => wake(LIGHT);
// `light` is { on, needs, x, width, inside }, or null for a page with none, whose light goes out where it was. Kept for each pane,
// since two pages can be side by side.
export function sayLight(pane, light) {
  const was = lightIn(pane) ?? {},
    says = light ?? { ...was, on: false };
  if (JSON.stringify(says) === JSON.stringify(was)) return;
  const there = new Set(panes().map((one) => one.pane)),
    others = Object.entries(told(LIGHT) ?? {}).filter(([other]) => there.has(other));
  tell(LIGHT, { ...Object.fromEntries(others), [pane]: says });
  wake(LIGHT);
}
// How wide it is over a page: most of it, or it reads as something in a corner, but not so wide that it comes down over the first card.
const LEAST = 520,
  MOST = 1100;
const wideOver = (width) => Math.max(LEAST, Math.min(MOST, width * 1.15));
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
    if (said?.x === undefined) return frame;
    const { on, needs, x, width, inside } = said;
    return frame.child(
      lamp(t, "page", {
        on,
        needs,
        x,
        wide: wideOver(width),
        up: HEAD - this.own.down,
        room: width,
        inside,
        ground: t.background,
      }),
    );
  }
}

// ---- a scrolled page

// It melts into the row over it, with no line between them, since one there read as a border: the last few px of it come up out of the
// row's color, short, so a small label just under the row is never faded whole. Herdr has no blur, so the row can't be glass.
export const MELTS = 8;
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
