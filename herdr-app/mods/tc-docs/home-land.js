// The land the agents stand in on Home (home-agents.js): one landscape with the light, the colors and the blocks of the sidebar's hills, and no box around it. Each
// row of steps is a ridge of its own with the names on the ground under it, and what's far off, the sky, the firs and the water, is behind the first. It comes
// out of the page at its top and its sides and goes back into it at its foot. Between the agents is what each step is known by: a plan on a board, a house's
// frame, a lookout, a gate, crates and a boat on the water. All of it is pictures, made by herdr-app/land-pictures.mjs, steps-land.mjs and draw-sky.mjs, so
// none of it is worked out here and none of it moves.

import { div, image } from "gpui-kit";
import { isDark } from "./shared/look.js";
import { across, at, box, down, solid } from "./shared/shapes.js";
import { waterOf } from "./shared/animals.js";
import { LAND_PICTURES, PONDS, landsOf, lightAt } from "./shared/sky.js";

const { wide: WIDE, view: VIEW, ridge: RIDGE, city: CITY } = LAND_PICTURES,
  CELL = 2;
// How far it goes past the column at either side, where it's on its way into the page.
export const PAST = 36;
const OVER = 28, // The same at its top, where there's no room for the whole sky.
  UNDER = 20, // The most of it that goes on under the card, before what's next on the page.
  SIDE = 72, // And how far that goes on over the column at either side, under whoever stands there.
  NEXT = 260, // Each row has another part of the ridge.
  SHADE = 28, // How wide the shadow under one is.
  STANDS = 16, // How far over a row's foot a mark stands, and the boat's water.
  FLOATS = 10;
// How large each mark is, in px, and how much of that goes past the air beside whoever stands there. The boat's water is at its place's other end.
export const MARKS = {
  plan: { wide: 24, high: 24, past: 12 },
  build: { wide: 28, high: 26, past: 16 },
  review: { wide: 16, high: 28, past: 8 },
  uat: { wide: 28, high: 24, past: 12 },
  "to-ship": { wide: 24, high: 18, past: 12 },
  shipped: { wide: 20, high: 16, past: 24, isWater: true },
};
export const pastOf = (id) => MARKS[id]?.past ?? 0,
  roomPast = (id) => (MARKS[id]?.isWater ? MARKS[id].past : (MARKS[id]?.wide ?? 0));
export const POND = CELL * PONDS.swims.wide; // How wide the boat's is.
// The lights whose pictures show, and how much of each. It's always day on a light window.
const lightsOf = (t, now) => /** @type {[string, number][]} */ (isDark(t) ? landsOf(lightAt(now)) : [["light", 1]]);
// One pond, by the middle and the feet of whoever it's for.
const pond = (lights, which, { x, feet }) => {
  const { wide, right, up, down } = PONDS[which];
  return lights.map(([light, part]) =>
    image(`mods/tc-docs/pond-${which}-${light}.png`)
      .absolute()
      .left(x + CELL * right - (CELL * wide) / 2)
      .top(feet - CELL * up)
      .w(CELL * wide)
      .h(CELL * (up + down))
      .opacity(part),
  );
};
// The ponds of `all` who live in the water or beside it, as what goes `under` everybody and what goes `over` them. Each is { animal, x, feet }: its middle, and
// where its drawing ends.
export function ponds(t, all, now = Date.now()) {
  const lights = lightsOf(t, now);
  return {
    under: all.flatMap((one) => pond(lights, waterOf(one.animal), one)),
    over: all.filter(({ animal }) => waterOf(animal) === "swims").flatMap((one) => pond(lights, "over", one)),
  };
}
// Where the light moves on each pond, from its middle and its feet: over water nobody is in.
export const GLINTS = { swims: { x: 18, down: 3 }, shore: { x: 32, down: 3 } };
// Whether what ends at `x` in the first row is over San Francisco, whose lights are too much to read a word on.
export const isOverCity = (x, room, past = PAST) => x > room + past - CELL * CITY;
// The landscape in a card `room` px wide, `past` px wider at each side and `tall` high. `rows` are { foot } for each row, how far down the card its ridge's foot is.
// `steps` are { id, x, w, row } for each step's place, in the card's px, and `shades` { x, feet } of whoever stands on it. It has `sides` where the page
// goes on beside it, and in a narrow pane it goes from one edge to the other.
export function land(t, rows, steps, { room, tall, shades = [], sides = true, past = PAST, now = Date.now() }) {
  const dark = isDark(t),
    lights = lightsOf(t, now),
    wide = room + 2 * past,
    first = rows[0].foot;
  const drawn = (name, shift, top, { up, down = 0 }) =>
    lights.map(([light, part]) =>
      image(`mods/tc-docs/land-${name}-${light}.png`)
        .absolute()
        .left(wide - WIDE + shift)
        .top(top)
        .w(WIDE)
        .h(CELL * (up + down))
        .opacity(part),
    );
  const mark = ({ id, x, w }, foot) => {
    const { wide, high, isWater } = MARKS[id],
      middle = x + w - POND / 2;
    return [
      ...(isWater ? pond(lights, "swims", { x: middle, feet: foot - FLOATS }) : []),
      image(`mods/tc-docs/steps-${id}-${dark ? "dark" : "light"}.svg`)
        .absolute()
        .left(isWater ? middle - wide / 2 : x)
        .top(foot - (isWater ? FLOATS : STANDS) - high)
        .w(wide)
        .h(high),
    ];
  };
  const piece = (id, top, high) => div().id(id).absolute().left(-past).top(top).w(wide).h(high).overflow_hidden();
  const over = first - CELL * VIEW.up, // How much of the sky there's no room for.
    clear = at(t.background, 0),
    ends = Math.min(rows.at(-1).foot + CELL * RIDGE.down, tall + UNDER);
  return [
    // It's behind the first ridge, and ends before the ground there is see-through.
    piece("crew-view", 0, first - STANDS).children(drawn("view", 0, over, VIEW)),
    ...(over < 0
      ? [piece("crew-view-top", 0, OVER).child(solid(box(0, 0, wide, OVER, 0), down(t.background, clear)))]
      : []),
    ...rows.map(({ foot }, i) => {
      const top = foot - CELL * RIDGE.up;
      return piece(`crew-land-${i}`, top, Math.min(CELL * (RIDGE.up + RIDGE.down), ends - top)).children(
        drawn("ridge", (i * NEXT) % Math.max(1, WIDE - wide), 0, RIDGE),
      );
    }),
    // The picture ends by itself, but under a row with only names it has less room for that.
    piece("crew-land-end", ends - 2 * UNDER, 2 * UNDER).child(
      solid(box(0, 0, wide, 2 * UNDER, 0), down(clear, t.background)),
    ),
    ...(sides
      ? [
          // A pixel past the land at each side, or rounding can leave a line of it uncovered.
          { left: -past - 1, fill: across(t.background, clear) },
          { left: room - SIDE, fill: across(clear, t.background) },
        ]
      : []
    ).map(({ left, fill }, i) =>
      div()
        .id(`crew-land-side-${i}`)
        .absolute()
        .left(left)
        .top(0)
        .w(past + SIDE + 1)
        .h(ends)
        .child(solid(box(0, 0, past + SIDE + 1, ends, 0), fill)),
    ),
    ...shades.map(({ x, feet }) =>
      div()
        .absolute()
        .left(x - SHADE / 2)
        .top(feet - CELL)
        .w(SHADE)
        .h(2 * CELL)
        .rounded(CELL)
        .bg(dark ? "#00000066" : "#2f4a1c40"),
    ),
    ...steps.filter(({ id }) => MARKS[id]).flatMap((step) => mark(step, rows[step.row].foot)),
  ];
}
