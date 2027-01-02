// The land the agents stand in on Home (home-agents.js): one open meadow with the light, the colors and the blocks of the sidebar's hills. It has one horizon, with the
// hills, the bay and the city behind it, and comes toward you under every row of steps, sunlit far off and in the shade under the names. At both sides and at its foot it
// thins out, and on Home the hills and the city go into the sky there, which ends softly a little way past them.
// Between the agents is what each step is known by: a plan on a board, a house's frame, a lookout, a gate, crates and a boat on the water. Trees, stones and poppies
// stand where there's room for them (`growsAt`). All of it is pictures, made by herdr-app/land-pictures.mjs, steps-land.mjs and draw-sky.mjs, and none of it moves.

import { div, image } from "gpui-kit";
import { isDark } from "./shared/look.js";
import { at, box, down, paint, pathOf, solid } from "./shared/shapes.js";
import { waterOf } from "./shared/animals.js";
import { chance } from "./home-sky.js";
import { GROWS, LAND_PICTURES, PONDS, farIn, landsOf, lightAt, meadowEdge, pathAt } from "./shared/sky.js";

const { wide: WIDE, view: VIEW, meadow: MEADOW } = LAND_PICTURES,
  CELL = 2;
const SOFT = 28, // How far down the sky comes out of the page where a short one has no room for all of it.
  SOLID = 10, // How far over the first row's foot the meadow is solid all along.
  SIDES = CELL * MEADOW.ends, // How far from its ends the land thins out.
  FOOT = CELL * 46, // And how far over its foot: further, since a line across the page shows more than one down it.
  STRIP = 8, // And how wide each strip of the hills is there.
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
// Where a step's mark is, its water with it: { x, w, h }, and how far its top is `up` over the row's foot. `x` and `w` are the step's own.
export function markIn({ id, x, w }) {
  const { wide, high, isWater } = MARKS[id];
  return isWater
    ? { x: x + w - POND, w: POND, h: FLOATS + high + 2 * CELL, up: FLOATS + high }
    : { x, w: wide, h: high, up: STANDS + high };
}
// The lights whose pictures show, and how much of each. It's always day on a light window.
const lightsOf = (t, now) => /** @type {[string, number][]} */ (isDark(t) ? landsOf(lightAt(now)) : [["light", 1]]);
// One pond, by the middle and the feet of whoever it's for. It's on whole pixels, or a picture is blurred and has a faint line at its side.
const pond = (lights, which, { x, feet, isLeft = false }) => {
  const { wide, right, up, down } = PONDS[which];
  return lights.map(([light, part]) =>
    image(`mods/tc-docs/pond-${which}${isLeft ? "-left" : ""}-${light}.png`)
      .absolute()
      .left(Math.round(x + CELL * right - (CELL * wide) / 2))
      .top(Math.round(feet - CELL * up))
      .w(CELL * wide)
      .h(CELL * (up + down))
      .opacity(part),
  );
};
// Whose pond is the other way round, or several beside each other are one stamp. The boat's is too, whose right end is where the grass ends.
const REEDS_LEFT = new Set(["whale", "octopus"]);
// The ponds of `whoever` lives in the water or beside it, as what goes `under` everybody and what goes `over` them. Each is { key, animal, x, feet }: whose it
// is, its middle, and where its drawing ends. They go along with who they're for, at the same `pace`, or a pond lay empty at the end of its animal's walk.
export function ponds(t, whoever, { now = Date.now(), pace = null } = {}) {
  const lights = lightsOf(t, now),
    all = whoever.map((one) => ({ ...one, isLeft: REEDS_LEFT.has(one.animal) })),
    goes = (which, one) =>
      pond(lights, which, one).map((el, i) =>
        pace ? el.id(`pond-${which}-${one.key}-${lights[i][0]}`).transition("left", pace).transition("top", pace) : el,
      );
  return {
    under: all.flatMap((one) => goes(waterOf(one.animal), one)),
    over: all.filter(({ animal }) => waterOf(animal) === "swims").flatMap((one) => goes("over", one)),
  };
}
// Where something grows on the meadow, as { kind, x, top, w, h }: one in each patch of it where no box of `taken` is, and none stands on the path, though a crown may hide
// where it bends further off. Each is by its patch alone,
// counted from the right end and the first row's foot, so somebody who comes takes away what stood there and moves nothing else.
const PATCH = { wide: 168, high: 84 };
/** @type {[string, number][]} */
const KINDS = [
  ["oak", 0.3],
  ["young", 0.46],
  ["stones", 0.7],
  ["poppies", 1],
];
const AIR = 6; // Around each.
const touches = (one, box, air = AIR) =>
  one.x - air < box.x + box.w &&
  box.x < one.x + one.w + air &&
  one.top - air < box.y + box.h &&
  box.y < one.top + one.h + air;
// Where `kind` would stand in that patch, or null where it can't: over an edge, on the path, or an oak so far off.
function placeIn({ down, along }, kind, { first, room, tall }) {
  const n = 61 * down + along,
    [wide, high] = GROWS[kind],
    [w, h] = [CELL * wide, CELL * high],
    x = CELL * Math.round((room - (along + 0.15 + 0.7 * chance(3 * n + 1)) * PATCH.wide - w / 2) / CELL),
    foot = CELL * Math.round(((down + 0.1 + 0.8 * chance(3 * n + 2)) * PATCH.high) / CELL),
    off = Math.abs((room - x - w / 2) / CELL - pathAt(foot / CELL + MEADOW.up / 2));
  if (!down && kind === "oak") return null;
  if (x < SIDES / 2 || x + w > room - SIDES / 2 || first + foot > tall - FOOT / 2) return null;
  return off < wide / 2 + 3 + 6 * farIn(foot / CELL) ? null : { kind, x, top: first + foot - h, w, h };
}
export function growsAt({ first, room, tall, taken }) {
  const where = { first, room, tall },
    patches = [];
  for (let down = 0; down * PATCH.high < tall - first; down++)
    for (let along = 0; (along + 0.5) * PATCH.wide < room; along++) {
      const by = chance(3 * (61 * down + along)),
        kinds = KINDS.slice(KINDS.findIndex(([, until]) => by < until)).map(([kind]) => kind);
      patches.push({ down, along, all: kinds.map((kind) => placeIn({ down, along }, kind, where)).filter(Boolean) });
    }
  // What a patch has first is there by its patch alone, so what keeps clear of it does so whoever stands there.
  const firsts = patches.flatMap(({ all }) => all.slice(0, 1)).map((one) => ({ ...one, y: one.top }));
  return patches.flatMap(({ all }) => {
    const its = all.find(
      (one) =>
        !taken.some((box) => touches(one, box)) &&
        !firsts.some((other) => other.h > one.h && touches(one, other, 2 * AIR)),
    );
    return its ? [its] : [];
  });
}
// Where the path shows, as { top, high, part }: the stretches where nobody stands and no word is, long enough to be one and not a smear, and each gone into the
// grass at an end that isn't the land's own.
const BAND = 12,
  LEAST = 8, // How many of those make a stretch.
  ENDS = [0.3, 0.65];
export function pathIn({ first, room, tall, taken }) {
  const count = Math.ceil((tall - first) / BAND),
    isFree = (i) => {
      const down = (i * BAND) / CELL,
        middle = room - CELL * pathAt(down + MEADOW.up / 2),
        half = CELL * (1.5 + 6 * farIn(down)) + 2 * AIR;
      return !taken.some((box) => touches({ x: middle - half, w: 2 * half, top: first + i * BAND, h: BAND }, box, 0));
    },
    all = [];
  for (let from = 0; from < count;) {
    let to = from;
    while (to < count && isFree(to)) to++;
    if (to - from >= LEAST) {
      const into = from ? ENDS : [],
        out = to < count ? [...ENDS].reverse() : [],
        put = (i, n, part) => all.push({ top: first + i * BAND, high: n * BAND, part });
      into.forEach((part, i) => put(from + i, 1, part));
      put(from + into.length, to - from - into.length - out.length, 1);
      out.forEach((part, i) => put(to - out.length + i, 1, part));
    }
    from = to + 1;
  }
  return all;
}
let last = { key: "", all: [], path: [] }; // It's the same from draw to draw until somebody comes or goes.
export function grows(t, where, now = Date.now()) {
  const lights = lightsOf(t, now),
    key = JSON.stringify(where);
  if (last.key !== key) last = { key, all: growsAt(where), path: pathIn(where) };
  const { room, tall, first } = where,
    path = last.path.flatMap(({ top, high, part }) =>
      groundsOf(first, Math.min(tall, top + high), top).map((ground) =>
        div()
          .absolute()
          .left(0)
          .top(ground.top)
          .w(room)
          .h(ground.high)
          .overflow_hidden()
          .opacity(part)
          .children(drawnIn(lights, room, "path", ground.from, MEADOW_TALL)),
      ),
    );
  return [
    ...path,
    ...last.all.flatMap(({ kind, x, top, w, h }) =>
      lights.map(([light, part]) =>
        image(`mods/tc-docs/grows-${kind}-${light}.png`).absolute().left(x).top(top).w(w).h(h).opacity(part),
      ),
    ),
  ];
}
// The land thins out toward its foot too, and into the page under it: the page's own color over the grass, in strokes like the grass's, each a little sooner or later than the
// next, and further up in some places than in others, in slow waves. So it's no picture, and right on every theme and at every hour. In so many shades, each one shape.
const SHADES = 6;
const waveAt = (x) => 0.5 + 0.3 * Math.sin(x / 31) + 0.2 * Math.sin(x / 13 + 2); // From 0 to 1, by squares across.
let strokes = null;
export function strokesOf() {
  const rows = FOOT / CELL,
    all = Array.from({ length: SHADES }, () => []);
  for (let j = 0; j < rows; j++)
    for (let x = -Math.floor(12 * chance(j + 0.7)), n = 0; x < WIDE / CELL; n++) {
      const long = 5 + Math.floor(9 * chance(97 * j + n)),
        sooner = 0.45 + 0.3 * chance(89 * j + n + 0.4) + 0.25 * waveAt(x + long / 2),
        part = Math.min(1, (rows - j - 0.5) / ((rows - 1) * sooner)),
        shade = Math.round(SHADES * (1 - part * part * (3 - 2 * part)));
      const beside = shade && all[shade - 1].at(-1);
      // One beside another in its shade is the same shape, or there'd be over twice as many.
      if (beside && beside.y === CELL * j && beside.x + beside.w === CELL * x) beside.w += CELL * long;
      else if (shade) all[shade - 1].push({ x: CELL * x, y: CELL * j, w: CELL * long, h: CELL });
      x += long;
    }
  return all;
}
// `rows` keeps it as a view of its own, for a part that's drawn for its agents: that many strokes took 8 of its 19 ms each time (2027-01-02).
export function landsFoot(t, rows = null) {
  const box = div().id("crew-foot").absolute().left(0).bottom(0).w_full().h(FOOT).overflow_hidden(),
    draw = () => {
      strokes ??= strokesOf().map((all) => pathOf(all));
      return div()
        .relative()
        .size_full()
        .children(strokes.map((shape, i) => paint(shape, at(t.background, (i + 1) / SHADES))));
    };
  return rows ? rows.part(t, "crew-foot", draw, box, { look: "foot" }) : box.child(draw()); // Its look has the theme's colors.
}
const MEADOW_TALL = CELL * (MEADOW.up + MEADOW.deep + MEADOW.again);
// A picture of the land as wide as they all are, `top` px down in what it's in.
const drawnIn = (lights, room, name, top, tall) =>
  lights.map(([light, part]) =>
    image(`mods/tc-docs/land-${name}-${light}.png`)
      .absolute()
      .left(room - WIDE)
      .top(top)
      .w(WIDE)
      .h(tall)
      .opacity(part),
  );
// The meadow from `from` down to `tall`, as { top, high, from } of each piece: its picture once, and then its last part for as long as there's land. A piece's own
// `from` is where the picture starts in it.
function groundsOf(first, tall, from = -Infinity) {
  const again = CELL * MEADOW.again,
    all = [];
  for (let n = 0, top = first - CELL * MEADOW.up; top < tall; n++) {
    const until = n ? top + again : top + MEADOW_TALL,
      start = Math.max(top, from);
    if (until > start)
      all.push({ top: start, high: Math.min(until, tall) - start, from: (n ? again - MEADOW_TALL : 0) + top - start });
    top = until;
  }
  return all;
}
// The hills `room` px wide, as strips beside one another, the first and last ones with less of the picture in them.
// Each begins a pixel under the picture's top edge, where nothing is drawn: a Mac, which draws it at twice the size, can blend a row of the picture beside it in the
// graphics card's memory into that edge, and a hairline lay across the light sky (2027-01-02).
function hillsIn(lights, room, top, high) {
  const from = Math.max(0, top + 1),
    count = SIDES / STRIP,
    strip = (left, w, part) =>
      div()
        .absolute()
        .left(left)
        .top(from)
        .w(w)
        .h(high - from)
        .overflow_hidden()
        .opacity(part)
        .children(drawnIn(lights, room - left, "hills", top - from, CELL * VIEW.up)),
    parts = Array.from({ length: count }, (_, i) => {
      const part = (i + 0.5) / count;
      return part * part * (3 - 2 * part);
    });
  return [
    ...parts.map((part, i) => strip(STRIP * i, STRIP, part)),
    strip(SIDES, room - 2 * SIDES, 1),
    ...parts.toReversed().map((part, i) => strip(room - SIDES + STRIP * i, STRIP, part)),
  ];
}
// The landscape `room` px wide and `tall` high. `rows` are { foot } for each row, how far down its feet stand.
// With `open` the sky is drawn behind it by the page (home-sky.js), past its own sides. `steps` are { id, x, w, row } for each step's place, and `shades` { key, x, feet }
// of whoever stands on it, which go along with them at their `pace`.
export function land(t, rows, steps, { room, tall, shades = [], pace = null, open = false, now = Date.now() }) {
  const dark = isDark(t),
    lights = lightsOf(t, now),
    first = rows[0].foot;
  const mark = (step, foot) => {
    const { id, x, w } = step,
      { wide, high, isWater } = MARKS[id],
      middle = x + w - POND / 2;
    return [
      ...(isWater ? pond(lights, "swims", { x: middle, feet: foot - FLOATS, isLeft: true }) : []),
      image(`mods/tc-docs/steps-${id}-${dark ? "dark" : "light"}.svg`)
        .absolute()
        .left(isWater ? middle - wide / 2 : x)
        .top(foot - (isWater ? FLOATS : STANDS) - high)
        .w(wide)
        .h(high),
    ];
  };
  const piece = (id, top, high) => div().id(id).absolute().left(0).top(top).w(room).h(high).overflow_hidden();
  const over = first - CELL * VIEW.up,
    // How far down its picture the left end starts: no higher than the land it goes over, which in a narrow pane is the shore.
    shore = CELL * (MEADOW.up - Math.round(meadowEdge((room - SIDES) / CELL - 8)));
  return [
    // It's behind the meadow, and ends before the ground there is see-through.
    piece("crew-view", 0, first - SOLID).children(
      open ? hillsIn(lights, room, over, first - SOLID) : drawnIn(lights, room, "view", over, CELL * VIEW.up),
    ),
    ...(over < 0 && !open
      ? [
          piece("crew-view-top", 0, SOFT).child(
            solid(box(0, 0, room, SOFT, 0), down(t.background, at(t.background, 0))),
          ),
        ]
      : []),
    // Herdr rounds where a box starts and how tall it is each on its own, so one that ends on the foot can end a pixel under it. This one is the foot itself.
    div()
      .absolute()
      .inset_0()
      .overflow_hidden()
      .children(
        groundsOf(first, tall).map(({ top, high, from }, i) =>
          piece(`crew-land-${i}`, top, high).children([
            div()
              .absolute()
              .left(SIDES)
              .top(0)
              .w(room - SIDES)
              .h(high)
              .overflow_hidden()
              .children(drawnIn(lights, room - SIDES, "meadow", from, MEADOW_TALL)),
            div()
              .absolute()
              .left(0)
              .top(Math.max(0, from + shore))
              .w(CELL * MEADOW.left)
              .h(high - Math.max(0, from + shore))
              .overflow_hidden()
              .children(
                lights.map(([light, part]) =>
                  image(`mods/tc-docs/land-meadow-left-${light}.png`)
                    .absolute()
                    .left(0)
                    .top(from - Math.max(0, from + shore))
                    .w(CELL * MEADOW.left)
                    .h(MEADOW_TALL)
                    .opacity(part),
                ),
              ),
          ]),
        ),
      ),
    ...shades.map(({ key, x, feet }) =>
      div()
        .when(Boolean(pace), (el) => el.id(`shade-${key}`).transition("left", pace).transition("top", pace))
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
