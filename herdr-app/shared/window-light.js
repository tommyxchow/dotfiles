// The one light behind the window's panels, from the top left. It says how things stand: red while something needs you, green for a moment as you
// settle the last of it, and a faint warm white the rest of the time. All that ever changes is which of the three shows, at once and only as
// that changes, so nothing moves while all is calm.
//
// Herdr has no shaders, and nothing can lie behind all of its panels. So each light is a picture, made once (draw-light.mjs), and each block draws
// its own part of it, at its place in the window: the sidebar's and the row of tabs. What stands before it is in frame.js.

import { div, image, svg } from "gpui-kit";
import { settings } from "herdr";
import { FRAME, ROUND } from "./folded.js";
import { isDark, mix, contrast } from "./look.js";
import { across, at as part, box, down, solid } from "./shapes.js";
import { LIGHTS, LINES, MIDDLE, TALL, WIDE, strengthAt } from "./light-colors.js";
import { panesAt } from "./sidebar.js";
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
            image(`mods/tc-docs/light-${id}-${themeOf(t)}.svg`)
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

// A pane stands before the light and shades the last of the gap beside it, down to the frame's plain color. So the light never ends in a hard edge
// at one: Herdr fills what a pane's round corner leaves, and the frame on its far side, with that one color. That piece's own tip is a little out from
// the round edge, so the shade is whole nearly that far out on every side (`DARK`), and what's seen of it bends around the corner as the pane does. A shade
// that began at the pane's edge had to have a square corner there (Tommy, 12/25: "a sharp box because of the shadow").
// `over` is the whole strip over the panes, and `beside` the one at the sidebar's right, from the corner where the two meet down to where the light ends.
const DARK = 4; // A pixel short of the tip, which is 5.4 out: whole all the way there it was a black band around the pane.
const BEND = FRAME + ROUND, // How far the corner's picture goes: the gap, and as far along the pane as its own corner.
  WHOLE = 1 - DARK / FRAME;
const shadeCorner = (t) => svg("mods/tc-docs/light-corner.svg").absolute().top(0).size(BEND).text_color(t.canvas);
export const shadeOver = (t, wide) =>
  div()
    .relative()
    .w(wide)
    .h(FRAME)
    .overflow_hidden()
    .child(shadeCorner(t).left(-FRAME))
    .child(
      div()
        .absolute()
        .top(0)
        .left(ROUND)
        .w(wide - ROUND)
        .h(FRAME)
        .child(solid(box(0, 0, wide - ROUND, FRAME, 0), down(part(t.canvas, 0), t.canvas, 0, WHOLE))),
    );
export function shadeBeside(t, y) {
  const at = panesAt(),
    tall = TALL - at - ROUND;
  return div()
    .absolute()
    .top(at - FRAME - y)
    .right(0)
    .w(FRAME)
    .h(tall + BEND)
    .overflow_hidden()
    .child(shadeCorner(t).left(0))
    .child(
      div()
        .absolute()
        .top(BEND)
        .left(0)
        .w(FRAME)
        .h(tall)
        .child(solid(box(0, 0, FRAME, tall, 0), across(part(t.canvas, 0), t.canvas, 0, WHOLE))),
    );
}

// Where two pieces of it may meet: the nearest spot that's a whole pixel of the screen at the zoom you have, or one piece ends a pixel before
// the next begins. A screen draws at 125, 150 or 175 percent and tells no panel, and 20 is a whole number of pixels at all of those.
const MEET = 20;
const step = () => MEET / (settings()?.zoom ?? 1);
export function meets(px) {
  const each = step();
  return Math.round(px / each) * each;
}

// ---- the bright line

// How clear it is against what's behind it. It's worked out from that, so it's as easy to see in each of the three and in every theme.
const CLEAR = { dark: 4, light: 3 };
const lines = new Map();
export function lineColor(t, stands, behind) {
  const theme = themeOf(t),
    key = [stands, behind, theme].join();
  if (!lines.has(key)) {
    const [color] = LIGHTS[stands][theme],
      weak = contrast(color, behind) < CLEAR[theme],
      end = weak ? LINES[theme][stands] : behind,
      far = (one) => (weak ? contrast(one, behind) < CLEAR[theme] : contrast(one, behind) > CLEAR[theme] * 1.1);
    let line = color;
    for (let by = 0; by <= 1 && far(line); by += 0.02) line = mix(color, end, by);
    lines.set(key, line);
  }
  return lines.get(key);
}
// How strong it is along the window: it comes up from the left, is brightest under the light and is gone before the tabs end.
const RISE = [10, 110],
  FALL = [330, 1150];
const soft = (share) => share * share * (3 - 2 * share);
const along = (x) =>
  soft(Math.max(0, Math.min(1, (x - RISE[0]) / (RISE[1] - RISE[0]), (FALL[1] - x) / (FALL[1] - FALL[0]))));
const STEPS = 12,
  CORNER = 64; // It goes out toward a box's round corner, as slowly from one box as it comes in on the next.
// A small box is all corners and has room for few pieces, so it comes up in the first, stays, and goes out in the last.
function shortLine(line, { from, to, x, y, level }) {
  const wide = to - from,
    up = Math.ceil((level + 4) / step()) * step(),
    down = Math.floor((wide - level - 4) / step()) * step(),
    full = part(line, along((from + to) / 2)),
    none = part(line, 0);
  if (down < up) return null; // Zoomed far out, two pieces can't meet in it.
  const piece = (at, end, fill) =>
    div()
      .absolute()
      .top(0)
      .left(at)
      .w(end - at)
      .h(1)
      .child(solid(box(0, 0, end - at, 1, 0), fill));
  return div()
    .absolute()
    .top(y)
    .left(from - x)
    .w(wide)
    .h(1)
    .children([
      piece(0, up, across(none, full, level / up)),
      ...(down > up ? [piece(up, down, across(full, full))] : []),
      piece(down, wide, across(full, none, 0, (wide - level - down) / (wide - down))),
    ]);
}
// Along the top edge of a box that goes from `from` to `to` in the window, drawn in a block that starts at `x`, `y`. `ground` is the color behind the
// light, or before it where the light is seen through `covers` of that.
export function brightLine(t, { from, to, y = 0, x = 0, ground, round = 0, covers = 0 }, stands = lightNow()) {
  if (!stands || to - from < MEET) return null;
  const [color, strong] = LIGHTS[stands][themeOf(t)],
    line = lineColor(t, stands, mix(ground, color, strengthAt(MIDDLE.x, y, strong) * (1 - covers))),
    end = Math.min(to, FALL[1]),
    // It starts where the box's edge is all but level, or it would hang in the air over the bend.
    level = round * 0.7,
    ends = (at) =>
      round ? soft(Math.max(0, Math.min(1, (at - from - level) / CORNER, (to - level - at) / CORNER))) : 1,
    // Corners are finer than the rest, so its steps are closer there.
    stops = [
      ...new Set(
        [
          from,
          ...[1, 2, 3, 4].map((n) => from + n * MEET),
          ...Array.from({ length: STEPS + 1 }, (_, i) => from + ((end - from) * i) / STEPS),
          ...[4, 3, 2, 1].map((n) => to - n * MEET),
        ].map((at) => from + meets(at - from)),
      ),
      end, // Nothing goes on after it.
    ]
      .filter((at, i, all) => (at === end ? i === all.length - 1 : at >= from && at < end))
      .sort((a, b) => a - b);
  if (to - from < 2 * (CORNER + level)) return shortLine(line, { from, to, x, y, level });
  return div()
    .absolute()
    .top(y)
    .left(from - x)
    .w(end - from)
    .h(1)
    .children(
      stops.slice(1).map((next, i) => {
        const at = stops[i],
          wide = next - at;
        return div()
          .absolute()
          .top(0)
          .left(at - from)
          .w(wide)
          .h(1)
          .child(
            solid(
              box(0, 0, wide, 1, 0),
              across(part(line, along(at) * ends(at)), part(line, along(next) * ends(next))),
            ),
          );
      }),
    );
}
