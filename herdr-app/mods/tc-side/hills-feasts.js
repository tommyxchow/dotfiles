// What a holiday puts in the hills: pumpkins by the house, lanterns on a string, a duck on the bay. `things` of a day in shared/holidays.js names them, and hills-scene.js
// draws them with its own light, so each is in the dusk and in the dark as the land is. They hold still, but for a flame or a lamp, which goes up and down like
// the lights on the fir.
//
// To change one: THINGS has each by name, as the pieces it's made of. A piece is rows of letters from its top down, each a cell, and `x` and `y` are its lower left corner. Its letters are in COLORS,
// as [by day, once it's dark] for what has a light in it. `in` says what it stands in: the sky, the bay (with the city), or else the near hill. No Herdr imports, as with the city.

import { chance } from "./hills-chance.js";

export const COLORS = {
  o: "#e07b28", // A pumpkin,
  O: "#c4611c",
  e: ["#4a2410", "#ffd36b"], // with a face,
  g: "#4f7a3a",
  s: "#6b4a34", // Wood.
  n: ["#8c8375", "#9a9184"], // String.
  r: ["#d8322a", "#ff5340"], // A lantern,
  R: ["#e8604a", "#ffc07a"], // lit from inside,
  y: ["#e8b23a", "#ffcf6a"],
  t: ["#2f9c95", "#5fe0d0"],
  w: "#f6f1e6",
  c: "#a8552f", // Clay.
  f: ["#d8a860", "#ffdb80"], // A flame, and its foot, which stays as bright.
  F: ["#c98a4a", "#ffae4a"],
  k: "#1d1a22",
  h: "#d9b45c", // Hay.
  H: "#b98f3e",
  m: ["#f2921d", "#dc7f1e"], // Marigolds.
  M: ["#f8b83a", "#eaa838"],
};
const heart = [".l.l.", "lllll", ".lll.", "..l.."],
  puff = [".lll.", "lllll", ".lll."];
// What comes out of the chimney, which the house has only then, smaller and fainter further up.
const chimney = ({ house, at }, shapes, color) => [
  { x: house + 1, y: at + 7, rows: ["ss", "ss", "ss"] },
  ...shapes.map(([on, up, rows, part]) => ({
    x: house + on,
    y: at + up,
    rows,
    part,
    colors: { l: color },
  })),
];
// A string from the roof to a post, with something hanging on it every few cells.
const garland = ({ house, at, hills }, hangs, every = 4) => {
  const from = house + 9,
    to = house + 27,
    foot = Math.round(hills(to)) - 2,
    top = foot + 10,
    line = (x) => {
      const part = (x - from) / (to - from);
      return Math.round(at + 6 + (top - at - 6) * part - 4 * 2.6 * part * (1 - part));
    },
    string = [];
  for (let x = from; x < to; x++) string.push({ x, y: line(x), rows: ["n"] });
  const all = [];
  for (let x = from + 1, i = 0; x + 3 <= to; x += every, i++) {
    const { rows, colors, glows } = hangs(i);
    all.push({ x, y: line(x + 1) - rows.length, rows, colors, glows });
  }
  return [{ x: to, y: foot, rows: Array(11).fill("s") }, ...string, ...all];
};
// On a post of its own, a little way from the house.
const flag = ({ house, hills }, rows, colors = {}) => {
  const x = house + 13,
    foot = Math.round(hills(x)) - 3;
  return [
    { x, y: foot, rows: Array(15).fill("p"), colors: { p: "#c9c4b8" } },
    { x: x + 1, y: foot + 14 - rows.length, rows, colors, away: -1 },
  ];
};
// On the near hill, `down` from its crest and never as far down as the meadow in front of it.
const on = ({ hills, ground }, x, down = 3) => Math.max(Math.round(ground(x)) + 1, Math.round(hills(x)) - down);
const pumpkins = (at, isLit) => {
  const colors = isLit ? { o: ["#e07b28", "#b3591a"], O: ["#c4611c", "#8f4312"] } : { e: "#c4611c" };
  return [
    { on: 12, down: 4, rows: ["...g...", ".ooOoo.", "oeoOoeo", "ooOoOoo", "oeeeeeo", ".ooOoo."], glows: [8, 5] },
    { on: 20, down: 6, rows: ["..g..", ".oOo.", "oeOeo", "oeeeo", ".oOo."], glows: [6, 4] },
    { on: -5, down: 5, rows: [".g..", "ooOo", "eoeo", "oOoo"], glows: [5, 3] },
  ].map(({ on: x, down, rows, glows }) => ({
    x: at.house + x,
    y: on(at, at.house + x + 2, down),
    rows,
    colors,
    glows: isLit ? [...glows, "#ffb050"] : null,
  }));
};
const STRIPES = ["#e8453c", "#f2913a", "#f6d84a", "#4caf58", "#4a78d8", "#9152c8"];

// Goes over the land on Christmas Eve, on a wheel of its own (draw-sky.mjs).
export const SLEIGH = [
  "..##............#.#......#.#.",
  ".####............##.......##.",
  "#.###....#.......###......###",
  "########.####.#####..#.####..",
  ".########.....####.....####..",
  "#..#..#.#.....#..#.....#..#..",
  ".########.....#..#.....#..#..",
];

/** @type {Record<string, (at: any) => any[]>} */
export const THINGS = {
  "red lanterns": (at) =>
    garland(at, () => ({ rows: [".y.", "rRr", "rRr", "rrr", ".y."], colors: {}, glows: [4, 4, "#ff8a5a"] }), 5),
  // Green and gold ones, as in Cairo.
  "gold lanterns": (at) =>
    garland(
      at,
      (i) => ({
        rows: [".y.", "yLy", "yLy", ".y."],
        colors: { L: i % 2 ? ["#2f9c95", "#8ff0dc"] : ["#b8862c", "#ffe7a0"] },
        glows: [4, 4, "#ffd890"],
      }),
      5,
    ),
  // Let go over the water, the far ones smaller.
  "sky lanterns": ({ aside }) =>
    [
      [18, 57, 1],
      [12, 68, 0],
      [25, 62, 0],
      [44, 57, 0],
      [50, 69, 1],
      [58, 62, 0],
      [63, 75, 1],
      [72, 67, 0],
      [81, 72, 1],
      [90, 63, 0],
    ].map(([x, y, isNear]) => ({
      x: x - aside,
      y,
      rows: isNear ? [".L.", "LLL", "LLL", ".f."] : ["LL", "ff"],
      colors: { L: ["#e8c9a0", "#ff9d4d"] },
      glows: isNear ? [4, 4, "#ffb060"] : [3, 3, "#ffb060"],
      in: "sky",
      isNight: true,
    })),
  hearts: (at) =>
    chimney(
      at,
      [
        [1, 11, heart, 1],
        [6, 18, heart, 0.92],
        [12, 25, heart, 0.8],
      ],
      ["#e8607c", "#ff7f9a"],
    ),
  smoke: (at) =>
    chimney(
      at,
      [
        [0, 11, puff, 0.85],
        [2, 15, ["..lll.", "llllll", ".llll."], 0.6],
        [5, 20, [".lllll.", "lllllll", "..lll.."], 0.36],
      ],
      ["#e9e6e0", "#8f97a8"],
    ),
  rainbow: ({ aside, sea }) =>
    STRIPES.map((color, i) => {
      const far = 37 - i,
        rows = [];
      for (let up = far; up >= 0; up--) {
        let row = "";
        for (let x = -far; x <= far; x++) row += Math.round(Math.hypot(x, up)) === far ? "l" : ".";
        rows.push(row);
      }
      return { x: 32 - far - aside, y: sea, rows, colors: { l: color }, part: 0.5, in: "sky", isDay: true };
    }),
  "pot of gold": (at) => [
    {
      x: at.house + 15,
      y: on(at, at.house + 18, 4),
      rows: ["..yYy..", ".yYyyY.", "kkkkkkk", ".kkkkk.", ".kkkkk.", "..k.k.."],
      colors: { y: ["#f2c230", "#ffd860"], Y: ["#ffe680", "#fff0a8"], k: ["#2c2a33", "#17151d"] },
      glows: [6, 4, "#ffd860"],
    },
  ],
  duck: ({ aside, sea }) => [
    {
      x: 66 - aside,
      y: sea - 17,
      rows: [
        "....ddd....",
        "...ddddd...",
        "...ddkdoo..",
        "...dddddoo.",
        "d...ddd....",
        "dd.ddddddd.",
        "ddddDDDdddd",
        "ddddddDDddd",
        ".ddddddddd.",
      ],
      colors: { d: ["#ffd83a", "#d8b040"], D: ["#eebb22", "#b88c2c"], o: ["#f08a2c", "#c8702c"] },
      in: "bay",
    },
    { x: 68 - aside, y: sea - 19, rows: ["lllllll"], colors: { l: "#ffd83a" }, part: 0.45, in: "bay" },
    { x: 70 - aside, y: sea - 21, rows: ["llll"], colors: { l: "#ffd83a" }, part: 0.28, in: "bay" },
  ],
  eggs: (at) =>
    [
      [-7, 5, "#f29bb8", "#fff2c8"],
      [11, 2, "#8fc8f0", "#ffffff"],
      [14, 8, "#f6d860", "#f08cae"],
      [20, 1, "#b79be8", "#fdf0a8"],
      [23, 7, "#8fdcae", "#ffffff"],
    ].map(([x, down, a, b]) => ({
      x: at.house + Number(x),
      y: on(at, at.house + Number(x), Number(down)),
      rows: [".aa.", "aaaa", "bbbb", "aaaa", ".aa."],
      colors: { a, b },
    })),
  "paper flags": (at) => {
    const colors = ["#e8488c", "#2fa8a0", "#f4c53a", "#7a4fc0", "#f0803a", "#5cb450"];
    return garland(at, (i) => ({ rows: ["lll", "lll", "lll", ".l."], colors: { l: colors[i % colors.length] } }));
  },
  "stars and stripes": (at) =>
    flag(at, ["bwbwrrrrrr", "wbwbwwwwww", "bwbwrrrrrr", "wwwwwwwwww", "rrrrrrrrrr", "wwwwwwwwww", "rrrrrrrrrr"], {
      b: ["#3a56a8", "#4c6cc8"],
      r: ["#cf3a3a", "#e04a42"],
      w: ["#f6f1e6", "#e6e0d4"], // It's lit at night, as one that's left up should be.
    }),
  "rainbow flag": (at) =>
    flag(
      at,
      STRIPES.map((_, i) => String(i).repeat(10)),
      Object.fromEntries([...STRIPES.entries()].map(([i, color]) => [i, [color, `${color}`]])),
    ),
  // On the hill with the mast, as San Francisco has one on Twin Peaks each June.
  "pink triangle": ({ aside, sea }) => [
    {
      x: 92 - aside,
      y: sea + 2,
      rows: ["lllllllll", ".lllllll.", "..lllll..", "...lll...", "....l...."],
      colors: { l: ["#f078ac", "#e874b0"] },
      in: "bay",
    },
  ],
  // In front of the moon.
  bats: ({ moon }) => [
    {
      x: moon.x - 7,
      y: moon.y + 1,
      rows: [".k.......k.", "kkk.k.k.kkk", "kkkkkkkkkkk", "k..kkkkk..k", ".....k....."],
      in: "sky",
      isNight: true,
    },
    { x: moon.x + 1, y: moon.y - 6, rows: ["k..k..k", "kkkkkkk", "k.kkk.k"], in: "sky", isNight: true },
  ],
  // The one that lives on the moon.
  rabbit: ({ moon }) => [
    {
      x: moon.x - 5,
      y: moon.y - 5,
      rows: ["..l.l....", "..l.l....", "..lll....", ".llll....", "..lllll..", "..llllll.", "..lllllll", ".ll.llll."],
      colors: { l: ["#d9a75c", "#c48f4c"] },
      in: "sky",
      isNight: true,
    },
  ],
  "lit pumpkins": (at) => pumpkins(at, true),
  harvest: (at) => [
    ...pumpkins(at, false).slice(0, 2),
    { x: at.house + 27, y: on(at, at.house + 29, 5), rows: ["hhHhhh", "HhhhHh", "hhHhhh", "HhhhhH"] },
  ],
  // In bunches around the skull.
  marigolds: (at) =>
    [-6, 10, 13, 16, 24, 27, 30].map((x, i) => ({
      x: at.house + x,
      y: on(at, at.house + x + 1, 5 + (i % 2) * 2),
      rows: i % 2 ? [".m.", "mMm", ".m."] : [".M.", "MmM", ".M."],
    })),
  // Of sugar, with flowers in its hair.
  "sugar skull": (at) => [
    {
      x: at.house + 17,
      y: on(at, at.house + 20, 5),
      rows: [".mMtMm.", "mMmMmMm", "wwwwwww", "wkkwkkw", "wkpwpkw", "wwwkwww", ".wwwww.", ".wkwkw."],
      colors: { w: ["#f6f1e6", "#e8e0d0"], p: ["#e8488c", "#ff6aa8"] },
      glows: [7, 5, "#ffb860"],
    },
  ],
  candles: (at) =>
    [-9, 9, 26, 33].map((x, i) => ({
      x: at.house + x,
      y: on(at, at.house + x, 3 + (i % 2) * 2),
      rows: ["f", "w", "w"],
      glows: [4, 3, "#ffb860"],
    })),
  // Clay lamps along the hill's crest.
  lamps: (at) =>
    Array.from({ length: 11 }, (_, i) => {
      const x = at.house - 9 + i * 5;
      return x > at.house - 3 && x < at.house + 9
        ? { x, y: at.at - 3, rows: [".f.", ".F.", "ccc"], glows: [4, 3, "#ffb860"] }
        : { x, y: on(at, x + 1, 3), rows: [".f.", ".F.", "ccc"], glows: [4, 3, "#ffb860"] };
    }),
  "marigold string": (at) => garland(at, (i) => ({ rows: [i % 2 ? "m" : "M", i % 2 ? "M" : "m"], colors: {} }), 2),
  // As large as the one on Union Square is beside people, with one more candle lit each night, from the right.
  menorah: (at) => {
    const x = at.house + 30,
      row = (what) => Array.from({ length: 9 }, (_, i) => what(i)).join("."),
      isOn = (i) => i === 4 || (i > 4 ? 8 - i : 7 - i) < at.nth;
    return [
      {
        x,
        y: on(at, x + 8, 2),
        rows: [
          "........f........",
          row((i) => (i === 4 ? "w" : isOn(i) ? "f" : ".")),
          row((i) => (i === 4 || isOn(i) ? "w" : ".")),
          row(() => "y"),
          "y".repeat(17),
          "........y........",
          "........y........",
          ".......yyy.......",
        ],
        colors: { y: ["#c9952c", "#c08f38"], w: ["#f6f1e6", "#e8dcc0"], f: ["#d9a93c00", "#ffdb80"] },
        glows: [11, 7, "#ffc870"],
      },
    ];
  },
  // Along the roof.
  "house lights": ({ house, at }) =>
    [
      [-1, 5],
      [1, 5],
      [3, 5],
      [5, 5],
      [7, 5],
      [9, 5],
      [0, 6],
      [8, 6],
      [2, 7],
      [6, 7],
    ].map(([x, up], i) => ({
      x: house + x,
      y: at + up,
      rows: ["f"],
      colors: {
        f: [
          ["#c8453c", "#ff6a55"],
          ["#4f9a52", "#7dff9a"],
          ["#d8a83a", "#ffdb70"],
          ["#4a78b8", "#8fd0ff"],
        ][i % 4],
      },
    })),
};

// All of a day's pieces, each letter of theirs with its cells as { x, y } and its color by day and once it's dark.
export function* piecesOf(names, at) {
  for (const name of names)
    for (const { x, y, rows, colors = {}, part = 1, glows = null, in: where = "hill", isNight, isDay } of THINGS[name](
      at,
    )) {
      const all = { ...COLORS, ...colors },
        letters = new Map();
      for (const [i, row] of rows.entries())
        for (const [on, letter] of [...row].entries()) {
          if (letter === ".") continue;
          if (!letters.has(letter)) letters.set(letter, []);
          letters.get(letter).push({ x: x + on, y: y + rows.length - 1 - i });
        }
      yield {
        where,
        part,
        isNight,
        isDay,
        glow: glows && { x: x + Math.floor(rows[0].length / 2), y: y + Math.floor(rows.length / 2), rings: glows },
        letters: [...letters].map(([letter, cells]) => {
          const [day, night = null] = [all[letter]].flat();
          return { cells, day, night, isFlame: letter === "f" };
        }),
      };
    }
}
