// The land the agents stand in on Home (home-agents.js): one landscape with the light, the colors and the blocks of the sidebar's hills. Each row of steps
// is a ridge of its own with the names on the ground under it, and what's far off, the sky, the firs and the water, is behind the first. The ground is solid
// from one ridge to the next, and ends on the column's own edges with a card's corners at its foot. Only the sky goes into the page, at its top.
// Between the agents is what each step is known by: a plan on a board, a house's frame, a lookout, a gate, crates and a boat on the water. All of it is
// pictures, made by herdr-app/land-pictures.mjs, steps-land.mjs and draw-sky.mjs, so none of it is worked out here and none of it moves.

import { div, image } from "gpui-kit";
import { isDark, lookOf } from "./shared/look.js";
import { at, box, down, footTips, solid } from "./shared/shapes.js";
import { waterOf } from "./shared/animals.js";
import { LAND_PICTURES, PONDS, landsOf, lightAt } from "./shared/sky.js";

const { wide: WIDE, view: VIEW, ridge: RIDGE, city: CITY } = LAND_PICTURES,
  CELL = 2;
const SOFT = 28, // How far down the sky comes out of the page where a short one has no room for all of it.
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
  shipped: { wide: 20, high: 16, past: 40, isWater: true },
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
export const isOverCity = (x, room) => x > room - CELL * CITY;
// The landscape `room` px wide and `tall` high. `rows` are { foot } for each row, how far down its ridge's foot is.
// With `open` the sky is the page's (home-sky.js), and not its own. `steps` are { id, x, w, row } for each step's place, and `shades` { x, feet } of whoever stands on it.
export function land(t, rows, steps, { room, tall, shades = [], open = false, now = Date.now() }) {
  const dark = isDark(t),
    lights = lightsOf(t, now),
    first = rows[0].foot;
  const drawn = (name, shift, top, { up, down = 0 }) =>
    lights.map(([light, part]) =>
      image(`mods/tc-docs/land-${name}-${light}.png`)
        .absolute()
        .left(room - WIDE + shift)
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
  const piece = (id, top, high) => div().id(id).absolute().left(0).top(top).w(room).h(high).overflow_hidden();
  const over = first - CELL * VIEW.up;
  return [
    // It's behind the first ridge, and ends before the ground there is see-through.
    piece("crew-view", 0, first - STANDS).children(drawn(open ? "hills" : "view", 0, over, VIEW)),
    ...(over < 0 && !open
      ? [
          piece("crew-view-top", 0, SOFT).child(
            solid(box(0, 0, room, SOFT, 0), down(t.background, at(t.background, 0))),
          ),
        ]
      : []),
    ...rows.map(({ foot }, i) => {
      const top = foot - CELL * RIDGE.up;
      return piece(`crew-land-${i}`, top, Math.min(CELL * (RIDGE.up + RIDGE.down), tall - top)).children(
        drawn("ridge", (i * NEXT) % Math.max(1, WIDE - room), 0, RIDGE),
      );
    }),
    ...footTips(lookOf(t).box, t.background),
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
