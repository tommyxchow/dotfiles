// The sky over the agents' land on Home, from its hills up to the top of the page. It goes on behind the column beside the land, which scrolls by
// itself, so it's in neither of the two: it's one piece under both, and stays with the land.
//
// Its pictures are the sidebar's own (draw-sky.mjs), many times as large. Nothing in a sky is sharp but the stars, which are drawn apart, so it needs
// no picture of its own.

import { div, image } from "gpui-kit";
import { v_virtual_list } from "gpui-base";
import { isDark } from "./shared/look.js";
import { across, at, box, down, paint, pathOf, solid } from "./shared/shapes.js";
import { HEAD, MELTS } from "./shared/page-edge.js";
import { lightAt, skiesOf } from "./shared/sky.js";

const UNDER = 26, // It ends beside the meadow's far edge: this far under the hills' foot, and it starts to this far over it. Any lower the ground stands in it.
  ENDS = 84,
  OPEN = 190, // How far over the hills' foot no words stand, so there are stars all the way across.
  CUT = 0.02, // Its first and last rows are left out: each has a bit of the other in it, which shows as a line.
  WIDER = 7, // How wide its pictures are, in shares of how high.
  // How much of it there is, less by day, where its blue is as bright as a gray word, and how much less again behind the column beside the land, whose
  // words stand right in it. It gets there over so many px.
  PART = { dark: 1, darkDay: 0.46, light: 0.48 },
  THINS = { dark: 0.5, light: 0.55 },
  SOFT = 260;
const STAR = "#dfe6ff",
  CELL = 2,
  FIELD = { wide: 3000, high: 1400, many: 420 },
  BRIGHT = [0.14, 0.26, 0.4]; // Fainter than the hills' own, since words are among them.
// From 0 to 1 and the same for each `n`, so what is by chance stays where it is.
export const chance = (n) => {
  const it = Math.sin(n * 12.9898 + 4.1) * 43758.5453;
  return it - Math.floor(it);
};
const cells = (px) => CELL * Math.round(px / CELL);
// Each { x, up, bright }, `up` from the hills' foot, so they stay over the same hill however long the page gets. More of them are low.
const FAR = Array.from({ length: FIELD.many }, (_, i) => ({
  x: cells(chance(i) * FIELD.wide),
  up: cells(90 + chance(i + 0.3) ** 1.3 * FIELD.high),
  bright: i % BRIGHT.length,
}));
// Each brightness as one shape, kept for as long as the page is as large.
let shapes = { key: "", all: [] };
function starsIn(width, high, part, words) {
  const key = JSON.stringify([width, high, words]),
    isClear = ({ x, up }) => up < OPEN || !words.some(([from, to]) => x >= from && x <= to);
  if (shapes.key !== key)
    shapes = {
      key,
      all: BRIGHT.map((_, i) =>
        pathOf(
          FAR.filter((one) => one.bright === i && one.x < width && one.up < high && isClear(one)).map(({ x, up }) => ({
            x,
            y: high - up,
            w: CELL,
            h: CELL,
          })),
        ),
      ),
    };
  return shapes.all.map((shape, i) => paint(shape, at(STAR, BRIGHT[i] * part)));
}

// `foot()` is how far the foot of the hills is under the page's top edge as it's scrolled now, or null while that can't be told, and `split` where the
// column beside the land starts. `words` are the columns with words in them, each from and to, where a star would look like a stray dot. While `isLined()` the slim
// line (home-top-line.js) is over the column with the land, and its band goes on here beside it, under the other column's words.
export function homeSky(t, { width, split = null, words = [], foot, isLined = () => false, now = Date.now() }) {
  const dark = isDark(t),
    theme = dark ? "dark" : "light",
    skies = skiesOf({ sky: dark ? lightAt(now) : { was: "day", next: "day", part: 0 }, dark }),
    night = skies.reduce((most, [file, part]) => (/night/.test(file) ? Math.max(most, part) : most), 0);
  const much = (file) => (dark ? (/day/.test(file) ? PART.darkDay : PART.dark) : PART.light);
  const sky = (y) => {
    const high = y + UNDER,
      tall = Math.ceil(Math.max(high / (1 - 2 * CUT), width / WIDER));
    return div()
      .absolute()
      .top(0)
      .left(0)
      .w(width)
      .h(high)
      .overflow_hidden()
      .children(
        skies.map(([file, part]) =>
          image(`mods/tc-side/${file}`)
            .absolute()
            .top(Math.round(high - tall * (1 - CUT)))
            .left((width - tall * WIDER) / 2)
            .w(tall * WIDER)
            .h(tall)
            .opacity(part * much(file)),
        ),
      )
      .children(night ? starsIn(width, y, night, words) : [])
      .children(
        split === null
          ? []
          : [
              div()
                .absolute()
                .top(0)
                .left(split - SOFT / 2)
                .child(
                  solid(
                    box(0, 0, width - split + SOFT / 2, high, 0),
                    across(at(t.background, 0), at(t.background, THINS[theme]), 0, SOFT / (width - split + SOFT / 2)),
                  ),
                ),
            ],
      )
      .child(
        div()
          .absolute()
          .left(0)
          .bottom(0)
          .w(width)
          .h(UNDER + ENDS)
          .child(solid(box(0, 0, width, UNDER + ENDS, 0), down(at(t.background, 0), t.background, 0, 0.96))),
      );
  };
  const band = () => {
    const wide = width - split;
    return div()
      .id("home-sky-band")
      .absolute()
      .top(0)
      .left(split)
      .w(wide)
      .h(HEAD + MELTS)
      .child(div().w(wide).h(HEAD).bg(t.background))
      .child(
        div()
          .w(wide)
          .h(MELTS)
          .child(solid(box(0, 0, wide, MELTS, 0), down(t.background, at(t.background, 0)))),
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
              .children(y !== null && y + UNDER > 0 ? [sky(y), ...(split !== null && isLined() ? [band()] : [])] : []),
          ];
        },
      ).size_full(),
    );
}
