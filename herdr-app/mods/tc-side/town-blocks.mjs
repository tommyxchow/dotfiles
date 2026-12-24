// Builds the shipped card's town (town.js) out of little blocks, the ones the characters are made of, for town-light.mjs to light.
// Everything is a block of one color in a box of them: `x` to the right, `y` up from the ground and `z` away from you.

import { GROUND, ROCKET_BASE, SLOPE, STEP, chance } from "./town.js";

// The box, with room at the left and right for what's looked at from the side. Its depth goes by how deep the water and the quay are.
export const BOX = { wide: 250, tall: 136, left: 26, under: GROUND + 1, behind: 62 };
// What a block is, which says how light meets it (town-light.mjs).
export const KIND = { air: 0, solid: 1, window: 2, flame: 3, water: 4, lamp: 5, smoke: 6, glows: 7, fresh: 8, far: 9 };

// The characters. # is the body and o an eye, and Claude is all # but that.
const CLAUDE = {
  L: {
    stands: [
      "..############..",
      "..############..",
      "..##o######o##..",
      "..##o######o##..",
      "################",
      "################",
      "..############..",
      "..############..",
      "...#.#....#.#...",
      "...#.#....#.#...",
    ],
    cheers: [
      "##............##",
      "##............##",
      "##............##",
      "##.##########.##",
      "####ooo##ooo####",
      "####o#o##o#o####",
      "####o#o##o#o####",
      "..############..",
      "..############..",
      "...#.#....#.#...",
      "...#.#....#.#...",
    ],
    naps: [
      "..############..",
      "..############..",
      "################",
      "################",
      "..#ooo####ooo#..",
      "..############..",
      "..############..",
    ],
  },
  M: {
    stands: [
      ".##########.",
      ".##########.",
      ".##o####o##.",
      ".##o####o##.",
      "############",
      ".##########.",
      "..#.#..#.#..",
      "..#.#..#.#..",
    ],
    cheers: [
      "##........##",
      "##........##",
      "##.######.##",
      "############",
      "###o####o###",
      "###o####o###",
      ".##########.",
      "..#.#..#.#..",
      "..#.#..#.#..",
    ],
    naps: [".##########.", ".##########.", "############", ".#oo####oo#.", ".##########."],
  },
  S: {
    stands: [".######.", ".#o##o#.", "########", ".######.", ".#.##.#."],
    cheers: ["#......#", "#.####.#", "##o##o##", ".######.", ".######.", ".#.##.#."],
    naps: [".######.", "########", ".oo##oo.", ".######."],
  },
};
// OpenCode's face is the dark part, and its eyes are #.
const OPENCODE = {
  L: {
    stands: [
      "############",
      "############",
      "##oooooooo##",
      "##oooooooo##",
      "##oo#oo#oo##",
      "##oo#oo#oo##",
      "##oooooooo##",
      "############",
      "############",
      "..##....##..",
      "..##....##..",
    ],
    naps: [
      "############",
      "############",
      "##oooooooo##",
      "##o##oo##o##",
      "##oooooooo##",
      "############",
      "############",
    ],
  },
  M: {
    stands: ["##########", "#oooooooo#", "#oo#oo#oo#", "#oo#oo#oo#", "#oooooooo#", "##########", ".##....##."],
    naps: ["##########", "#oooooooo#", "#o##oo##o#", "#oooooooo#", "##########"],
  },
  S: {
    stands: ["########", "#oooooo#", "#o#oo#o#", "#oooooo#", "########", ".##..##."],
    naps: ["########", "#oooooo#", "#oo##oo#", "########"],
  },
};
const DEEP = { L: 6, M: 4, S: 3 };
// What they wear on a holiday, by its name in holidays.js: rows of a drawing with the colors of its letters, and how far in it sits.
const HATS = {
  Christmas: {
    colors: { r: "#cf3f35", w: "#f6f3ea" },
    L: ["...rrrr...", "..rrrrrrr.", ".rrrrrrrww", ".rrrrrr.ww", "wwwwwwww.."],
    M: ["..rrr..", ".rrrrrw", "wwwwww."],
    S: [".rr.", "wwww"],
  },
};

const PLASTER = ["#a8604a", "#c7a478", "#6f8798", "#7f9a7d", "#d6c6a4", "#8a6f7d"],
  ROOFS = ["#7d4638", "#4d5a68", "#5e4a48"],
  STONE = "#b0aa9c",
  SNOW = "#eef3f7",
  STEEL = "#c3432b";
const shade = (color, by) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.max(0, Math.min(255, Math.round(parseInt(color.slice(at, at + 2), 16) * by)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
// A window's light, a little different in each.
const warm = (luck) => [1, 0.55 - luck * 0.14, 0.2 - luck * 0.09];
const times = (color, by) => color.map((one) => one * by);

// Cloudy numbers from 0 to 1 that change slowly, for smoke and fog.
function cloudy(x, y, z) {
  const at = (a, b, c) => {
    const [i, j, k] = [a, b, c].map(Math.floor),
      [u, v, w] = [a - i, b - j, c - k].map((t) => t * t * (3 - 2 * t)),
      corner = (p, q, r) => chance((i + p) * 57 + (k + r) * 131, j + q),
      mix = (one, two, by) => one + (two - one) * by,
      side = (r) => mix(mix(corner(0, 0, r), corner(1, 0, r), u), mix(corner(0, 1, r), corner(1, 1, r), u), v);
    return mix(side(0), side(1), w);
  };
  return at(x / 7, y / 9, z / 7) * 0.5 + at(x / 3.1, y / 3.1, z / 3.1) * 0.34 + at(x / 1.3, y / 1.3, z / 1.3) * 0.16;
}

class Blocks {
  constructor(deep, isDay) {
    this.deep = deep;
    this.isDay = isDay;
    this.all = new Uint8Array(BOX.wide * BOX.tall * deep * 4);
    this.lights = [];
  }
  // Where a block is in `all`, or -1 outside the box.
  index(x, y, z) {
    const [i, j, k] = [Math.round(x) + BOX.left, Math.round(y) + BOX.under, Math.round(z)];
    return i < 0 || j < 0 || k < 0 || i >= BOX.wide || j >= BOX.tall || k >= this.deep
      ? -1
      : ((k * BOX.tall + j) * BOX.wide + i) * 4;
  }
  kindAt(x, y, z) {
    const i = this.index(x, y, z);
    return i < 0 ? KIND.air : this.all[i + 3];
  }
  put(x, y, z, color, kind = KIND.solid) {
    const i = this.index(x, y, z);
    if (i < 0) return;
    if (kind !== KIND.air)
      for (let c = 0; c < 3; c++) this.all[i + c] = parseInt(color.slice(1 + 2 * c, 3 + 2 * c), 16);
    this.all[i + 3] = kind;
  }
  // `color` can be a function of where in the box a block is.
  box([x, y, z], [wide, tall, deep], color, kind) {
    for (let k = 0; k < deep; k++)
      for (let j = 0; j < tall; j++)
        for (let i = 0; i < wide; i++)
          this.put(x + i, y + j, z + k, typeof color === "function" ? color(i, j, k) : color, kind);
  }
  // A light as big as a window, that shines toward you. `isFresh` is one that wasn't lit yet the last time you looked.
  light([x, y, z], [wide, tall], color, isFresh = false) {
    this.lights.push([
      ...[x + BOX.left + wide / 2, y + BOX.under + tall / 2, z, wide / 2, tall / 2],
      ...color,
      isFresh ? 1 : 0,
    ]);
  }
  topAt(x, z) {
    for (let y = 70; y >= -BOX.under; y--) if (this.kindAt(x, y, z)) return y;
    return -BOX.under;
  }
}

// The water, the quay before the houses, and low hills with trees behind them.
function land(b, { front, water, most }) {
  const all = (z, deep, color, kind, y = -1, tall = 1) => b.box([-BOX.left, y, z], [BOX.wide, tall, deep], color, kind),
    HILLS = 14,
    BACK = 46;
  all(0, b.deep, "#1b2c36", KIND.water, -BOX.under);
  all(water, front + BACK - water, "#6b6d6b", KIND.solid, 1 - BOX.under, BOX.under - 1);
  all(water, 1, "#9a9a92");
  all(water + 1, front + HILLS - water - 1, (i, _j, k) =>
    shade(most ? "#66686a" : "#77797a", 0.93 + chance(i >> 1, k >> 1) * 0.1),
  );
  for (let z = front + HILLS; z < front + BACK; z++)
    for (let x = -BOX.left; x < BOX.wide - BOX.left; x++) {
      const far = (z - front - HILLS) / (BACK - HILLS),
        high = Math.round(far * far * 6 + 2.4 * Math.sin(x / 21 + 1) * far + 1.5 * Math.sin(x / 8 + z / 9) * far);
      for (let y = Math.min(-1, high - 3); y <= Math.max(-1, high); y++)
        b.put(x, y, z, shade("#4a614b", 0.86 + chance(x, z) * 0.2));
    }
}

function pine(b, x, z, tall, y = b.topAt(x, z) + 1) {
  b.box([x, y, z], [1, 2, 1], "#4a382c");
  for (let j = 0; j < tall; j++) {
    const r = Math.max(0.4, tall * 0.34 * (1 - j / tall) * [1.12, 0.92, 0.74][j % 3]);
    for (let i = -5; i <= 5; i++)
      for (let k = -5; k <= 5; k++)
        if (i * i + k * k <= r * r + 0.4)
          b.put(x + i, y + 2 + j, z + k, shade("#3f6a4c", 0.82 + chance(x + i, j * 7 + k) * 0.32));
  }
}
function lamp(b, x, z) {
  b.box([x, 0, z], [1, 11, 1], "#2a2d30");
  b.box([x - 1, 11, z - 1], [3, 2, 3], b.isDay ? "#cfd3cf" : "#ffd48a", b.isDay ? KIND.solid : KIND.lamp);
  b.box([x - 1, 13, z - 1], [3, 1, 3], "#2a2d30");
  if (!b.isDay) b.light([x - 1, 11, z - 1.05], [3, 2], times(warm(0), 13));
}

// Far behind the town: a long red bridge, small and pale for how far it is, with low fog around its feet.
const TOWERS = [112, 172];
function bridge(b, front) {
  const z = front + 52,
    deck = 18,
    top = 39,
    [one, two] = TOWERS,
    middle = (one + two) / 2,
    steel = (by = 1) => shade(STEEL, by);
  b.box([-BOX.left, deck, z], [BOX.wide, 1, 5], (i) => steel(i % 6 ? 0.62 : 0.74), KIND.far);
  // A cable hangs between the towers, and falls to the road on either side of them.
  const beside = (away) => top - (away / 54) * (top - deck),
    cable = (x) =>
      x < one
        ? beside(one - x)
        : x > two
          ? beside(x - two)
          : deck + 3 + (top - deck - 3) * ((x - middle) / (two - middle)) ** 2;
  for (let x = -BOX.left; x < BOX.wide - BOX.left; x++) {
    const y = Math.round(cable(x));
    if (y > deck)
      for (const side of [z, z + 4]) {
        b.put(x, y, side, steel(0.9), KIND.far);
        if (side === z && x % 4 === 0) b.box([x, deck + 1, side], [1, y - deck - 1, 1], steel(0.42), KIND.far);
      }
    if (!b.isDay && (x + 500) % 12 === 0) b.put(x, deck + 1, z, "#ffd9a0", KIND.lamp);
  }
  for (const x of TOWERS) {
    for (const side of [z, z + 4]) {
      b.box([x - 1, -3, side], [3, deck + 10, 1], steel(), KIND.far);
      b.box([x, deck + 7, side], [2, top - deck - 6, 1], steel(1.06), KIND.far);
    }
    for (const y of [deck + 5, deck + 12, top - 1]) b.box([x, y, z], [2, 1, 5], steel(0.92), KIND.far);
    b.put(x, top + 1, z, "#ff5a48", KIND.lamp);
  }
  fog(b, front);
}
function fog(b, front) {
  for (let z = front + 47; z < b.deep; z++)
    for (let x = -BOX.left; x < BOX.wide - BOX.left; x++)
      for (let y = -3; y < 26; y++) {
        const i = b.index(x, y, z);
        if (i < 0 || b.all[i + 3]) continue;
        const thick = 1.4 - y / 18 - (1 - cloudy(x / 2.4, y * 1.3, z / 2)) * 1.1;
        if (thick > 0.05) b.all.set([Math.min(16, Math.ceil(thick * 14)), 0, 0, KIND.smoke], i);
      }
}

// A house or a tower for one hour, with a row of lit windows for each thing. `isTallest` gets a crown in steps.
function building(b, one, { size, floor }, front, { fresh, isTallest }) {
  const { x, wide, hour, base, items, isLow } = one,
    luck = (n) => chance(hour, n),
    isHouse = size === "L",
    wall = isHouse ? PLASTER[2 + Math.floor(luck(5) * 3)] : PLASTER[Math.floor(luck(5) * PLASTER.length)],
    roof = ROOFS[Math.floor(luck(9) * ROOFS.length)],
    tall = items.length * floor + base + (isHouse ? 6 : 1),
    deep = isHouse ? 15 : 11,
    inset = isHouse ? 2 : 0;
  b.box([x + inset, 0, front], [wide - 2 * inset, tall, deep], (i, j, k) =>
    shade(wall, 0.93 + chance(i * 3 + k, j) * 0.12),
  );

  let top = tall;
  if (isLow) {
    const rows = isHouse ? 7 : 4;
    for (let j = 0; j < rows; j++) {
      const across = isHouse ? Math.round(j * 0.9) : j,
        back = Math.floor(j * 0.6);
      b.box([x - 1 + across, tall + j, front - 1 + back], [wide + 2 - across * 2, 1, deep + 2 - back * 2], (i, _j, k) =>
        shade(roof, 0.86 + chance(i + j, k) * 0.24),
      );
    }
    top += rows;
    if (isHouse) {
      b.box([x + wide - 7, tall + 1, front + 5], [3, 10, 3], "#8a5a4a");
      b.box([x + wide - 8, tall + 11, front + 4], [5, 1, 5], "#b8b2a4");
    }
  } else {
    b.box([x - 1, tall, front - 1], [wide + 2, 1, deep + 2], shade(wall, 1.24));
    b.box([x, tall, front], [wide, 1, deep], "#6a6c6c");
    top += 1;
    if (isTallest) crown(b, x, top, front + 5, wide, wall);
    else if (luck(14) > 0.45) waterTower(b, luck(15) > 0.5 ? x + wide - 3 : x + 2, top, front + deep - 4, size);
  }

  const panes = isHouse
    ? [
        [x + 4, 5],
        [x + wide - 9, 5],
      ]
    : wide >= 15
      ? [
          [x + 2, 3],
          [x + Math.floor((wide - 3) / 2), 3],
          [x + wide - 5, 3],
        ]
      : wide <= 9
        ? [
            [x + 1, 2],
            [x + wide - 3, 2],
          ]
        : [
            [x + (wide > 10 ? 2 : 1), 3],
            [x + wide - (wide > 10 ? 5 : 4), 3],
          ];
  items.forEach(({ id }, j) => {
    const newest = one.isLast && j === items.length - 1,
      isFresh = fresh.has(id),
      y = base + j * floor + (isHouse ? 4 : 1),
      high = isHouse ? 6 : Math.max(2, floor - 2);
    panes.forEach(([left, across], n) => {
      const its = chance(hour * 31 + j, n + 20),
        glass = newest ? "#ffe2ae" : its > 0.6 ? "#ff9340" : "#ffab52";
      b.box([left, y, front], [across, high, 1], null, KIND.air);
      b.box([left, y, front + 1], [across, high, 1], glass, isFresh ? KIND.fresh : KIND.window);
      b.light(
        [left, y, front + 0.98],
        [across, high],
        times(newest ? [1, 0.84, 0.56] : warm(its), newest ? 11 : 7.5),
        isFresh,
      );
      if (isHouse) {
        b.box([left + 2, y, front], [1, high, 1], "#e8e0cc");
        b.box([left, y + 3, front], [across, 1, 1], "#e8e0cc");
        b.box([left - 1, y - 1, front - 1], [across + 2, 1, 1], shade(wall, 1.3));
      } else if (floor > 3) b.box([left, y - 1, front - 1], [across, 1, 1], shade(wall, 1.3));
    });
  });
  doorway(b, one, front, wall, isHouse);
  return top;
}

// Stone steps up to the door, as wide as it and one more on each side. Under a taller one there's a dark shop beside the door.
function doorway(b, { x, wide, hour, isLow }, front, wall, isHouse) {
  const steps = (left, across, high) => {
    for (let j = 0; j < high; j++)
      b.box([left - 1, j, front - high + j], [across + 2, 1, high - j], shade(STONE, 0.94 + j * 0.08));
  };
  if (isHouse) {
    const left = x + Math.floor((wide - 3) / 2);
    b.box([left, 3, front], [3, 7, 1], "#3a2c24");
    b.box([left - 1, 3, front - 1], [1, 8, 1], shade(wall, 1.25));
    b.box([left + 3, 3, front - 1], [1, 8, 1], shade(wall, 1.25));
    b.box([left, 10, front - 1], [3, 1, 1], shade(wall, 1.25));
    b.put(left + 2, 6, front - 1, "#e8b85c");
    steps(left, 3, 3);
    for (const side of [left - 2, left + 4]) b.box([side, 0, front - 3], [1, 4, 1], "#2f2b2a");
    return;
  }
  const atRight = chance(hour, 12) > 0.5,
    door = x + (atRight ? wide - 4 : 2);
  if (isLow) {
    steps(door, 2, 2);
    b.box([door, 1, front], [2, 4, 1], "#33281f");
  } else b.box([door, 0, front], [2, 4, 1], "#33281f");
  if (wide <= 9) return;
  const shop = atRight ? x + 2 : x + 5,
    across = wide - 7;
  b.box([shop, 1, front], [across, 2, 1], null, KIND.air);
  b.box([shop, 1, front + 1], [across, 2, 1], "#2a3138");
  b.box([shop, 4, front - 2], [across, 1, 2], (i) => (i % 2 ? "#e9e2cf" : "#b5523f"));
}

function waterTower(b, x, y, z, size) {
  const r = size === "S" ? 1.5 : 2.2,
    out = Math.floor(r),
    legs = size === "S" ? 4 : 5,
    tall = size === "S" ? 4 : 5;
  for (const [i, k] of [
    [-out, -out],
    [out, -out],
    [-out, out],
    [out, out],
  ])
    b.box([x + i, y, z + k], [1, legs, 1], "#3a3532");
  for (let j = 0; j < tall + 2; j++) {
    const its = j < tall ? r : r - (j - tall + 1) * 0.9;
    for (let i = -3; i <= 3; i++)
      for (let k = -3; k <= 3; k++)
        if (i * i + k * k <= its * its + 0.3)
          b.put(
            x + i,
            y + legs + j,
            z + k,
            shade(j < tall ? "#8a6446" : "#4b4744", 0.9 + chance(i * 5 + k, j < tall ? 1 : j) * 0.2),
          );
  }
}
function crown(b, x, y, z, wide, wall) {
  let up = y;
  for (let step = 1; wide - 2 * step >= STEP.least; step++) {
    const across = wide - 2 * step,
      tall = step === 1 ? STEP.first : STEP.tall;
    b.box([x + step, up, z + step - 1], [across, tall, Math.max(2, 7 - 2 * step)], (i, j) =>
      shade(wall, j === tall - 1 ? 1.28 : i % 2 ? 0.86 : 1.06),
    );
    up += tall;
  }
  b.box([x + Math.floor(wide / 2), up, z + 2], [1, STEP.mast, 1], "#c9cdd0");
}

function character(b, { app, pose, size, x, y, z, wears }) {
  const isOpen = app === "opencode",
    its = (isOpen ? OPENCODE : CLAUDE)[size],
    art = its[pose] ?? its.stands,
    left = Math.round(x - art[0].length / 2),
    tone = isOpen ? "#e9e6da" : "#ee8a64",
    legs = pose === "naps" ? 0 : 2;
  art.forEach((row, j) => {
    const high = y + art.length - 1 - j;
    [...row].forEach((what, i) => {
      if (what === ".") return;
      for (let k = 0; k < DEEP[size]; k++) {
        // Only its front and back legs, with air between them.
        if (j >= art.length - legs && k > 0 && k < DEEP[size] - 1) continue;
        const isEye = what === "o" && (isOpen || (k === 0 && pose !== "turned"));
        b.put(left + i, high, z + k, isEye ? (isOpen ? "#2a2927" : "#17120f") : tone, isEye ? KIND.solid : KIND.glows);
      }
    });
  });
  // It's dark under it, or snow behind its legs looks like teeth.
  if (legs) {
    const feet = [...art.at(-1)].flatMap((what, i) => (what === "." ? [] : [i]));
    b.box([left + feet[0], y, z + DEEP[size] - 1], [feet.at(-1) - feet[0] + 1, legs, 1], (i, j) =>
      art[art.length - 1 - j][feet[0] + i] === "." ? "#3a2a26" : tone,
    );
  }
  const hat = HATS[wears];
  if (!hat) return;
  const cheers = pose === "cheers" && !isOpen,
    over = left + (size === "L" ? 5 : size === "M" ? (cheers ? 3 : 5) : cheers ? 2 : 3) - (isOpen ? 1 : 0),
    on = y + art.length - (cheers ? (size === "L" ? 3 : size === "M" ? 2 : 1) : 0);
  hat[size].forEach((row, j) =>
    [...row].forEach((what, i) => {
      if (what !== ".")
        for (let k = 0; k < DEEP[size]; k++) b.put(over + i, on + hat[size].length - 1 - j, z + k, hat.colors[what]);
    }),
  );
}

// The rocket, with a character at its window. `base` is how high its nozzle is.
const HULL = [0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3];
const FLAME = [2, 2.5, 3, 3, 2.8, 2.5, 2.2, 1.8, 1.5, 1.2, 1, 0.5];
const GREEN = "#a9bf45";
function rocket(b, x, base, z) {
  HULL.forEach((r, j) => {
    for (let i = -r; i <= r; i++)
      for (let k = -r; k <= r; k++)
        if (i * i + k * k <= r * r + r * 0.4)
          b.put(x + i, base + HULL.length - j, z + k, j < 7 || j === 17 ? GREEN : "#f4f1e8");
  });
  for (let i = -3; i <= 3; i++)
    for (let j = -2; j <= 2; j++) {
      if (Math.abs(i) + Math.abs(j) > 4) continue;
      const isRim = Math.abs(i) === 3 || Math.abs(j) === 2,
        isEye = j === 0 && Math.abs(i) === 1;
      b.put(
        x + i,
        base + HULL.length - 11 + j,
        z - 5,
        isRim ? "#7d878c" : isEye ? "#17120f" : "#ee8a64",
        isRim || isEye ? KIND.solid : KIND.glows,
      );
    }
  for (const [across, back] of [
    [1, 0],
    [-1, 0],
    [0, 1],
  ])
    for (let j = 0; j < 8; j++)
      for (let out = 4; out <= 4 + Math.min(4, j * 0.62); out++)
        if (!(j > 6 && out < 6)) b.put(x + across * out, base + 8 - j, z + back * out, GREEN);
  for (let i = -2; i <= 2; i++)
    for (let k = -2; k <= 2; k++) if (i * i + k * k < 6) b.put(x + i, base, z + k, "#3b4045");
  FLAME.forEach((r, j) => {
    for (let i = -3; i <= 3; i++)
      for (let k = -3; k <= 3; k++) {
        const far = i * i + k * k;
        if (far > r * r) continue;
        const color = far < r * r * 0.35 && j < 8 ? "#fff3c8" : j < 6 ? "#ffcf6a" : "#ff9238";
        b.put(x + i, base - 1 - j, z + k, color, KIND.flame);
      }
  });
}
// Its smoke has no surface: each block holds how thick it is there and how near the flame, and the light scatters through it. `from`
// is where the column starts, or null for only what lies on the ground.
function smoke(b, x, z, from, size) {
  const lumps = [];
  if (from !== null)
    for (let i = 0, y = from; y > 6; i++) {
      const down = (from - y) / from,
        r = 2.3 + down * 4.8 + chance(i, 101) * (0.8 + down * 2.6),
        turn = i * 2.4 + chance(i, 102) * 2;
      lumps.push([x + Math.cos(turn) * down * 3.4, y, z + Math.sin(turn) * down * 3.4, r]);
      if (i % 2) lumps.push([x - Math.cos(turn) * (1 + down * 4.8), y - r * 0.4, z - Math.sin(turn) * 2, r * 0.72]);
      y -= r * (0.4 + chance(i, 103) * 0.3);
    }
  const reach = size === "S" ? 17 : 24;
  for (let i = 0; i < 30; i++) {
    const turn = chance(i, 95) * Math.PI * 2,
      out = Math.sqrt(chance(i, 96)),
      r = 4 + (1 - out) * 5 + chance(i, 97) * 2.2;
    lumps.push([
      x + Math.cos(turn) * out * reach * 0.86,
      r * 0.5 + (1 - out) * 4,
      z - 3 + Math.sin(turn) * out * 10,
      r,
    ]);
  }
  // How deep in the cloud each block is, from 1 in the middle of a lump to 0 at its edge. Past -0.17 there's none, whatever it adds.
  const NONE = -0.17,
    top = (from ?? 14) + 6,
    near = new Map();
  for (const [a, c, d, r] of lumps) {
    const far = r * (1 - NONE),
      over = (at, least, most) => [Math.max(least, Math.ceil(at - far)), Math.min(most, Math.floor(at + far))];
    const [x0, x1] = over(a, Math.round(x) - 42, x + 41),
      [y0, y1] = over(c, 0, top - 1),
      [z0, z1] = over(d, Math.max(0, z - 24), z + 21);
    for (let k = z0; k <= z1; k++)
      for (let y = y0; y <= y1; y++)
        for (let i = x0; i <= x1; i++) {
          const is = 1 - Math.hypot(i - a, y - c, k - d) / r,
            at = b.index(i, y, k);
          if (at >= 0 && is >= NONE && !(near.get(at)?.is >= is)) near.set(at, { is, i, y, k });
        }
  }
  for (const [at, { is, i, y, k }] of near) {
    if (b.all[at + 3]) continue;
    const thick = (is + 0.3) * 2.2 - (1 - cloudy(i, y, k)) * 1.7;
    if (thick <= 0.3) continue;
    const heat =
      from === null
        ? 0.6 * Math.exp(-Math.abs(i - x) / 5)
        : 0.95 * Math.exp(-Math.max(0, from + 2 - y) / 11) + 0.05 * Math.exp(-Math.abs(i - x) / 22);
    b.all.set([Math.min(255, Math.round(thick * 255)), Math.min(255, Math.round(255 * heat)), 0, KIND.smoke], at);
  }
}

// Snow lies on whatever faces the sky, and some is still falling.
function snow(b, { front, water, ground, high, most, buildings }) {
  const lies = [];
  for (let z = water; z < front + 46; z++)
    for (let x = -BOX.left; x < BOX.wide - BOX.left; x++) {
      let y = 110;
      while (y > -BOX.under && !b.kindAt(x, y, z)) y--;
      if (b.kindAt(x, y, z) === KIND.solid) lies.push([x, y + 1, z, z > front + 13 && chance(x, z) > 0.6 ? 2 : 1]);
    }
  for (const [x, y, z, deep] of lies)
    for (let j = 0; j < deep; j++) b.put(x, y + j, z, shade(SNOW, 0.97 + chance(x, z) * 0.04));
  // It hangs over some edges.
  for (const one of buildings)
    for (let i = 0; i < one.wide; i++)
      if (chance(one.hour * 9 + i, 5) > 0.45) b.put(one.x + i, one.top - 1, front - 2, SNOW);
  // None is still in the air where a picture is taken over an hour.
  for (let i = 0; i < (most ? 0 : 130); i++) {
    const x = Math.floor(chance(i, 50) * 236) - 20,
      y = 14 + Math.floor(chance(i, 51) * (high - 14)),
      z = 2 + Math.floor(chance(i, 52) * (front + 40)),
      up = y + GROUND + SLOPE[1] * z,
      isInWords = up > high - 30 && x + SLOPE[0] * (z - front) < 120;
    if (!b.kindAt(x, y, z) && up > ground + 6 && !isInWords) b.put(x, y, z, "#ffffff", KIND.glows);
  }
}

// `scene` is what `townOf` made of the day, with the characters that did each thing. `fresh` is what shipped since you last looked,
// `crew` the programs of the sessions that shipped, for the day they all come out, and `wears` a holiday's name. By day the lamps are off.
// With `isReady` it's the town right before the launch, with nothing on the pad.
export function build(
  scene,
  { fresh = new Set(), crew = [], wears = null, isSnowy = false, isDay = false, isReady = false } = {},
) {
  const { size, buildings, crowned, parks, pad, water, front, most } = scene,
    b = new Blocks(front + BOX.behind, isDay);
  land(b, scene);
  bridge(b, front);
  for (let i = 0; i < 74; i++)
    pine(
      b,
      Math.round(-24 + chance(i, 80) * 246),
      Math.round(front + 19 + chance(i, 81) * 24),
      // Lower ones where the bridge and a low sun stand behind them.
      (chance(i, 80) > 0.45 ? 4 : 6) + Math.floor(chance(i, 82) * 5),
    );
  for (const one of buildings) one.top = building(b, one, scene, front, { fresh, isTallest: one === crowned });

  parks.forEach(({ x, wide }, i) => {
    const middle = Math.round(x + wide / 2),
      by = front - 3;
    if (wide > 24) {
      lamp(b, middle, by);
      pine(b, middle - 11, front + 5, 16, 0);
      pine(b, middle + 11, front + 6, 13, 0);
      pine(b, middle + 4, front + 11, 10, 0);
    } else if (wide > 11) {
      lamp(b, middle - 3, by);
      pine(b, middle + 4, front + 5, 12, 0);
    } else if (wide > 5) pine(b, middle, front + 5, 11 + Math.floor(chance(i, 90) * 3), 0);
  });

  if (isSnowy) {
    snow(b, scene);
    for (const one of buildings) one.top += 1;
  }
  for (const { x, wide, top, items, isLast, naps, hasWho } of buildings)
    if (hasWho)
      character(b, {
        app: items.at(-1).app,
        pose: isLast ? "cheers" : naps ? "naps" : "stands",
        size,
        x: x + wide / 2,
        y: top,
        z: front + 2,
        wears,
      });
  // On the water's edge, some with their arms up and some turned around to watch it go up.
  if (most)
    crew.slice(0, 9).forEach((app, i) => {
      const z = water + 2 + Math.floor(chance(i, 41) * 3) * 3,
        mood = chance(i, 40);
      character(b, {
        app,
        pose: mood > 0.84 ? "turned" : mood < 0.3 ? "cheers" : "stands",
        size: "M",
        x: 14 + i * 20.8 + (chance(i, 42) - 0.5) * 6 + (front - z) * SLOPE[0],
        y: isSnowy ? 1 : 0,
        z,
        wears,
      });
    });

  let flame = null;
  if (pad !== null && !isReady) {
    const x = Math.round(pad),
      z = front + 6;
    if (most) smoke(b, x, z, null, size);
    else {
      rocket(b, x, ROCKET_BASE, z);
      smoke(b, x, z, ROCKET_BASE - 9, size);
    }
    // One long photo of it has its light all the way up.
    flame = {
      at: [x + BOX.left + 0.5, (most ? 4 : ROCKET_BASE - 11) + BOX.under, z + 0.5],
      long: most ? 60 : 9,
    };
  }
  return { blocks: b.all, deep: b.deep, lights: b.lights, flame };
}
// The rocket by itself, where `built` has it, for the card to move.
export function rocketOf({ pad, front }, built) {
  const b = new Blocks(built.deep, false);
  rocket(b, Math.round(pad), ROCKET_BASE, front + 6);
  return { ...built, blocks: b.all };
}
