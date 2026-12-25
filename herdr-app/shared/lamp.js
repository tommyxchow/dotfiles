// The light over Home, Docs and the Inbox: a pixel sky that hangs from the top edge, in the blocks of the town at the sidebar's bottom and at the
// same hour. While something waits on you a page has the Inbox's embers there instead. So red means you, and any other color is only the day,
// which turns too slowly to see (day-light.js has the colors and the times). The Inbox itself has only the sky here: its embers glow (tc-side/embers.js).
//
// It changes at once, with nothing that moves. A wave of green rings as you finished looked like a radar and lagged (Tommy, 12/24), and
// so would a slow turn from red to the day: Herdr lays out the whole panel for each step of a fade, and a second of that had three times
// as many long frames on a busy PC as a change at once (55 to 17 over 34ms, in the same 15 seconds).
//
// Each light is a picture, made once (draw-light.mjs) and laid side by side at its own size, never stretched, so every block is whole pixels.
// It was a soft lamp until the evening of 12/24, stretched over the page: "I thought we were gonna make it consistent across the board".

import { View, div, image } from "gpui-kit";
import { checking, panes, theme, window } from "herdr";
import { BLOCK, DAY, HIGH, LONG, RED, dayAt } from "./day-light.js";
import { dress, isDark, mix } from "./look.js";
import { at as part, box, down, solid } from "./shapes.js";
import { hear, tell, told, wake } from "./tell.js";

// The color of a small mark that says whether something waits on you. Words in red take t.needs_words, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.needs : t.finished);

const themeOf = (t) => (isDark(t) ? "dark" : "light"),
  colorOf = (t, id) => DAY.find((one) => one.id === id).hue[themeOf(t)];
// The headline's color, which catches a little of the light over it. A paler shade of it on dark and a darker one on light, or the page's biggest words would be fainter than the rest.
const CATCHES = { dark: 1 / 3, light: 2 / 5 },
  TOWARD = { dark: ["#ffffff", 3 / 5], light: ["#000000", 3 / 5] };
export function headlineColor(t, needs, now = Date.now()) {
  const { a, b, part } = dayAt(now),
    light = needs ? RED.hue[themeOf(t)] : mix(colorOf(t, a), colorOf(t, b), part);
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

// How far down it reaches, in px.
export const REACH = HIGH * BLOCK;
const TILE = LONG * BLOCK;
// On and off is as a page comes in or is scrolled, and quick.
const COMES = { duration: 120, easing: "linear" };

// `on` is whether there's a light at all, `needs` whether it's the red, `wide` how wide what it hangs over is, `up` how far over its box's
// top it hangs, and `from` how far into the picture it starts, or the Inbox would have the same wisps as the page beside it.
export function lamp(t, id, { on, needs, wide, up = 0, from = 0, comes = COMES }, now = Date.now()) {
  const { a, b, part: turned } = dayAt(now);
  // All are drawn from the start, so none has to be made at the moment it shows.
  const light = (name, shown) =>
    div()
      .id(`${id}-${name}`)
      .absolute()
      .top(-up)
      .left(0)
      .right(0)
      .h(REACH)
      .overflow_hidden()
      .opacity(shown)
      .children(
        // One more than it takes, since a page that's dragged wider says so only once it rests.
        Array.from({ length: Math.ceil(wide / TILE) + 1 }, (_, i) =>
          image(`mods/tc-docs/light-${name}-${themeOf(t)}.png`)
            .id(`${id}-${name}-${i}`)
            .absolute()
            .top(0)
            .left(i * TILE - from)
            .w(TILE)
            .h(REACH),
        ),
      );
  return div()
    .id(`${id}-lamp`)
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .h(REACH - up)
    .overflow_hidden()
    .opacity(on ? 1 : 0)
    .transition("opacity", comes)
    .children([
      // The next one comes in over the one that's going. Their blocks are the same ones, so each only turns its color.
      light(a, needs ? 0 : 1),
      light(b, needs ? 0 : turned),
      light(RED.id, needs ? 1 : 0),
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
  tell(LIGHT, { ...Object.fromEntries(others), [pane]: says });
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
    return frame.child(lamp(t, "page", { on, needs, wide: width, up: HEAD - this.own.down }));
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
