// San Francisco across the water, with the Golden Gate Bridge on its left, in the hills at the sidebar's bottom (hills-scene.js) and behind Home's first row
// (land-pictures.mjs), at the same size in both. It's far away: soft, low, and large only by being wide. Everything is in cells: `x` as the land's in
// hills-bay.js, and how far up from the water's far edge.
//
// To change it: BRIDGE, HILLS, TOWERS and MAST are what stands there, WALLS their colors by day, and LIGHTS what's lit at night. To take the
// city out, have `cityOf` give no shapes. No Herdr imports, so Node can draw it.

import { chance } from "./hills-chance.js";

const bump = (x, at, wide, tall) => tall * Math.exp(-(((x - at) / wide) ** 2));

// From the headland, where the far hills end, over to the city.
export const BRIDGE = {
  from: 11,
  to: 59,
  deck: 4,
  tall: 15, // Its towers.
  towers: [23, 46], // The left leg of each. The other is two cells on.
  rows: ["###", "#.#", "###", "#.#", "#.#", "###", "#.#", "#.#", "#.#", "###", "###", "#.#", "#.#", "#.#", "###"],
};
// How high the city's ground is: the wooded end the bridge comes to, the hills full of houses, downtown by the water, and the one with the mast.
const hillAt = (x) =>
  x < 51 || x > 150
    ? 0
    : bump(x, 57, 5, 3.2) + bump(x, 65, 5, 4.2) + bump(x, 96, 7, 6.2) + bump(x, 110, 9, 4) + bump(x, 124, 14, 3) + 1.3;
const WOODS = 59; // Up to there trees grow instead of houses.
// Three prongs over a crossbar, on legs that lean in.
export const MAST = { x: 94, rows: ["#.#.#", "#.#.#", "#####", ".#.#.", ".###.", ".#.#.", "#...#"] };
// Downtown, from the back to the front, as { x, wide, high, wall }. `rows` are for one with a shape of its own, from its top down.
/** @type {{ x: number, wide: number, wall: string, high?: number, rows?: string[], lit?: string }[]} */
export const TOWERS = [
  { x: 62, wide: 3, high: 6, wall: "haze" },
  // With a step at each side.
  { x: 69, wide: 4, wall: "haze", rows: [".##.", ".##.", ...Array(5).fill("####")] },
  // Two needles on one roof.
  { x: 74, wide: 3, wall: "haze", rows: ["#.#", "#.#", ...Array(7).fill("###")] },
  // Cut off at a slant.
  { x: 77, wide: 4, wall: "haze", rows: ["#...", "##..", "###.", ...Array(6).fill("####")] },
  { x: 84, wide: 4, wall: "haze", rows: ["..##", ...Array(7).fill("####")] },
  { x: 88, wide: 4, wall: "haze", rows: [".#..", ".##.", ...Array(4).fill("####")] },
  // The pyramid.
  {
    x: 66,
    wide: 7,
    wall: "white",
    lit: "crown",
    rows: [
      ...Array(3).fill("...#..."),
      ...Array(4).fill("..###.."),
      ...Array(4).fill(".#####."),
      ...Array(2).fill("#######"),
    ],
  },
  { x: 75, wide: 3, high: 10, wall: "stone" },
  // The tall rounded one.
  { x: 80, wide: 4, wall: "glass", lit: "crown", rows: [".##.", ...Array(12).fill("####")] },
  // The one with a spire.
  { x: 85, wide: 2, wall: "steel", rows: ["#.", "#.", ...Array(9).fill("##")] },
  // An old one that gets narrower in steps, with a pole on it.
  { x: 88, wide: 3, wall: "cream", rows: [".#.", ".#.", ".#.", "##.", "##.", ...Array(4).fill("###")] },
  // The white column on the hill by the water.
  { x: 62, wide: 2, wall: "white", lit: "crown", high: 9 },
  { x: 64, wide: 2, wall: "cream", rows: ["#.", ...Array(5).fill("##")] },
  { x: 73, wide: 2, high: 6, wall: "rose" },
  { x: 83, wide: 2, high: 5, wall: "rose" },
  { x: 90, wide: 2, high: 4, wall: "glass" },
  { x: 71, wide: 2, high: 4, wall: "blue" },
  { x: 87, wide: 1, high: 4, wall: "white" },
  // The long hall on the water with its clock tower.
  {
    x: 75,
    wide: 8,
    wall: "white",
    lit: "crown",
    rows: [...Array(3).fill("...#...."), ...Array(4).fill("...##..."), ...Array(2).fill("########")],
  },
];
export const WALLS = {
  haze: "#a9b4c0",
  white: "#f4f0e6",
  stone: "#a8917f",
  glass: "#a9c6d6",
  cream: "#e9dfcb",
  rose: "#d8b8a6",
  blue: "#c3d0d8",
  woods: "#4b6b4e",
  steel: "#8f8790",
  bridge: "#cf4a2f",
};
const HOUSES = ["cream", "white", "rose", "blue", "cream"];
// What's lit once it's dark, by its color.
export const LIGHTS = { warm: "#ffc873", gold: "#ff9f4a", cool: "#cfe3ff", white: "#fff3d6", red: "#ff6a55" };

// All of it, worked out once: which wall is at each cell, what's lit there at night, and what's on the bridge.
/** @param {{ rows?: string[], wide: number, high?: number }} tower */
const rowsOf = ({ rows, wide, high }) => rows ?? Array(high).fill("#".repeat(wide));
const CELLS = (() => {
  const walls = new Map(),
    lights = new Map(),
    put = (x, up, wall) => walls.set(`${x} ${up}`, { x, up, wall }),
    light = (x, up, tone, strong) => lights.set(`${x} ${up}`, { x, up, tone, strong, seed: 100 * x + up });
  for (let x = 51; x <= 150; x++) {
    const top = Math.round(hillAt(x));
    for (let up = 0; up < top; up++) {
      const isWood = x < WOODS || (Math.abs(x - 96) < 5 && up > 3),
        // A house is two cells wide and one high, and no two beside each other have a color.
        nth = Math.floor((x + (up % 2)) / 2);
      put(x, up, isWood ? "woods" : HOUSES[Math.floor(chance(nth, up) * HOUSES.length)]);
      if (!isWood && chance(100 * x + up, 21) < 0.34) light(x, up, chance(x, up + 50) < 0.3 ? "gold" : "warm", 0.62);
      else if (isWood && chance(100 * x + up, 22) < 0.07) light(x, up, "gold", 0.6);
    }
  }
  for (const [nth, tower] of TOWERS.entries()) {
    const rows = rowsOf(tower),
      tone = tower.wall === "glass" ? "cool" : tower.wall === "haze" ? "gold" : "warm";
    for (const [i, row] of rows.entries())
      for (const { index } of row.matchAll(/#/g)) {
        const [x, up] = [tower.x + index, rows.length - 1 - i];
        put(x, up, tower.wall);
        lights.delete(`${x} ${up}`);
        const seed = 100 * x + up;
        if (tower.lit && i === 0) light(x, up, "white", 1);
        else if (i > 0 && chance(seed, 23 + nth) < ((x + up) % 2 ? 0.24 : 0.8) * (tower.wall === "haze" ? 0.5 : 1))
          light(x, up, chance(seed, 24) < 0.1 ? "white" : tone, tower.wall === "haze" ? 0.6 : 0.95);
      }
  }
  const foot = Math.round(hillAt(MAST.x + 2)),
    mast = [];
  for (const [i, row] of MAST.rows.toReversed().entries())
    for (const { index } of row.matchAll(/#/g)) mast.push({ x: MAST.x + index, up: foot + i });
  return { walls: [...walls.values()], lights: [...lights.values()], mast, mastTop: foot + MAST.rows.length - 1 };
})();
const SPAN = (() => {
  const { from, to, deck, tall, towers, rows } = BRIDGE,
    [a, b] = towers.map((x) => x + 1),
    steel = [],
    cables = [],
    ropes = [];
  for (let x = from; x <= to; x++) steel.push({ x, up: deck });
  for (const x of towers)
    for (const [i, row] of rows.entries())
      for (const { index } of row.matchAll(/#/g)) steel.push({ x: x + index, up: tall - 1 - i });
  // The cable hangs from one tower to the other, and from each down to its end.
  const hangs = (x) => {
    const low = deck + 1.4,
      high = tall - 1;
    if (x < a) return deck + 1 + (high - deck - 1) * Math.max(0, (x - from) / (a - from)) ** 1.35;
    if (x > b) return deck + 1 + (high - deck - 1) * Math.max(0, (to - x) / (to - b)) ** 1.35;
    return low + (high - low) * (Math.abs(2 * x - a - b) / (b - a)) ** 2;
  };
  for (let x = from; x <= to; x++) {
    if (towers.some((at) => x >= at && x < at + 3)) continue;
    const [one, next] = [Math.round(hangs(x)), Math.round(hangs(x + (x < (a + b) / 2 && x > a ? -1 : x > b ? -1 : 1)))];
    for (let up = one; up < Math.max(one + 1, next); up++) cables.push({ x, up });
    if ((x - from) % 2) for (let up = deck + 1; up < one; up++) ropes.push({ x, up });
  }
  return { steel, cables, ropes };
})();
// How far up from the water anything of it comes at `x`, for what flies or shines behind it.
const TOPS = new Map();
for (const { x, up } of [...CELLS.walls, ...CELLS.mast, ...SPAN.steel, ...SPAN.cables])
  TOPS.set(x, Math.max(TOPS.get(x) ?? 0, up + 1));
export const cityTop = (x) => TOPS.get(Math.round(x)) ?? 0;
// The red lights that blink: on the mast's outer prongs, and half a turn later on the bridge's towers.
export const BEACONS = [
  ...[0, 4].map((on) => ({ x: MAST.x + on, up: CELLS.mastTop, turned: 0 })),
  ...BRIDGE.towers.map((x) => ({ x: x + 1, up: BRIDGE.tall, turned: 0.5 })),
];
// Which windows aren't in the city's drawing, since only those no hill hides are lit, and half of those go on and off (hills-scene.js): some of downtown's.
const turnsOn = ({ up, strong, seed }) => up > 1 && strong > 0.9 && chance(seed, 62) > 0.6;
export const WINDOWS = CELLS.lights.filter(turnsOn);
const STEADY = CELLS.lights.filter((one) => !turnsOn(one));

const twoHex = (part) =>
  Math.round(255 * Math.max(0, Math.min(1, part)))
    .toString(16)
    .padStart(2, "0");
// How many of its lights are on: all of them at night, the first of them at dusk, and next to none left by dawn.
export const lightsOn = (lamps) => lamps ** 4.5;
// On some days most of it is lit in the day's own colors, `tints` from the left to the right, as City Hall is.
const TINT = 8; // How many cells wide each of those is.
export const tintAt = (tints, x, seed, tone) =>
  tints && tone !== "red" && chance(seed, 71) < 0.8
    ? tints[Math.floor((x - 56) / TINT + 99 * tints.length) % tints.length]
    : LIGHTS[tone];
// As shapes from the back to the front, each { fill, cells } with a cell as { x, up }. `wall(color, isLit)` is a color as it looks from over here, `lamps` how much of
// what's lit shows, from 0 to 1, `side` which one of a building is in the shade, -1 for its left and 1 for its right, and `fog` the fog's color.
export function* cityOf({ wall, lamps, side, fog, tints = null }) {
  const paint = (color, part, cells) => ({ fill: `${color.slice(0, 7)}${part < 1 ? twoHex(part) : ""}`, cells });
  if (lamps > 0.05) {
    // Its light in the air over it, and a little over the bridge.
    for (const [wide, high, part] of [
      [46, 24, 0.03],
      [39, 19, 0.035],
      [32, 15, 0.045],
      [25, 11, 0.055],
      [18, 8, 0.06],
    ])
      yield paint("#ffb765", part * lightsOn(lamps), disk(79, wide, high));
  }
  // By what each looks like, so there's one shape for all of a color. The shaded side of a building is where the next cell is no longer it.
  const sorts = Map.groupBy(CELLS.walls, ({ x, up, wall }) => {
    const beside = SIDES.get(`${x + side} ${up}`);
    return `${wall} ${wall === "haze" || wall === "woods" || beside === wall ? 1 : 0}`;
  });
  for (const [key, cells] of sorts) {
    const [name, isLit] = key.split(" ");
    yield paint(wall(WALLS[name], isLit === "1", name === "haze"), 1, cells);
  }
  yield paint(wall(WALLS.steel, false), 1, CELLS.mast);
  // The bridge has lamps at its feet, so at night it's still red.
  const red = (part) => mixed(wall(WALLS.bridge, true), "#c9502f", part * lamps);
  yield paint(red(0.35), 0.3, SPAN.ropes);
  yield paint(red(0.45), 0.8, SPAN.cables);
  yield paint(red(0.72), 1, SPAN.steel);
  if (lamps > 0.05) {
    for (const [key, cells] of Map.groupBy(
      // As it gets dark they come on one after another.
      STEADY.filter(({ seed }) => chance(seed, 25) < lightsOn(lamps)),
      ({ x, seed, tone, strong }) => `${tintAt(tints, x, seed, tone)} ${strong}`,
    )) {
      const [color, strong] = key.split(" ");
      yield paint(color, Number(strong) * Math.min(1, 0.35 + 0.65 * lamps), cells);
    }
    // Lamps along the deck and by the water.
    const { from, to, deck } = BRIDGE;
    yield paint(LIGHTS.warm, 0.9 * lamps, every(from + 1, to, 3, deck + 1));
    yield paint(LIGHTS.white, 0.75 * lamps, every(60, 118, 3, 0));
  }
  // A little fog around the bridge's feet, thinner toward its edge.
  for (const [over, part] of [
    [0, 0.42],
    [1, 0.26],
    [2, 0.16],
  ])
    yield paint(
      fog,
      part,
      range(BRIDGE.from - 4, BRIDGE.to + 3).flatMap((x) => {
        const top =
          2.2 * Math.sin(((x - BRIDGE.from + 4) / (BRIDGE.to - BRIDGE.from + 7)) * Math.PI) ** 0.5 +
          0.9 * Math.sin(x / 4.1) +
          over -
          0.8;
        return range(0, Math.max(0, Math.round(top))).map((up) => ({ x, up }));
      }),
    );
}
const SIDES = new Map(CELLS.walls.map(({ x, up, wall }) => [`${x} ${up}`, wall]));
const range = (from, to) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const every = (from, to, by, up) => range(from, to).flatMap((x) => ((x - from) % by ? [] : [{ x, up }]));
const disk = (at, wide, high) =>
  range(0, high).flatMap((up) => {
    const half = Math.round(wide * Math.sqrt(1 - ((up + 0.5) / high) ** 2));
    return [{ x: at - half, up, wide: 2 * half }];
  });
const mixed = (a, b, part) =>
  `#${[1, 3, 5].map((i) => twoHex((Number.parseInt(a.slice(i, i + 2), 16) * (1 - part) + Number.parseInt(b.slice(i, i + 2), 16) * part) / 255)).join("")}`;

// A small island with its old prison and a lighthouse, nearer than all of that, as { x, down, wall }.
export const ISLAND = ["....#...", ".##.#...", ".#####..", "########"].flatMap((row, i, { length }) =>
  [...row.matchAll(/#/g)].map(({ index }) => ({
    x: 53 + index,
    down: 6 - (length - 1 - i),
    wall: i === length - 1 ? "woods" : i ? "stone" : "white",
  })),
);

// Its lights on the water at night, as shapes of { x, down, wide }: under each a long line, broken by the waves, wider apart and fainter the nearer it comes.
const REACH = 26;
export function* lightsOnWater(lamps, tints = null) {
  const columns = new Map(); // By column, how far down its light goes and which color it is.
  for (const { x, up, tone, strong } of CELLS.lights) {
    const had = columns.get(x) ?? { tall: 0, tones: [] };
    had.tall = Math.max(had.tall, up * strong);
    had.tones.push(tone);
    columns.set(x, had);
  }
  const { from, to, deck, towers } = BRIDGE;
  for (let x = from + 1; x < to; x += 3) if (!columns.has(x)) columns.set(x, { tall: deck, tones: ["warm"] });
  for (const x of towers) for (const on of [0, 2]) columns.set(x + on, { tall: 7, tones: ["red"] });
  const sheets = new Map();
  for (const [x, { tall, tones }] of columns) {
    const long = Math.min(REACH, 4 + 1.9 * tall),
      color = tintAt(x < BRIDGE.to ? null : tints, x, x, tones[Math.floor(chance(x, 31) * tones.length)]);
    for (let down = 1; down <= long; down++) {
      const far = down / long;
      if (chance(x, down + 40) < 0.28 + 0.5 * far + (down % 2 ? 0.16 : 0)) continue;
      const shade = Math.ceil(3 * (1 - far) + 0.01),
        key = `${color} ${Math.min(3, shade)}`;
      if (!sheets.has(key)) sheets.set(key, []);
      sheets.get(key).push({
        x: x + Math.round((chance(down, x) - 0.5) * 2 * far),
        down,
        wide: 1 + Math.round(chance(down, x + 1) * (0.6 + far)),
      });
    }
  }
  for (const [key, cells] of sheets) {
    const [color, shade] = key.split(" ");
    yield { fill: `${color}${twoHex([0, 0.14, 0.24, 0.4][shade] * lightsOn(lamps))}`, cells };
  }
}
