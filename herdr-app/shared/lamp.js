// The light over Home, Docs and the Inbox: one wave of green from the check, as the last thing that waited on you is dealt with. It goes out
// over the page and is over in under two seconds. At any other time there's no light: what needs you has its own red (glow.js), and a page
// with nothing waiting is only a page. Tommy found the lamp that stood there before, red or green all day, random (12/24).
//
// Herdr has no shaders, so the wave is soft rings, each wider than the last and lit a moment after it, which the eye takes for one that
// grows. Each is filled a little inside, or they'd read as a target. They're full-color pictures (wave-near-dark.svg and its like), since Herdr makes those once, small, and stretches them. A
// one-color `svg` is made anew at each size, and the big ones held the window still for 430ms the first time. So their colors are in
// the files, and lamp.test.mjs checks them against the themes. Herdr plays all of it from two draws, as in finish.js, and nothing is drawn again at its end.

import { View, div, image, svg } from "gpui-kit";
import { theme } from "herdr";
import { dress, isDark, mix } from "./look.js";
import { NEXT, isStill } from "./motion.js";
import { at as part, box, down, solid } from "./shapes.js";
import { hear, tell, told, wake } from "./tell.js";

// The color of a small mark that says whether something waits on you. Words in red take t.needs_words, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.needs : t.finished);

// Each ring: how far from the check it's brightest, when it's lit, and how bright. They thin out as they widen, as light does.
const RINGS = [
  { far: 60, starts: 30, bright: 0.36 },
  { far: 115, starts: 100, bright: 0.32 },
  { far: 185, starts: 180, bright: 0.27 },
  { far: 275, starts: 275, bright: 0.22 },
  { far: 385, starts: 385, bright: 0.17 },
  { far: 520, starts: 510, bright: 0.12 },
];
const PEAK = 0.56, // Where in its picture a ring is brightest, as a part of its radius.
  SPARK = { size: 64, bright: 0.85, starts: 0, rises: 80 }, // The check itself lights up first, and sends the rest off.
  HEART = { size: 170, bright: 0.42, starts: 30 }, // The glow around it, there until the last ring has left, so the check is never the darkest spot.
  RISES = 200,
  FADES = 520;
// How many of them go out: a single thing dealt with is a short one around the headline, and from three on it crosses the page.
const REACH = [3, 5, RINGS.length];
export const ringsOf = (many = 1) => REACH[Math.min(REACH.length, Math.max(1, many)) - 1];
export const PLAYS = RINGS.at(-1).starts + RISES + FADES;

// Lit and then out, from one change: the box around it fades out after what's in it has faded in.
// `phase` is "before", "after", or "lit" for one that's held up to be looked at, as on the board.
const lit = (id, phase, { starts, wait, rises = RISES, goes = starts + rises }, what) =>
  div()
    .id(`${id}-out`)
    .absolute()
    .inset_0()
    .opacity(phase === "after" ? 0 : 1)
    .transition("opacity", { duration: FADES, delay: wait + goes, easing: "ease-out" })
    .child(
      div()
        .id(`${id}-in`)
        .absolute()
        .inset_0()
        .opacity(phase === "before" ? 0 : 1)
        .transition("opacity", { duration: rises, delay: wait + starts, easing: "ease-out" })
        .child(what),
    );
const placed = (el, size, x, y) =>
  el
    .absolute()
    .left(Math.round(x - size / 2))
    .top(Math.round(y - size / 2))
    .size(size);
// The same color, as light has it. On cream the theme's own green is darker than the page, so thinned out it's a gray stain and not a light.
const PALE = 1.6;
const asLight = (color) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.min(255, Math.round(parseInt(color.slice(i, i + 2), 16) * PALE))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
// The color of the rings near the check and far from it, as their pictures have it.
export const ringColor = (t, isFar) => {
  const [green, teal] = [t.finished, t.decided].map(isDark(t) ? (color) => color : asLight);
  return mix(green, teal, isFar ? 1 / 2 : 1 / 8);
};
const NEAR = 3; // How many are near.
const ON_CREAM = 0.7; // How much of it a light page takes, where the same amount is a stripe of lime.
// `x` and `y` are the check's middle, `many` how many things were dealt with, and `wait` how long until it starts.
export function wave(t, id, { x, y, many }, phase, wait = 0) {
  const rings = phase !== "lit" && isStill() ? 0 : ringsOf(many),
    much = isDark(t) ? 1 : ON_CREAM,
    goes = RINGS[Math.max(0, rings - 1)].starts + RISES,
    glow = ({ size, bright }) =>
      placed(svg("mods/tc-side/bead.svg").text_color(part(ringColor(t, false), bright * much)), size, x, y);
  return [
    lit(`${id}-heart`, phase, { starts: HEART.starts, goes, wait }, glow(HEART)),
    lit(`${id}-spark`, phase, { ...SPARK, wait }, glow(SPARK)),
    ...RINGS.slice(0, rings).map(({ far, starts, bright }, i) => {
      const ring = image(`mods/tc-docs/wave-${i < NEAR ? "near" : "far"}-${isDark(t) ? "dark" : "light"}.svg`);
      return lit(
        `${id}-ring-${i}`,
        phase,
        { starts, wait },
        placed(ring.opacity(bright * much), Math.round((2 * far) / PEAK), x, y),
      );
    }),
  ];
}

// One view's wave. `draw` it on every draw, with what's said of the last one, { at, x, y, many }, and the view's own `cx`.
export const LEADS = 300; // How long after it's dealt with its wave starts, which is time for each page to hear of it, so all of them start as one.
const LATE = 1500; // A busy computer draws a page that much later, and its wave starts then. One nobody drew by then never plays as you come back.
export class Plays {
  constructor() {
    this.one = null;
  }
  draw(t, id, said, cx, now = Date.now()) {
    if (!said) return [];
    if (this.one?.at !== said.at) {
      if (now > said.at + LATE) return [];
      const one = (this.one = { at: said.at, starts: Math.max(said.at, now), phase: "before" });
      cx.timer.after(NEXT, (cx) => {
        one.phase = "after";
        one.starts = Math.max(one.starts, Date.now()); // The lights go on from this draw, however late it is.
        cx.notify();
      });
    }
    const { starts, phase } = this.one;
    // Pieces of its own each time: Herdr only moves what it drew before, so with the last one's, which have gone out, nothing would come.
    return now > starts + PLAYS ? [] : wave(t, `${id}-${said.at}`, said, phase, Math.max(0, starts - now));
  }
}

// ---- over a page and the row over it

// They're two mods' views (page-bar.js), so each draws its own part of the one wave, in a view of its own that nothing else is in: the page
// around it isn't drawn for it. The page says where and when, far enough ahead that a slow draw is there in time, and both wait for that.
export const HEAD = 32; // How tall that row is.
const AHEAD = 120;
const WAVE = "tc.docs.wave";
// Kept for each pane, since two pages can be side by side, and only while it can still be drawn.
export function sayWave(pane, from, now = Date.now()) {
  const others = Object.entries(told(WAVE) ?? {}).filter(([, { at }]) => now < at + LATE + PLAYS);
  tell(WAVE, { ...Object.fromEntries(others), [pane]: { ...from, at: Math.max(from.at ?? 0, now + AHEAD) } });
  wake(WAVE);
}
// `own` is { pane(), down }: which pane it's over, and how far under this view's top the page starts.
export class Wave extends View {
  init({ own }, cx) {
    this.own = own;
    this.plays = new Plays();
    hear(this, cx, [WAVE], (cx) => cx.notify());
  }
  render(cx) {
    const said = told(WAVE)?.[this.own.pane()],
      box = div().absolute().inset_0().overflow_hidden();
    if (!said) return box;
    return box.children(this.plays.draw(dress(theme()), "wave", { ...said, y: said.y + this.own.down }, cx));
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
