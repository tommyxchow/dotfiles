// The landscape Home's agents stand in (mods/tc-docs/home-land.js), as pictures in the blocks of 2px, the light and the colors of the sidebar's hills
// (`HOURS` and `SEASONS` in mods/tc-side/hills-bay.js), so the two are one place. `node herdr-app/draw-sky.mjs` makes them, and a test fails while they
// differ from this. One of each for every light:
//
//   land-view-<light>.png    what's far off behind the first row: the sky, which goes into the page at its top, a ridge with firs, fog, and at its right end the bay with San Francisco
//                            beyond it, as hills-city.js has it for the sidebar too.
//   land-hills-<light>.png   the same without the sky, for Home, where one sky is behind the whole page (home-sky.js).
//   land-meadow-<light>.png  the one meadow all of them stand in, from its far edge down toward you, with no path on it. What lies on it gets larger as
//                            it comes nearer, and its last part goes on again and again under as many rows as there are.
//   land-meadow-left-<light>.png  its left end, `left` cells wide, since the land is as wide as its page and the others are counted from the right. In the first
//                            `ends` cells from either side the grass thins out, stroke by stroke, and this one goes over the meadow beside it the same way.
//   land-path-<light>.png    the path from the bay across it, as large as it. home-land.js shows the stretches of it where no word is.
//   grows-<what>-<light>.png an oak, a young one, stones and poppies. home-land.js puts them where nobody stands and no word is.
//   pond-<which>-<light>.png the water for one that swims, what of it is in front of them, and the smaller one another stands beside (`PONDS`).
//
// All of it is counted in cells from the picture's right end, where the water is, and up from the foot of the first row, which is GRASS under its feet (home-agents.js).

import { FAR_ROAD, HOURS, ROAD, SEASONS } from "./mods/tc-side/hills-bay.js";
import {
  BEACONS,
  BRIDGE,
  ISLAND,
  LIGHTS as LIT,
  WALLS,
  cityOf,
  cityTop,
  lightsOnWater,
} from "./mods/tc-side/hills-city.js";
import { chance } from "./mods/tc-side/hills-chance.js";
import { INK, STAR } from "./mods/tc-side/hills-sky.js";
import { LAND_PICTURES, PONDS, coast, farIn, meadowEdge, pathAt, wave } from "./shared/sky.js";

const CELL = 2,
  WIDE = LAND_PICTURES.wide / CELL;
const { view, meadow } = LAND_PICTURES;
// How far into the dark each light goes on a dark window: by day the words on it would be hard to read, and it would glare. On a light one what's far off
// is that much paler, for the same words.
const CALMS = { night: 0, dawn: 0.74, day: 0.77, dusk: 0.42 },
  PALER = 0.74;

const rgb = (c) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16)),
  between = (a, b, part) => a.map((one, i) => one + (b[i] - one) * part),
  hexOf = (all) => `#${all.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`,
  soft = (n) => n * n * (3 - 2 * n),
  within = (n) => Math.max(0, Math.min(1, n));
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
// The headland the bridge starts from ends steeply, right where the bridge does.
const FAR = (x) =>
    34 + wave(x, [4, 210, 0.1], [2.4, 83, 0.6], [1, 31, 0.2]) - 22 * coast(x + 29, 3) - 4 * coast(x - 14),
  RIDGE = (x) => 27 + wave(x, [3.2, 160, 0.55], [2, 57, 0.1], [0.8, 23, 0]) - 20 * coast(x - 22),
  HILLS = (x) => 17 + wave(x, [2.6, 118, 0.2], [1.4, 43, 0.5]) - 6 * coast(x - 30);
// How much of its own color the grass keeps in a light that has nearly none of it: in a red sun it's brown.
const KEEPS = { dusk: 0.5 };
const SEA = 20,
  // Where the city's `x` of 0 is, so all of it but its last houses is clear of where the picture fades out.
  CITY = WIDE - LAND_PICTURES.city,
  MOON = { x: CITY + 34, y: 59 }; // Clear of the steps' names, in a narrow pane too.

// The highway on the headland, on its way to the bridge as in the sidebar: each cell of it by the city's `x`.
export const farRoad = () =>
  Array.from({ length: FAR_ROAD.to - FAR_ROAD.from }, (_, i) => {
    const x = FAR_ROAD.from + i;
    return { x, y: SEA + Math.round(FAR_ROAD.up(x, BRIDGE.deck)), isLamp: i % 5 === 2 };
  }).filter(({ x, y }) => x < BRIDGE.from && y <= Math.round(FAR(WIDE - 1 - CITY - x)));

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
  for (const { x, y, isLamp } of farRoad()) {
    put(CITY + x, y, between(seen(ROAD.pale, 0.34), seen(ROAD.dark, 0.34, false), 0.5 * light.lamps));
    if (light.lamps > 0.05 && isLamp) put(CITY + x, y + 1, rgb(LIT.warm), 0.6 * light.lamps);
  }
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

// The one meadow everybody stands in, from its far edge down toward you. A step nearer shows less of the land, so what lies on it is small and close together far off and
// gets larger and further apart. From `deep` on it's the same for good, and that part is there again and again for a land taller than the picture.
const LAPS = 9, // How many patches of light and shade are under one another there.
  NEAR = 10; // How fast they get larger.
// How bright its shades are where names stand, from the shade to the light, as the share of white a screen gives. Brighter than that on a dark window, or darker on a
// light one, and a red name doesn't read on it. The names start that many cells under the first row's feet, and over them the light is free.
const READS = {
    night: [0.0095, 0.022],
    dawn: [0.0135, 0.0265],
    day: [0.0195, 0.0305],
    dusk: [0.0105, 0.0235],
    light: [0.63, 0.78],
  },
  MEADOW = { night: 1.4, dawn: 0.5, day: 0.5, dusk: 0.66, light: 1 }, // And how much light there is far off.
  LEFT = 420, // Where on the land the left end is drawn as if it were, in cells from the right.
  NAMES = 9;
const shareOf = (n) => (n <= 10.31475 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4),
  lumOf = ([r, g, b]) => 0.2126 * shareOf(r) + 0.7152 * shareOf(g) + 0.0722 * shareOf(b);
// `color` as bright as that: with more or less light on it, or for a light window with more white in it.
function asBright(color, lum, dark) {
  const lit = (part) => (dark ? color.map((n) => Math.min(255, 4 * n * part)) : between([255, 255, 255], color, part));
  let [least, most] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const part = (least + most) / 2;
    if (lumOf(lit(part)) > lum === dark) most = part;
    else least = part;
  }
  return lit(dark ? least : most);
}
// As the meadow itself, its `left` end, or only the `path` across it, which stops where words are (home-land.js).
function meadowOf(name, which = "meadow") {
  const { hour, dark, seenIn, of, ...light } = lightOf(name),
    { up, deep, again, ends, left } = meadow,
    isPath = which === "path",
    isLeft = which === "left",
    across = isLeft ? left : WIDE,
    seen = (color, ...how) =>
      between(seenIn(color, ...how), rgb(color), dark ? (KEEPS[hour] ?? 0) : 0).map(
        (n) => n * (dark ? MEADOW[hour] : 1),
      ),
    its = canvas(up, deep + again, across),
    { put } = its;
  const lit = between(seen(grass, 0), seen(dry, 0), light.lamps ? 0.25 : 0.4),
    shade = between(seen(grass, 0, false), seen(oak, 0, false), 0.35),
    earth = dark ? seen("#a98a5e", 0) : rgb("#d8bd82"); // Sand in a light window, where its own brown went pink.
  // Five flat shades, far off and where the names are.
  const TONES = 5,
    shades = Array.from({ length: TONES }, (_, i) => {
      const part = i / (TONES - 1),
        color = between(shade, lit, part),
        [least, most] = READS[name];
      return {
        far: dark ? color : between(color, [255, 255, 255], 0.3),
        near: asBright(between(shade, lit, 0.25 + 0.5 * part), least + (most - least) * part, dark),
      };
    }),
    path = {
      far: dark ? earth : between(earth, [255, 255, 255], 0.3),
      near: asBright(earth, READS[name][dark ? 1 : 0] * (dark ? 1.04 : 1.06), dark),
    },
    bank = shades[1];
  const row = (j) => (j < 20 ? j : 20 + ((j - 20) % LAPS)),
    steps = (down) =>
      down < deep ? LAPS * Math.log(1 + down / NEAR) : LAPS * (Math.log(1 + deep / NEAR) + (down - deep) / again);
  // Light and shade lying on it, from 0 to 1, wider than they're high.
  const lies = (x, down, seed) => {
    const v = steps(down),
      u = (x - 190) / (20 + 74 * farIn(down)) + 60,
      [i, j] = [Math.floor(u), Math.floor(v)],
      [a, b] = [soft(u - i), soft(v - j)],
      at = (on, under) => chance(i + on + 31 * row(j + under), seed);
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
  // Its rows are broken into strokes, so no patch has an edge.
  const same = (down) => (down < deep ? down : deep + ((down - deep) % again)),
    stroke = (x, down, seed) => {
      const at = Math.floor(same(down)),
        long = 3 + Math.floor(9 * farIn(at) * chance(at, seed)) + 2;
      return chance(Math.floor((x + 40 * chance(at, seed + 1)) / long) + 977 * at, seed + 2);
    };
  // How much grass there is so many cells from a side: each stroke thins out a little sooner or later than the next, so there's no line.
  const thins = (x, down) => {
    if (isPath) return 1;
    const sooner = 0.5 + 0.5 * stroke(x, down, 71),
      side = (isLeft ? x : WIDE - 1 - x) + 0.5;
    return isLeft && x >= ends
      ? soft(within((left - x - 0.5) / ((left - ends - 1) * sooner)))
      : soft(within(side / ((ends - 1) * sooner)));
  };
  for (let x = 0; x < across; x++) {
    const from = across - 1 - x + (isLeft ? LEFT : 0),
      over = meadowEdge(from),
      top = Math.round(over);
    for (let y = top - 1; y >= -(deep + again); y--) {
      const down = Math.max(0, top - 1 - y),
        // Sunlit far off, and in the shade where you stand.
        sun = 1 - soft(within(down / 70)),
        patch = 0.7 * lies(from, down, 41) + 0.3 * lies(1.9 * from, down, 43),
        level = within(1.5 * (patch - 0.5) + 0.36 + 0.42 * sun + 0.34 * (stroke(x, down, 51) - 0.5)),
        wide = 0.8 + 6 * farIn(down) ** 0.9,
        off = isPath ? Math.abs(from - pathAt(down)) / wide + 0.36 * (stroke(x, down, 61) - 0.5) : 0,
        color = !isPath
          ? shades[Math.min(TONES - 1, Math.floor(level * TONES))]
          : off < 0.72
            ? path
            : off < 1
              ? bank
              : null;
      if (color) put(x, y, between(color.near, color.far, soft(within((y + NAMES) / (up + 2)))), thins(x, down));
    }
    if (!isPath) put(x, top - 1, of(light.rim), (hour === "night" ? 0.14 : 0.24) * thins(x, 0));
  }
  return picture(its);
}

// What stands here and there on the meadow, each on the row with `_`, which is its shadow on the grass. A letter is a color of `growth`.
const GROWS = {
  oak: `
.............mmLLLLLLm..................
.........mmmLLLLLLLLLLLmm...............
.......mmLLLLLLmmLLLLLLLLLmmm...........
.....mmLLLLLmmmmmmmLLLLLLLLLLmmm........
....mmLLLLmmmddmmmmmmLLmmLLLLLLLmm......
...mmLLLmmmddddddmmmmmmmmmmLLLLLLLmm....
..mmmmmmmmdddmmLLLLmmmddmmmmmLLLLLLmm...
..mmmmmmdddmmLLLLLLLLmmdddmmmmmmLLLLmm..
.mmLLmmddmmLLLLLLLLLLLmmdddddmmmmmLLLm..
.mLLLLmmdmmLLLLmmmLLLLLmmddmmmLLmmmmmmm.
mmLLLmmmddmmmmmmmdmmmLLmmdmmLLLLLLmmdmm.
mmmmmmmdddddmmmmdddmmmmmddmmLLLLLLLmmdmm
dmmmmdddddddddmddddddmmdddmmmmmLLLLmmddm
ddmmdddddddddddddtdddddddddmmmmmmmmmdddm
.ddddddddttdddddttddddddddddmmmmmmdddddd
..dddddd.tttdddttt.ddddddttddddddddddddd
....ddd...tttdttt...dddttt.dddddddddddd.
...........ttttt.....tttt....dddddddd...
............tttt...tttt........dddd.....
............ttTtttttt...................
.............tttttt.....................
.............ttttT......................
.............tttTT......................
.............tttTT......................
............ttttTT......................
......____.tttttTTT__________...........
...____________________________________.
....__________________________________..
...........____________________.........`,
  young: `
.........mmLLLL...........
.....mmmmLLLLLLLmm........
...mmmLLLLmmLLLLLLmm......
..mmLLLLmmmmmmLLLLLLmm....
.dmmLLmmmmdmmmmmLLLLLmm...
.dmmmmmmddmmmLLLmmmLLmmm..
ddmmmmdddmmmLLLLmmmmmmmm..
ddmmmmddddmmmmmmmddmmLLmm.
dddmmdddddddmmmmdddmmmLLm.
.ddddddttdddddmddddddmmmm.
..ddddd.ttddddttdd.dddmmd.
....dd...ttdd.tt....dddd..
..........ttttt...........
...........ttTt...........
...........ttT............
...........ttT............
...........tTT............
....____..ttTTT____.......
..______________________..
......______________......`,
  stones: `
.....SSS......
...SSSSSs.....
..SSSSssss....
..SSssssss.SS.
.SSsssssssSsss
.ssssssssssss_
..____________`,
  poppies: `
......PP............
.....PPPP.....PP....
.PP...Pp.....PPPP...
PPPP..g.......Pp.PP.
.Pp...g.PP....g.PPPP
..g.g.gPPPP.g.g..Pp.
..gg..g.Pp..ggg.gg..
...gg.gg.g.gg.gggg..
...__gg__gg__gg__...`,
};

function growth(name, which) {
  const { hour, dark, seen: seenAt, of, ...light } = lightOf(name, 0.5),
    rows = GROWS[which].trim().split("\n"),
    its = canvas(rows.length, 0, rows[0].length),
    paler = (color, part = 0.22) => (dark ? color : between(color, [255, 255, 255], part)),
    seen = (...what) => paler(seenAt(...what)),
    isLit = !light.lamps,
    colors = {
      // The moon is on a tree at night, or it's a hole in the grass.
      L: between(seen("#7d8a48", 0), of(light.rim), isLit ? 0.08 : 0.16),
      m: between(seen("#55663a", 0, isLit), of(light.rim), isLit ? 0 : 0.1),
      d: between(seen(oak, 0, false), of(light.rim), isLit ? 0 : 0.045),
      t: between(seen("#6a5240", 0), of(light.rim), isLit ? 0 : 0.08),
      T: seen("#4a3a30", 0, false),
      S: seen("#a8a596", 0),
      s: seen("#7c7a72", 0, false),
      P: paler(hour === "night" ? between(seenAt("#ff9a3c", 0), rgb("#e08a3a"), 0.4) : of("#f29a3a")),
      p: paler(hour === "night" ? seenAt("#c96a24", 0) : of("#cf6c22")),
      g: seen("#6f8a44", 0),
      _: dark ? [0, 0, 0] : rgb("#2f4a1c"),
    };
  rows.forEach((row, i) =>
    [...row].forEach(
      (own, x) => own !== "." && its.put(x, rows.length - 1 - i, colors[own], own === "_" ? (dark ? 0.34 : 0.2) : 1),
    ),
  );
  return picture(its);
}

// A pond cut into the ground, by `PONDS` in shared/sky.js, each of its cells a letter. The far bank's (e)arth shows over the water and has its (d)ark side to it, and the
// grass of the near one hangs over it in tufts (g). It's (w)ater with a shine here and there (h), shallow along the near shore (s), where a few stones lie (S, and t under
// them), and reeds (r, R) with their seed heads (T) stand on the far side of it, past whoever is in it.
const WATERS = {
  swims: `
    ..................................T.
    ................................T.T.
    ................................r.T.
    ................................r.R.
    ................................r.R.
    ...........eeeeeeeeeee..........R.Rr
    ......eeeeedddddddddddeeeee.....RrRR
    ...eeeddddddwwwwwwwwwdddddddeeeeRRrR
    .eeddddwwwwwwwwwwwwwwwwwwwwdddddddde
    .eddwwwwhhhwwwwwwwwwwwwwwwwwwwwddde.
    eddwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwde
    .swwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwss
    .sswwwwwwwhhhhwwwwwwwwwwwwwwwwwwwws.
    SSSswwwwwwwwwwwwwwwwwwwwwwwwwwwwsss.
    .ttsswwwwwwwwwwwwwwwwwwwwwwwwsssSSg.
    ...gssswwwwwwwwwwwwwwwwwwwwssssg.tt.
    ......gsssgssssssssssgssssssssg.g...`,
  shore: `
    ....................T.
    ..................T.T.
    ..................r.T.
    ..................r.R.
    ......eeeeeeee....R.Rr
    ..eeeeddddddddeeeeRrRR
    .edddddwwwwwddddddddde
    eddwwhhhwwwwwwwwwwwdde
    .sswwwwwwwwwwwwwwwwwss
    .ssswwwwwwwwwwwwwwwss.
    ..gssswwwwwwwwwwwSSSg.
    ...gssswwwwwwwsssgttt.
    ......gsssgssssssg.g..`,
  front: `
    ................r..
    ..............r.r..
    ..............r.R.r
    ....eeeeeee...RrRrR
    .eeedddddddeeeddRde
    eddwwhhwwwwwwwwwdde
    .sSSwwwwwwwwwwwwss.
    ..ttgssssssssssgg..`,
};
// `over` is only the water in front of whoever is in the first: they show through under its line, and not further down.
export function pondOf(name, which, isLeft = false) {
  // It ends over the names, so it's brighter than the ground they're on. The hills have none at all.
  const { hour, dark, seen, of, ...light } = lightOf(name, which === "front" ? 0 : 0.5),
    { wide, up, down } = PONDS[which],
    its = canvas(up, down, wide),
    rows = (WATERS[which] ?? WATERS.swims).trim().split(/\s+/),
    top = rows.length - down - 1,
    bank = rows.findIndex((row) => row.includes("w")),
    // Much of the day's blue at any hour, or in a low sun it's a puddle of mud and at night a hole.
    [far, deep] = light.sea.map((color, i) =>
      of(hexOf(between(rgb(color), rgb(HOURS.day.sea[i]), hour === "night" ? 0.32 : 0.55))),
    ),
    water = (row) => between(far, deep, soft(within((row - bank) / (rows.length - bank - 2))) ** 1.2),
    // The reeds and the stones have the light of the hour on them, or at night they'd be holes in the grass.
    lit = (color, part = 0.06) => between(seen(color, 0), of(light.rim), dark ? part * 2 : part),
    earth = seen("#7a5a3c", 0, false),
    colors = {
      e: earth,
      d: between(earth, deep, 0.6),
      g: between(seen(grass, 0), of(light.rim), dark ? 0.12 : 0.25),
      S: lit("#b4b1a2", 0.1),
      t: lit("#7c7a72"),
      r: lit("#7d9c4e"),
      R: lit("#5b7940"),
      T: lit("#8a5a36"),
    };
  rows.forEach((row, i) =>
    [...row].forEach((letter, x) => {
      const y = top - i;
      if (letter === "." || (which === "over" && (y > 3 || !"wshd".includes(letter)))) return;
      const color =
        (letter === "d" && which === "over" ? water(i) : colors[letter]) ??
        (letter === "w"
          ? water(i)
          : between(water(i), letter === "h" ? of(light.rim) : lit("#a9d3c2"), letter === "h" ? 0.38 : 0.7));
      its.put(isLeft ? wide - 1 - x : x, y, color, which === "over" && y > 1 ? [0.6, 0.2][y - 2] : 1);
    }),
  );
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
    { name: `land-meadow-${name}.png`, its: meadowOf(name) },
    { name: `land-meadow-left-${name}.png`, its: meadowOf(name, "left") },
    { name: `land-path-${name}.png`, its: meadowOf(name, "path") },
    ...Object.keys(GROWS).map((which) => ({ name: `grows-${which}-${name}.png`, its: growth(name, which) })),
    ...Object.keys(PONDS).map((which) => ({ name: `pond-${which}-${name}.png`, its: pondOf(name, which) })),
    ...["swims", "over"].map((which) => ({ name: `pond-${which}-left-${name}.png`, its: pondOf(name, which, true) })),
  ]);
