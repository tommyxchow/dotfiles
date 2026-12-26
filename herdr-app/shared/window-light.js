// The one light behind the window's panels, from the top left. It says how things stand: red while something needs you, green for a moment as you
// settle the last of it, and a faint warm white the rest of the time. All that ever changes is which of the three shows, at once and only as
// that changes, so nothing moves while all is calm.
//
// Herdr has no shaders, and nothing can lie behind all of its panels. So each light is a picture, made once (draw-light.mjs), and each block draws
// its own part of it, at its place in the window: the sidebar's and the row of tabs. What stands before it is in frame.js.

import { div, image, svg } from "gpui-kit";
import { Popup } from "gpui-base";
import { settings } from "herdr";
import { FRAME, ROUND } from "./folded.js";
import { isDark, mix } from "./look.js";
import { at as part, box, down, solid, tip } from "./shapes.js";
import { LIGHTS, TALL, WIDE, strengthAt } from "./light-colors.js";
import { tell, told, wake } from "./tell.js";

export const LIGHT = "tc.light";
// How things stand, which only the Inbox can tell, or null while the agents are still being read.
export const lightNow = () => told(LIGHT) ?? null;
export function sayLight(stands) {
  if (lightNow() === stands) return;
  tell(LIGHT, stands, { quiet: true });
  wake(LIGHT); // Each block that has some of it (`hear`), and no page, since none shows it.
}

const themeOf = (t) => (isDark(t) ? "dark" : "light");

// The part of it a block has, whose top left corner is at `x`, `y` in the window. The picture's last rows are cut off: the light is gone by then,
// and at some zooms its last one is a faint gray line.
export const windowLight = (t, { x = 0, y = 0 } = {}, stands = lightNow()) =>
  div()
    .absolute()
    .inset_0()
    .overflow_hidden()
    .child(
      div()
        .absolute()
        .top(-y)
        .left(-x)
        .w(WIDE - 2)
        .h(TALL - 2)
        .overflow_hidden()
        // All three are there from the start, so none has to be made at the moment it shows.
        .children(
          Object.keys(LIGHTS).map((id) =>
            image(`mods/tc-docs/light-${id}-${themeOf(t)}.png`)
              .absolute()
              .top(0)
              .left(0)
              .w(WIDE)
              .h(TALL)
              .opacity(id === stands ? 1 : 0),
          ),
        ),
    );

// Small gray words that stand in it, in the Inbox's heading, where the usual gray is too faint.
export const onLight = (t) => mix(t.muted, t.foreground, 0.7);

// ---- where the panes begin

// The light runs up to the first pane, at its left and over it. Herdr fills what a pane's round corner leaves, and the gaps past the first pane, with the
// frame's plain color. So that first corner has a piece of the light laid over it, and further right the light goes out over the last of the gap, as far
// along as another gap can begin. A shade beside the pane, dark enough to hide that corner, was a black rim around it (Tommy, 12/25: "a black
// border now surrounding it").
// With the sidebar gone the window's own margin is beside that pane, as plain as those gaps, so the light goes out over the gap all along the row.
export const shadeOver = (t, { wide, from, margin = false }) =>
  div()
    .relative()
    .w(wide)
    .h(FRAME)
    .overflow_hidden()
    .child(
      margin
        ? solid(box(0, 0, wide, FRAME, 0), down(part(t.canvas, 0), t.canvas))
        : svg("mods/tc-docs/light-ends.svg").absolute().top(0).left(-from).w(WIDE).h(FRAME).text_color(t.canvas),
    );
// That piece, for a pane whose top left corner is at `x`, `y` in the window,
// laid over the panes from a block that ends right over it.
export function litCorner(t, { x, y }, stands = lightNow()) {
  const [color, strong] = stands ? LIGHTS[stands][themeOf(t)] : [t.canvas, 0],
    lit = (down) => mix(t.canvas, color, strengthAt(x, y + down, strong));
  return Popup.new("lit-corner", div().size_full())
    .absolute()
    .left(0)
    .bottom(0)
    .w(ROUND)
    .h(0)
    .anchor("top_left")
    .when(Boolean(stands), (el) =>
      el.content(
        div()
          .relative()
          .size(ROUND)
          .child(tip(ROUND, down(lit(0), lit(ROUND)))),
      ),
    );
}

// Where two pieces of it may meet: the nearest spot that's a whole pixel of the screen at the zoom you have, or one piece ends a pixel before
// the next begins. A screen draws at 125, 150 or 175 percent and tells no panel, and 20 is a whole number of pixels at all of those.
const MEET = 20;
export function meets(px) {
  const each = MEET / (settings()?.zoom ?? 1);
  return Math.round(px / each) * each;
}
