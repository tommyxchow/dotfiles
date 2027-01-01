// The landscape Home's agents stand in (mods/tc-docs/home-land.js), as pictures in the blocks of 2px, the light and the colors of the sidebar's hills
// (`HOURS` and `SEASONS` in mods/tc-side/hills-bay.js), so the two are one place. `node herdr-app/draw-sky.mjs` makes them, and a test fails while they
// differ from this. One of each for every light:
//
//   land-view-<light>.png    what's far off behind the first row: the sky, which goes into the page at its top, a ridge with firs, fog, and at its right end the bay with San Francisco
//                            beyond it, as hills-city.js has it for the sidebar too.
//   land-hills-<light>.png   the same without the sky, for Home, where one sky is behind the whole page (home-sky.js).
//   land-ridge-<light>.png   the ridge a row stands on, with mist and trees behind it, and the ground under it, where the names are, solid down
//                            to the next one.
//   pond-<which>-<light>.png the water for one that swims, what of it is in front of them, and the smaller one another stands beside (`PONDS`).
//
// All of it is counted in cells from the picture's right end, where the water is, and up from the foot of a row, which is GRASS under its feet (home-agents.js).

import { HOURS, SEASONS } from "./mods/tc-side/hills-bay.js";
import { BEACONS, ISLAND, LIGHTS as LIT, WALLS, cityOf, cityTop, lightsOnWater } from "./mods/tc-side/hills-city.js";
import { chance } from "./mods/tc-side/hills-chance.js";
import { INK, STAR } from "./mods/tc-side/hills-sky.js";
import { LAND_PICTURES, PONDS } from "./shared/sky.js";

const CELL = 2,
  WIDE = LAND_PICTURES.wide / CELL;
const { view, ridge } = LAND_PICTURES;
// How far into the dark each light goes on a dark window: by day the words on it would be hard to read, and it would glare. On a light one what's far off
// is that much paler, for the same words.
const CALMS = { night: 0, dawn: 0.74, day: 0.77, dusk: 0.42 },
  PALER = 0.74;

const rgb = (c) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16)),
  between = (a, b, part) => a.map((one, i) => one + (b[i] - one) * part),
  hexOf = (all) => `#${all.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`,
  soft = (n) => n * n * (3 - 2 * n),
  within = (n) => Math.max(0, Math.min(1, n));
const wave = (x, ...all) =>
  all.reduce((sum, [high, long, from]) => sum + high * Math.sin((x / long + from) * 2 * Math.PI), 0);
const bump = (x, at, wide, tall) => tall * Math.exp(-(((x - at) / wide) ** 2));

// A picture of cells, each a color and how much of it there is.
function canvas(up, down, wide = WIDE) {
  const high = up + down,
    data = new Float64Array(4 * wide * high);
  const put = (x, y, color, part = 1) => {
    const row = up - 1 - Math.round(y);
    x = Math.round(x);
    if (x < 0 || x >= wide || row < 0 || row >= high || part <= 0) return;
    const at = 4 * (row * wide + x),
      had = data[at + 3],
      all = part + had * (1 - part);
    for (let i = 0; i < 3; i++) data[at + i] = (color[i] * part + data[at + i] * had * (1 - part)) / all;
    data[at + 3] = all;
  };
  return { put, high, wide, data };
}
// As { width, height, data } in RGBA, over `behind`, a picture of the same size whose dots are as small as they come.
function picture({ high, wide, data }, behind = null) {
  const width = CELL * wide,
    height = CELL * high,
    out = Buffer.alloc(4 * width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = 4 * ((y >> 1) * wide + (x >> 1)),
        to = 4 * (y * width + x),
        part = data[from + 3],
        under = behind ? (behind.data[to + 3] / 255) * (1 - part) : 0,
        all = part + under;
      if (!all) continue;
      for (let i = 0; i < 3; i++)
        out[to + i] = Math.round((data[from + i] * part + (behind?.data[to + i] ?? 0) * under) / all);
      out[to + 3] = Math.round(255 * all);
    }
  return { width, height, data: out };
}

// How high each part of the land is over a row's foot, `x` cells from the right end of the picture. The two at the back run down to the water there.
const coast = (x, wide = 9) => 1 / (1 + Math.exp((x - 150) / wide));
// The headland the bridge starts from ends steeply, right where the bridge does.
const FAR = (x) =>
    34 + wave(x, [4, 210, 0.1], [2.4, 83, 0.6], [1, 31, 0.2]) - 22 * coast(x + 25, 3) - 4 * coast(x - 14),
  RIDGE = (x) => 27 + wave(x, [3.2, 160, 0.55], [2, 57, 0.1], [0.8, 23, 0]) - 20 * coast(x - 22),
  HILLS = (x) => 17 + wave(x, [2.6, 118, 0.2], [1.4, 43, 0.5]) - 6 * coast(x - 30);
const CREST = (x) => 10 + wave(x, [0.9, 195, 0], [0.5, 82, 0.3]);
// How many cells under its top the ground has the color it keeps, and how far that one goes into the dark, or toward white, so gray words read on it.
const SINKS = 26,
  QUIET = { night: 0.1, dawn: 0.34, day: 0.34, dusk: 0.34, light: 0.7 },
  // How much light a dark window's ground has. It gets darker in its own green: gone into the dark like what's far off, it was a gray card.
  GROUND = { night: 0.94, dawn: 0.36, day: 0.33, dusk: 0.46 },
  // And how much of its own color it keeps in a light that has nearly none of it: in a red sun grass is brown.
  KEEPS = { dusk: 0.5 };
const SEA = 20,
  // Where the city's `x` of 0 is, so all of it but its last houses is clear of where the picture fades out.
  CITY = WIDE - LAND_PICTURES.city,
  MOON = { x: CITY + 34, y: 59 }; // Clear of the steps' names, in a narrow pane too.

// The colors one light gives things, as the sidebar's hills have them (`seen` in hills-scene.js).
function lightOf(name, calms = 1) {
  const dark = name !== "light",
    hour = dark ? name : "day",
    light = HOURS[hour],
    calm = (color) => (dark ? between(color, rgb(INK), calms * CALMS[hour]) : color);
  const seenIn = (color, away = 0, isLit = true) => {
    const its = rgb(color),
      gray = 0.3 * its[0] + 0.59 * its[1] + 0.11 * its[2],
      by = rgb(isLit ? light.sun : light.shade);
    return between(
      its.map((n, i) => Math.min(255, ((n + (gray - n) * light.grays) * by[i]) / 200)),
      rgb(light.haze),
      away,
    );
  };
  return {
    ...light,
    hour,
    dark,
    calm,
    seenIn,
    seen: (...what) => calm(seenIn(...what)),
    of: (color) => calm(rgb(color)),
  };
}
const { grass, dry, oak } = SEASONS.spring;

// Without a `sky` it has none of its own, nor stars or a moon, for the sky of the whole page to stand behind it.
function viewOf(name, sky = null) {
  const { hour, dark, seen: seenAt, seenIn, of: ofAt, ...light } = lightOf(name),
    its = canvas(view.up, 0),
    { put } = its,
    paler = (color, part = PALER) => (dark ? color : between(color, [255, 255, 255], part)),
    seen = (color, away, isLit) => paler(seenAt(color, away, isLit)),
    of = (color) => paler(ofAt(color), 0.4);
  const fill = (top, color, foot = 0) => {
    for (let x = 0; x < WIDE; x++) for (let y = foot; y < Math.round(top(WIDE - 1 - x)); y++) put(x, y, color(x, y));
  };
  if (sky && hour === "night") {
    for (let i = 0; i < 90; i++) {
      const y = 45 + chance(i, 6) * (view.up - 49); // Over the names of the steps, where one looks like a dash.
      const x = chance(i, 5) * WIDE;
      if (Math.hypot(x - MOON.x, y - MOON.y) > 14 && y > SEA + cityTop(x - CITY) + 2)
        put(x, y, rgb(STAR), 0.16 + 0.42 * chance(i, 7));
    }
    // The moon, over the water, in the light it has around it.
    for (const [big, part] of [
      [11, 0.04],
      [8, 0.07],
      [5, 1],
    ])
      for (let row = 0; row < 2 * big; row++) {
        const half = Math.round(Math.sqrt(big ** 2 - (row - big + 0.5) ** 2));
        for (let x = -half; x < half; x++)
          put(MOON.x + x, MOON.y - big + row, part === 1 ? rgb("#e0e2dc") : rgb(light.rim), part);
      }
  }
  // The water, brighter far out, with a line of light where the sky meets it.
  const [out, here] = light.sea.map(of);
  fill(
    () => SEA,
    (_, y) => between(here, out, within((y - 8) / (SEA - 8))),
  );
  for (let x = 0; x < 190; x++) put(WIDE - 1 - x, SEA - 1, of(light.rim), 0.45);
  for (let i = 0; i < 74; i++) {
    const at = WIDE - chance(i, 9) * 178,
      y = SEA - 2 - chance(i, 8) ** 1.5 * 9;
    for (let on = 0; on < 2 + chance(i, 10) * 6; on++) put(at + on, y, of(light.fog), 0.3);
  }
  // San Francisco, in the haze over there.
  const [zenith, end, away] = light.sky.map((color) => rgb(color)),
    behind = between(between(away, end, light.over), zenith, 0.3),
    night = between(zenith, rgb(INK), 0.2),
    wall = (color, isLit, isFurther = false) =>
      hexOf(
        paler(
          // It's what one looks for there, so it goes less far into the dark than the hills.
          lightOf(name, 0.72).calm(
            between(between(seenIn(color, 0.32, isLit), behind, isFurther ? 0.5 : 0.14), night, 0.55 * light.over),
          ),
          0.5,
        ),
      ),
    paint = (fill, cells, yOf) => {
      const part = fill.length > 7 ? Number.parseInt(fill.slice(7), 16) / 255 : 1;
      for (const cell of cells)
        for (let on = 0; on < (cell.wide ?? 1); on++) put(CITY + cell.x + on, yOf(cell), rgb(fill), part);
    };
  for (const { fill, cells } of cityOf({
    wall,
    lamps: light.lamps,
    side: light.shades[0] > light.shades[1] ? -1 : 1,
    fog: hexOf(of(light.fog)),
  }))
    paint(fill, cells, ({ up }) => SEA + up);
  if (light.lamps > 0.05)
    for (const { fill, cells } of lightsOnWater(light.lamps)) paint(fill, cells, ({ down }) => SEA - down);
  for (const cell of ISLAND) paint(wall(WALLS[cell.wall], light.over < 0.5), [cell], ({ down }) => SEA - down);
  if (hour === "night") {
    paint(LIT.white, ISLAND.slice(0, 1), ({ down }) => SEA - down);
    paint(`${LIT.red}b0`, BEACONS, ({ up }) => SEA + up);
  }
  fill(FAR, () => seen("#4a6a5c", 0.62, false));
  for (let x = 0; x < WIDE; x++) if (FAR(x) > SEA) put(WIDE - 1 - x, FAR(x) - 1, of(light.rim), 0.16);
  fill(RIDGE, () => seen("#35523f", 0.36, false));
  for (let x = 156; x < WIDE; x += 3 + Math.floor(chance(x, 11) * 2)) {
    if (wave(x, [1, 47, 0.3], [0.6, 19, 0]) > 0.75) continue;
    const foot = Math.round(RIDGE(x)) - 1,
      tall = 3 + Math.floor(chance(x, 12) * 3);
    for (let y = 0; y <= tall; y++)
      for (const on of y < tall - 1 ? [-1, 0, 1] : [0]) put(WIDE - 1 - x + on, foot + y, seen("#35523f", 0.36, false));
  }
  // Fog lies behind the hills and thins out toward the water.
  for (let x = 0; x < WIDE; x++)
    for (const [over, part, from] of [
      [23, 0.2, 0.1],
      [21, 0.24, 0.4],
      [18, 0.3, 0.7],
    ]) {
      const top = over + wave(x, [1.8, 97, from], [0.9, 37, 3 * from]) - 6 * coast(x - 30);
      for (let y = 8; y < Math.round(top); y++) put(WIDE - 1 - x, y, of(light.fog), part * within((x - 122) / 60));
    }
  fill(HILLS, (x, y) =>
    between(seen(grass, 0.17, false), seen(dry, 0.17), (light.lamps ? 0.45 : 0.75) * within((y - 6) / 14)),
  );
  return picture(its, sky);
}

// Oaks on a hill, a dark crown with some light on its upper half.
function oaks(put, list, body, bright) {
  for (const [x, y, size, seed] of list) {
    const wide = Math.round(3 * size + 2 * size * chance(seed, 1)),
      high = Math.max(3, Math.round(wide * 0.6));
    for (let row = 0; row < high; row++) {
      const up = (row + 0.5) / high,
        round = Math.sqrt(Math.max(0.08, 1 - ((up - 0.42) / 0.62) ** 2)),
        half = Math.max(1, Math.round((wide / 2) * round + (chance(seed * 7 + row, 3) - 0.5) * 1.2));
      for (let on = -half; on < half; on++)
        put(x + on, y + row, up > 0.45 && on >= -Math.round(half * 0.2) && on < Math.round(half * 0.9) ? bright : body);
    }
  }
}

function ridgeOf(name) {
  const { hour, dark, seenIn, of, ...light } = lightOf(name),
    seen = (color, ...how) =>
      between(seenIn(color, ...how), rgb(color), dark ? (KEEPS[hour] ?? 0) : 0).map(
        (n) => n * (dark ? GROUND[hour] : 1),
      ),
    its = canvas(ridge.up, ridge.down),
    { put } = its;
  // Behind it a lower hill with its oaks, in the mist that lies in the hollow between the two.
  const back = (x) => 14 + wave(x, [3, 131, 0.35], [1.8, 53, 0.1]),
    body = seen(oak, 0.14, false),
    bright = seen("#55663a", 0.14, !light.lamps);
  for (let x = 0; x < WIDE; x++) {
    const top = back(WIDE - 1 - x),
      mist = top + 5 + wave(x, [1.4, 71, 0.2], [0.8, 29, 0.6]);
    for (let y = 6; y < mist; y++)
      put(x, y, of(light.fog), (hour === "night" ? 0.3 : 0.26) * soft(within((mist - y) / 9)));
    for (let y = 6; y < Math.round(top); y++)
      put(x, y, between(seen(grass, 0.12, false), seen(dry, 0.12), light.lamps ? 0.2 : 0.55), 0.96);
  }
  const clumps = [];
  for (let x = 14, i = 0; x < WIDE; x += 9 + Math.floor(chance(i, 21) * 34), i++)
    for (let n = 0; n < 1 + Math.floor(chance(i, 22) * 4); n++) {
      const at = x + n * 5;
      clumps.push([
        at,
        Math.round(back(WIDE - 1 - at)) - 2 - Math.floor(chance(at, 4) * 3),
        1.1 + chance(at, 5) * 0.8,
        at,
      ]);
    }
  oaks(put, clumps, body, bright);
  const crest = between(seen(grass, 0, false), seen(dry, 0), light.lamps ? 0.7 : 0.8),
    low = between(seen(grass, 0), seen(grass, 0, false), dark ? 0.45 : 0.2),
    foot = between(low, dark ? [0, 0, 0] : [255, 255, 255], QUIET[name]);
  for (let x = 0; x < WIDE; x++) {
    const edge = CREST(WIDE - 1 - x),
      top = Math.round(edge);
    for (let y = top - 1; y >= -ridge.down; y--) {
      // From the edge as it runs, not in its steps, or each step would go on down as a seam.
      const down = Math.max(0, edge - 1 - y);
      put(
        x,
        y,
        // On a light window it's nearly there by the first name, 12 cells down.
        between(between(crest, low, within(down / 11)), foot, soft(within((down - 2) / (dark ? SINKS : 11)))),
      );
    }
    put(x, top - 1, of(light.rim), hour === "night" ? 0.14 : 0.2);
  }
  // Loose strokes of grass, as in the sidebar's near meadow, so it's ground all the way down and no panel. Faint, for the words on them.
  for (let i = 0; i < 520; i++) {
    const at = chance(i, 31) * WIDE,
      y = -5 - Math.floor(chance(i, 32) * (ridge.down - 6)),
      isLit = chance(i, 33) > 0.4;
    for (let on = 0; on < 3 + chance(i, 34) * 7; on++)
      put(at + on, y, isLit ? crest : between(foot, seen(oak, 0, false), 0.5), dark ? 0.16 : 0.14);
  }
  for (let x = 0; x < WIDE; x += 2)
    if (chance(x, 12) > 0.6) {
      const y = CREST(WIDE - 1 - x) - 4 - chance(x, 13) * 7; // None among the names.
      put(x, y, seen(oak, 0, false), 0.6);
      if (chance(x, 14) > 0.5) put(x, y + 1, seen(oak, 0, false), 0.6);
    }
  return picture(its);
}

// A pond cut into the ground, rounder on one side than on the other. The far bank's earth shows over the water, the near one hides its own, and the grass
// there has the light on it. `over` is only the water in front of whoever is in it: they show through under its line, and not further down.
function pondOf(name, which) {
  // It ends over the names, so it's brighter than the ground they're on. The hills have none at all.
  const { hour, dark, seen, of, ...light } = lightOf(name, which === "front" ? 0 : 0.5),
    { wide, up, down } = PONDS[which],
    its = canvas(up, down, wide),
    { put } = its,
    middle = (up - down) / 2 - 0.5,
    tall = (up + down) / 2 - 1,
    half = wide / 2 - 1.5,
    // Whether there's water at that cell.
    isIn = (x, y) => {
      const on = (x - (wide - 1) / 2) / half,
        over = (y - middle) / tall;
      return Math.abs(on + 0.07 * over) ** 2.6 + Math.abs(over) ** 2.2 < 0.93;
    },
    // Much of the day's blue at any hour, or in a low sun it's a puddle of mud and at night a hole.
    [far, deep] = light.sea.map((color, i) =>
      of(hexOf(between(rgb(color), rgb(HOURS.day.sea[i]), hour === "night" ? 0.32 : 0.55))),
    ),
    earth = seen("#7a5a3c", 0, false),
    lip = between(seen(grass, 0), of(light.rim), dark ? 0.12 : 0.25);
  const water = (y) => between(deep, far, soft(within((y + down - 1) / (up + down - 2))) ** 0.8);
  for (let x = 0; x < wide; x++)
    for (let y = -down; y < up; y++) {
      if (which === "over") {
        if (isIn(x, y) && y < 4) put(x, y, water(y), y > 1 ? [0.6, 0.2][y - 2] : 1);
        continue;
      }
      if (isIn(x, y)) put(x, y, isIn(x, y + 1) ? water(y) : between(earth, deep, 0.45));
      else if (isIn(x, y - 1)) put(x, y, earth);
      else if (isIn(x, y + 1)) put(x, y, lip);
      else if (isIn(x + 1, y) || isIn(x - 1, y)) put(x, y, earth, 0.7);
    }
  // The light on it: a line that breaks where they come out of it, and a few ripples nearer by.
  const shine = between(far, of(light.rim), 0.6),
    lines =
      which === "shore"
        ? [
            [9, 0, 5],
            [13, -2, 4],
          ]
        : which === "front"
          ? [
              [3, 0, 3],
              [11, -2, 4],
            ]
          : [
              [4, 1, 4],
              [28, 1, 4],
              [9, -2, 5],
              [21, -3, 6],
            ];
  for (const [from, y, long] of lines)
    for (let on = 0; on < long; on++) if (isIn(from + on, y)) put(from + on, y, shine, 0.55);
  return picture(its);
}

const LIGHTS = ["night", "dawn", "day", "dusk", "light"];
export const landPictures = (skyOf) =>
  LIGHTS.flatMap((name) => [
    {
      name: `land-view-${name}.png`,
      its: viewOf(name, skyOf(name, { width: LAND_PICTURES.wide, height: CELL * view.up })),
    },
    { name: `land-hills-${name}.png`, its: viewOf(name) },
    { name: `land-ridge-${name}.png`, its: ridgeOf(name) },
    ...Object.keys(PONDS).map((which) => ({ name: `pond-${which}-${name}.png`, its: pondOf(name, which) })),
  ]);
