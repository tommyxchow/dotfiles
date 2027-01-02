// The sky over the agents' land on Home. It comes out of the page over the hills, and goes back into it at both sides, so land and sky are one painting
// with no edge, and every word over it or beside it stands on the page itself.
//
// Its pictures are the sidebar's own (draw-sky.mjs), a few times as large. Nothing in a sky is sharp but the stars, which are drawn apart, so it needs
// no picture of its own.

import { div, image } from "gpui-kit";
import { v_virtual_list } from "gpui-base";
import { isDark } from "./shared/look.js";
import { across, at, box, down, paint, pathOf, solid } from "./shared/shapes.js";
import { lightAt, skiesOf } from "./shared/sky.js";
import { GRAY, weatherAt } from "./shared/weather.js";

const UP = 260, // How far over the hills' foot it starts, out of nothing over the first TOP of it, and the same so far in from either side.
  TOP = 170,
  ASIDE = 150,
  UNDER = 26, // It ends beside the meadow's far edge: this far under the hills' foot, and it starts to this far over it. Any lower the ground stands in it.
  ENDS = 84,
  CUT = 0.02, // Its first and last rows are left out: each has a bit of the other in it, which shows as a line.
  WIDER = 7, // How wide its pictures are, in shares of how high.
  // How much of it there is, less by day, where its blue is as bright as a gray word.
  PART = { dark: 1, darkDay: 0.46, light: 0.48 };
const STAR = "#dfe6ff",
  CELL = 2,
  FIELD = { wide: 3000, from: 90, high: 100, many: 56 }, // No higher, or one would be beside a word.
  BRIGHT = [0.14, 0.26, 0.4]; // Fainter than the hills' own, since words are among them.
// From 0 to 1 and the same for each `n`, so what is by chance stays where it is.
export const chance = (n) => {
  const it = Math.sin(n * 12.9898 + 4.1) * 43758.5453;
  return it - Math.floor(it);
};
const cells = (px) => CELL * Math.round(px / CELL);
// Each { x, up, bright }, `up` from the hills' foot, so they stay over the same hill. More of them are low.
const FAR = Array.from({ length: FIELD.many }, (_, i) => ({
  x: cells(chance(i) * FIELD.wide),
  up: cells(FIELD.from + chance(i + 0.3) ** 1.3 * FIELD.high),
  bright: i % BRIGHT.length,
}));
// Each brightness as one shape, kept for as long as the land is as wide.
let shapes = { wide: 0, all: [] };
function starsIn(wide, part) {
  if (shapes.wide !== wide)
    shapes = {
      wide,
      all: BRIGHT.map((_, i) =>
        pathOf(
          FAR.filter((one) => one.bright === i && one.x < wide).map(({ x, up }) => ({
            x,
            y: UP - up,
            w: CELL,
            h: CELL,
          })),
        ),
      ),
    };
  return shapes.all.map((shape, i) => paint(shape, at(STAR, BRIGHT[i] * part)));
}

// `foot()` is how far the foot of the hills is under the page's top edge as it's scrolled now, or null while that can't be told, `left` and
// `wide` are where the land is, and `past` how much room there is past it at the right. It goes as far past the land on the left, or it would stick out there.
export function homeSky(t, { left, wide: land, past, foot, now = Date.now() }) {
  const beyond = Math.min(left, past),
    wide = land + 2 * beyond;
  const dark = isDark(t),
    skies = skiesOf({ sky: dark ? lightAt(now) : { was: "day", next: "day", part: 0 }, dark }),
    night = skies.reduce((most, [file, part]) => (/night/.test(file) ? Math.max(most, part) : most), 0);
  const much = (file) => (dark ? (/day/.test(file) ? PART.darkDay : PART.dark) : PART.light);
  const none = at(t.background, 0),
    // Clouds take the color out of it, and it goes on ending as softly as it does.
    clouds = at(night > 0.5 ? "#1b2230" : dark ? "#59616e" : "#a9b2bb", 0.6 * GRAY[weatherAt(now)]),
    isCloudy = weatherAt(now) !== "clear";
  const sky = (y) => {
    const high = UP + UNDER,
      tall = Math.ceil(Math.max(high / (1 - 2 * CUT), wide / WIDER));
    const melts = (side, left, top, w, h, fill) =>
      div()
        .id(`home-sky-melts-${side}`)
        .absolute()
        .left(left)
        .top(top)
        .w(w)
        .h(h)
        .child(solid(box(0, 0, w, h, 0), fill));
    return (
      div()
        .id("home-sky-piece")
        .absolute()
        .top(y - UP)
        .left(left - beyond)
        .w(wide)
        .h(high)
        .overflow_hidden()
        .children(
          skies.map(([file, part]) =>
            image(`mods/tc-side/${file}`)
              .absolute()
              .top(Math.round(high - tall * (1 - CUT)))
              .left((wide - tall * WIDER) / 2)
              .w(tall * WIDER)
              .h(tall)
              .opacity(part * much(file)),
          ),
        )
        // No star in the rain, so the clouds take the place of something drawn.
        .children(isCloudy ? [solid(box(0, 0, wide, high, 0), clouds)] : [])
        .children(night && weatherAt(now) !== "rain" ? starsIn(wide, night) : [])
        .children([
          melts("top", 0, 0, wide, TOP, down(t.background, none)),
          melts("left", 0, 0, ASIDE, high, across(t.background, none)),
          melts("right", wide - ASIDE, 0, ASIDE, high, across(none, t.background)),
          melts("foot", 0, high - UNDER - ENDS, wide, UNDER + ENDS, down(none, t.background, 0, 0.96)),
        ])
    );
  };
  return div()
    .id("home-sky")
    .absolute()
    .inset_0()
    .overflow_hidden()
    .child(
      // One row in a list of its own: Herdr asks for it on each frame, so it scrolls along without a draw of the page.
      v_virtual_list(
        "home-sky-row",
        1,
        1,
        () => "sky",
        () => {
          const y = foot();
          return [
            div()
              .relative()
              .h(1)
              .children(y !== null && y + UNDER > 0 ? [sky(y)] : []),
          ];
        },
      ).size_full(),
    );
}
