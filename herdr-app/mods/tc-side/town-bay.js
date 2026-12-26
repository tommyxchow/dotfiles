// What makes the hills at the sidebar's bottom the Bay (town-scene.js draws them): their colors by the hour and the season, how the land lies,
// the fog over the ridge, the oaks, the highway along the far hill and the city beyond the water. Another place would be a file like this one.
// It's all in cells, from the middle and from the bottom up.

import { SKY } from "./town-sky.js";
import { chance } from "./town.js";

// The light of each hour. The sky from its top to where it ends, what the sun or the moon lights and what it doesn't, how much of its own color a
// thing loses, what far things fade into, the fog and the sea. Then which side is in the `shades`, of a hill's left and right flank, the thin edge of light along
// a top, `rims` on its left flank, where it's flat and on its right one, how far a shadow `casts` to the right, as so many times as long as what casts it
// is high, how much the `lamps` show, how much the sun stands `over` the city, and the `mist` a light sidebar has the dark ground go through at its foot.
//
// The morning's light comes from the left, over the land, and the evening's and the moon's from the right, over the sea. At noon it's from above.
export const HOURS = {
  night: {
    sky: SKY.night,
    sun: "#36475e",
    shade: "#172136",
    grays: 0.42,
    haze: "#223052",
    fog: "#4a5a78",
    sea: ["#2c3c66", "#131b36"],
    shades: [0.6, 0],
    rim: "#a9bfee",
    rims: [0, 0.3, 0.3],
    casts: 0,
    lamps: 1,
    over: 0,
    mist: "#6f7f9a",
  },
  dawn: {
    sky: SKY.dawn,
    sun: "#cfc8b2",
    shade: "#5f7096",
    grays: 0.12,
    haze: "#a9adc4",
    fog: "#f6e3d2",
    sea: ["#e9cdbb", "#7c93b4"],
    shades: [0, 1],
    rim: "#ffe9b0",
    rims: [0.62, 0.4, 0],
    casts: 2.6,
    lamps: 0.45,
    over: 0,
    mist: "#c4bfa8",
  },
  day: {
    sky: SKY.day,
    sun: "#d9d5c6",
    shade: "#9a9d9c",
    grays: 0.12,
    haze: "#9dbccd",
    fog: "#e6eeee",
    sea: ["#8dc0d2", "#3f7fa6"],
    shades: [0.6, 0],
    rim: "#fff4d8",
    rims: [0, 0.45, 0.45],
    casts: -0.35,
    lamps: 0,
    over: 0,
    mist: "#c4bfa8",
  },
  dusk: {
    sky: SKY.dusk,
    sun: "#7c5f6c",
    shade: "#40365a",
    grays: 0.5, // Or a dry summer would be as orange as whoever stands on it.
    haze: "#a86f78",
    fog: "#e79a80",
    sea: ["#f09a5c", "#5d4f7e"],
    shades: [1, 0],
    rim: "#ffb469",
    rims: [0, 0.5, 0.75],
    casts: -2.6,
    lamps: 0.8,
    over: 1,
    mist: "#b89a94",
  },
};
export const SEASONS = {
  winter: { grass: "#7fa24e", dry: "#93ad5e", oak: "#3e5a38", steep: "#4f8a45" },
  spring: { grass: "#86b545", dry: "#a5c65a", oak: "#456b38", steep: "#4f9a40", blooms: "#f08a2c" }, // Poppies.
  summer: { grass: "#d9b566", dry: "#ecd08a", oak: "#4c6236", steep: "#7f8f4a" },
  fall: { grass: "#b99b5e", dry: "#cfb67c", oak: "#5b5a35", steep: "#7a7c45", blooms: "#b9532c" },
};
// The sun or the moon: from the middle, from the bottom, how large, its color, and whether it goes along with the land in a narrow place. In the
// morning it comes up where the ridge dips. At noon it's over the picture.
/** @type {Record<string, [number, number, number, string, boolean]>} */
export const ORBS = {
  night: [52, 71, 5, "#e0e2dc", false],
  dawn: [-14, 57, 6, "#fff0c4", true],
  dusk: [86, 55, 8, "#ffcf7e", true],
};

export const waves = (x, ...all) => {
  let sum = 0;
  for (const [tall, long, from] of all) sum += tall * Math.sin((x / long + from) * 2 * Math.PI);
  return sum;
};
const bump = (x, at, wide, tall) => tall * Math.exp(-(((x - at) / wide) ** 2));
// How high each part of the land is at `x`. Past the middle all of it but the front runs down to the sea.
const coast = (x) => -30 / (1 + Math.exp(-(x - 62) / 11));
export const LAND = {
  far: (x) => 58 + waves(x, [4, 210, 0.12], [2.2, 83, 0.6], [1, 31, 0.2]) + 0.8 * coast(x),
  ridge: (x) => 47 + waves(x, [3.5, 160, 0.75], [2, 57, 0.1]) + bump(x, -78, 38, 7) - bump(x, -16, 20, 11) + coast(x),
  domes: (x) =>
    21 +
    bump(x, 26, x < 26 ? 24 : 40, 21) +
    bump(x, -6, 16, 4) +
    bump(x, 86, 34, 21) +
    bump(x, -112, 60, 14) +
    waves(x, [0.8, 40, 0.3]) +
    0.42 * coast(x),
  front: (x) => 17 + bump(x, -58, 46, 17) + bump(x, 120, 42, 9) + waves(x, [1, 52, 0.7]),
};
export const groundAt = (x) => 12 + waves(x, [1.6, 190, 0.2], [0.7, 71, 0.5]);
export const SEA = 43,
  SEA_FROM = 30, // Behind the hills that run down to it.
  SEEN_TO = 98, // A narrow place still has this much of it in sight, or the city would be cut off.
  FIRS_TO = 56, // As far as the ridge is one.
  HOUSE = -58,
  TREE = -36;

// The highway: it comes out from behind the near hill, sweeps along the foot of the steep one and goes over its shoulder toward the water. It's
// two lanes with grass between them, `at` the near edge of the near one, and with the distance both get thinner until they're one line.
export const ROAD = {
  pale: "#cbc7b8",
  dark: "#6d7076", // What's left of it once the cars have their lights on.
  from: -44,
  to: 92,
  low: 52, // Up to here the oaks before it stand further down, or a day with many of them would hide it.
  at: (x) => 20.6 + 12.5 / (1 + Math.exp(-(x - 50) / 11)) + bump(x, -34, 22, 4),
  lane: (x) => Math.max(0.6, 2 - (x + 10) * 0.024),
  grass: (x) => Math.max(0, 1.3 - (x + 10) * 0.027),
};

// The city beyond the water: how high it is over the sea, as [x, wide, high]. First the hill, with its mast on it: three prongs over a crossbar,
// on legs that lean in, as rows from the top down. Then the towers, with one that's thin and pointed and one that's tall and round.
export const CITY = {
  lights: "#ffd48ccc",
  red: "#ff6a5590",
  mast: { x: 76, over: 2, rows: ["#.#.#", "#.#.#", "#####", ".#.#.", ".###.", ".#.#.", "#...#"] },
  hill: [
    [68, 18, 1],
    [74, 9, 2],
  ],
  towers: [
    [84, 14, 1],
    [84, 1, 3],
    [86, 3, 3],
    [87, 1, 7],
    [89, 1, 2],
    [90, 3, 8],
    [91, 1, 9],
    [94, 2, 5],
    [96, 1, 3],
  ],
};

// How the fog's upper edge lies in each of its three layers, `at` ms on the town's clock. It fills what's behind the near hills up to a level,
// so the ridge stands out of it, and pours over where that dips. It drifts and never comes or goes.
const FOG = [
  { over: 0, part: 0.34, pace: 1.1 },
  { over: -2, part: 0.4, pace: 1.6 },
  { over: -5, part: 0.42, pace: 2.2 },
];
const FOG_LEVEL = 46;
export const FOG_FOOT = 14, // Behind the front hill everywhere.
  FOG_TO = 58; // By then it's under the hills that run down to the sea.
export const fogAt = (at, aside = 0, ridge = (x) => LAND.ridge(x + aside)) =>
  FOG.map(({ over, part, pace }, i) => {
    const moved = (at / 1000) * pace;
    const top = (x) =>
      Math.min(FOG_LEVEL - Math.max(0, (x + aside - 14) / 2.4), ridge(x) + 3) +
      over +
      waves(x + moved, [1.6, 97, 0.7 + i * 0.13], [0.9, 37, 1.6]) +
      waves(x - moved / 2, [0.7, 15, 1.2]);
    return { top, part };
  });

// The oaks that are always there, as { land, x, size, seed }.
export const OAKS = [
  ...[-104, -96, 58, 64, 110].map((x, i) => ({ land: "domes", x, size: 1.5 + (i % 2) / 2, seed: i + 1 })),
  ...[-90, -80, 104, 115].map((x, i) => ({ land: "front", x, size: 2.2 + (i % 3) / 2, seed: i + 21 })),
];
