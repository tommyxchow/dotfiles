// The land the agents stand on in Home's part for them (home-hq.js), a small piece of the sidebar's hills: hills far off, the grass in front of them, and
// between those what each step is known by, a plan on a board, a house's frame, a lookout, a gate, crates and a boat on the water. All of it is pictures, made by
// herdr-app/steps-land.mjs and draw-sky.mjs, so none of it is worked out here and none of it moves.

import { div, image, svg } from "gpui-kit";
import { isDark } from "./shared/look.js";
import { HOME_SKY, lightAt, skiesOf } from "./shared/sky.js";

// How large those of the land are, how far apart two rows' pieces of it are, and how far over its foot a mark stands.
export const LAND = { wide: HOME_SKY.width, high: 80 };
// How far down each of the land's pictures starts and how high it is, which is only as much of it as shows (`ROWS` in steps-land.mjs).
export const LAYERS = {
  far: { top: 20, high: 36 },
  near: { top: 28, high: 36 },
  grass: { top: 56, high: 24 },
  edge: { top: 56, high: 8 },
  tufts: { top: 64, high: 16 },
};
const NEXT = 260,
  STANDS = 16,
  FLOATS = 4;
// How large each mark is, in px, and how much of that goes past the air beside whoever stands there. The boat's water is at its place's other end.
export const MARKS = {
  plan: { wide: 24, high: 24, past: 12 },
  build: { wide: 28, high: 26, past: 16 },
  review: { wide: 16, high: 28, past: 8 },
  uat: { wide: 28, high: 24, past: 12 },
  "to-ship": { wide: 24, high: 18, past: 12 },
  shipped: { wide: 62, high: 28, past: 24, isWater: true },
};
export const pastOf = (id) => MARKS[id]?.past ?? 0,
  roomPast = (id) => (MARKS[id]?.isWater ? MARKS[id].past : (MARKS[id]?.wide ?? 0));
// It's always day on a light window. On a dark one it's as dim as the sidebar's hills are there, by day and at night. From the back to the front.
const COLORS = {
  light: { far: "#dbe1da", near: "#c8d4c4", grass: "#a3bd6d", edge: "#c6d893", tufts: "#86a457" },
  dim: { far: "#242c24", near: "#33432f", grass: "#647a43", edge: "#7c9355", tufts: "#4c6134" },
  dark: { far: "#1a2229", near: "#1f2b38", grass: "#2c4236", edge: "#46614c", tufts: "#22342b" },
};

// One piece as wide as the card for each of `rows`, with its foot and whether anyone stands there.
// `steps` are { id, x, w, row } for each step's place, in the card's px.
export function land(t, rows, steps, room, now = Date.now()) {
  const dark = isDark(t),
    light = dark ? "dark" : "light",
    sky = dark ? lightAt(now) : { is: "day", was: "day", next: "day", part: 0 },
    pictures = skiesOf({ sky, dark }),
    colors = COLORS[dark && sky.is !== "night" ? "dim" : light];
  return rows.map(({ foot, occupied }, i) => {
    const left = -(i * NEXT) % (LAND.wide - room);
    // Each is one color laid over the last, as a picture of them all has a dark line where it ends in the open.
    const layer = ([name, color]) =>
      svg(`mods/tc-docs/steps-${name}.svg`)
        .absolute()
        .left(left)
        // Two cells lower at the back leaves sky between the titles and the ridge without moving anyone.
        .top(LAYERS[name].top + (occupied && name === "far" ? 4 : 0))
        .w(LAND.wide)
        .h(LAYERS[name].high)
        .text_color(color);
    const [far, near, ...front] = Object.entries(colors).map(layer),
      marks = steps.filter(({ id, row }) => MARKS[id] && row === i),
      mark = ({ id, x, w }) => {
        const { wide, high, isWater } = MARKS[id];
        return image(`mods/tc-docs/steps-${id}-${light}.svg`)
          .absolute()
          .left(isWater ? x + w - wide : x)
          .bottom(isWater ? FLOATS : STANDS)
          .w(wide)
          .h(high);
      };
    return div()
      .id(`crew-land-${i}`)
      .absolute()
      .left(0)
      .top(foot - LAND.high)
      .w(room)
      .h(LAND.high)
      .overflow_hidden()
      .when(occupied, (el) =>
        el.children(
          pictures.map(([file, opacity]) =>
            image(`mods/tc-docs/${file}`)
              .absolute()
              .left(Math.floor((room - HOME_SKY.width) / 2))
              .top(0)
              .w(HOME_SKY.width)
              .h(HOME_SKY.height)
              .opacity(opacity),
          ),
        ),
      )
      .children([
        ...[far, near],
        ...marks.filter(({ id }) => !MARKS[id].isWater).map(mark),
        ...front,
        ...marks.filter(({ id }) => MARKS[id].isWater).map(mark),
      ]);
  });
}
