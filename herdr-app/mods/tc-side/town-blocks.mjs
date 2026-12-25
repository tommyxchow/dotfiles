// Builds the shipped card's town (town.js) out of little blocks, for town-light.mjs to light: the water and the hills, the houses, the bridge and
// the rocket. Its characters are in town-crew.mjs, and what a season changes in town-seasons.mjs.

import { BOX, Blocks, KIND, shade, times, warm } from "./town-box.mjs";
import { character } from "./town-crew.mjs";
import { SEASONS, litter, parasol, sillOf, snow } from "./town-seasons.mjs";
import { CHIMNEY, STANDS, chimney, plume, strung } from "./town-stands.mjs";
import { GROUND, LANE, PETS, ROCKET_BASE, SLOPE, STEP, chance } from "./town.js";

const PLASTER = ["#a8604a", "#c7a478", "#6f8798", "#7f9a7d", "#d6c6a4", "#8a6f7d"],
  ROOFS = ["#7d4638", "#4d5a68", "#5e4a48"],
  STONE = "#b0aa9c",
  STEEL = "#c3432b";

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

// The water, the quay before the houses, and low hills with trees behind them.
function land(b, { front, water, most, isStrip }, { paving, hills }) {
  const all = (z, deep, color, kind, y = -1, tall = 1) => b.box([-BOX.left, y, z], [BOX.wide, tall, deep], color, kind),
    HILLS = 14,
    BACK = 46;
  // In the sidebar's low picture it's a block higher, or what shows there would be the quay's wall and its reflection.
  all(0, b.deep, "#1b2c36", KIND.water, -BOX.under, isStrip ? 2 : 1);
  all(water, front + BACK - water, "#6b6d6b", KIND.solid, 1 - BOX.under, BOX.under - 1);
  all(water, 1, "#9a9a92");
  all(water + 1, front + HILLS - water - 1, (i, _j, k) =>
    shade(paving, (most ? 0.86 : 1) * (0.93 + chance(i >> 1, k >> 1) * 0.1)),
  );
  for (let z = front + HILLS; z < front + BACK; z++)
    for (let x = -BOX.left; x < BOX.wide - BOX.left; x++) {
      const far = (z - front - HILLS) / (BACK - HILLS),
        high = Math.round(far * far * 6 + 2.4 * Math.sin(x / 21 + 1) * far + 1.5 * Math.sin(x / 8 + z / 9) * far);
      for (let y = Math.min(-1, high - 3); y <= Math.max(-1, high); y++)
        b.put(x, y, z, shade(hills, 0.86 + chance(x, z) * 0.2));
    }
}

// The road before the houses, a block lower than their pavement, with its curb, and the street that goes back between two of them. Its crossing is
// where that one comes out.
const ASPHALT = "#45484c",
  CURB = "#a9a8a0",
  STRIPE = "#dcd9ce",
  LINE = "#b8984a";
function streets(b, { road: { from, to, lane }, front, water }) {
  const right = BOX.wide - BOX.left,
    asphalt = (x, z) => shade(ASPHALT, 0.92 + chance(x >> 1, z >> 1) * 0.14),
    middle = Math.floor((from + to) / 2) - 1,
    isCrossing = (x) => lane !== null && x > lane && x < lane + LANE - 1;
  for (let x = -BOX.left; x < right; x++) {
    b.box([x, -1, water], [1, 1, to - water], null, KIND.air);
    for (let z = from; z < to; z++) {
      const paint = isCrossing(x)
        ? (z - from) % 4 > 1 && STRIPE
        : (z - middle) >> 1 === 0 && (x + 500) % 11 < 6 && LINE;
      b.put(x, -2, z, paint || asphalt(x, z));
    }
    b.put(x, -2, from - 1, shade(CURB, 0.86));
    if (!isCrossing(x)) b.put(x, -1, to, CURB);
  }
  if (lane === null) return;
  // It goes on up the hills behind the houses.
  for (let z = to; z < front + 44; z++)
    for (let i = 0; i < LANE; i++) {
      const x = lane + i,
        isEdge = i === 0 || i === LANE - 1;
      if (isEdge && z > front + 13) continue;
      b.put(x, b.topAt(x, z), z, isEdge ? CURB : asphalt(x, z));
    }
}
// Whether that's road, where no snow stays and nothing grows.
const isRoad = ({ road: { from, to, lane }, front }, x, z) =>
  (z >= from && z < to) || (lane !== null && z >= to && z < front + 44 && x > lane && x < lane + LANE - 1);

function lamp(b, x, z) {
  b.box([x, 0, z], [1, 11, 1], "#2a2d30");
  b.box([x - 1, 11, z - 1], [3, 2, 3], b.isDay ? "#cfd3cf" : "#ffd48a", b.isDay ? KIND.solid : KIND.lamp);
  b.box([x - 1, 13, z - 1], [3, 1, 3], "#2a2d30");
  if (!b.isDay) b.light([x - 1, 11, z - 1.05], [3, 2], times(warm(0), 13));
}

// Between two houses, so none stands before a window: at the side street's corner, and then no two close together, the parks' own among them.
const LAMPS_APART = 40;
function lampsOf({ buildings, parks, road: { lane } }) {
  const at = lane === null ? [] : [lane + LANE - 1],
    others = parks.filter(({ wide }) => wide > 11).map(({ x, wide }) => x + wide / 2);
  for (const [i, { x }] of buildings.entries()) {
    const before = buildings[i - 1];
    if (before && before.x + before.wide === x) continue;
    if ([...at, ...others].every((one) => Math.abs(one - x) >= LAMPS_APART)) at.push(x);
  }
  return at;
}

// Far behind the town: a long red bridge, small and pale for how far it is, with low fog around its feet.
const TOWERS = [112, 172];
const deckOf = ({ front, isStrip }) => ({ y: isStrip ? 15 : 18, z: front + 52 });

// It's lower in the sidebar's picture, with houses under all of its sky.
function bridge(b, { front, isStrip }) {
  const { y: deck, z } = deckOf({ front, isStrip }),
    top = isStrip ? 33 : 39,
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
function building(b, one, { size, floor, isCold }, front, { fresh, isTallest, its: year, fires }) {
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

  one.eaves = tall;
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
      fires.push([x + wide - 6, tall + 12, front + 6]);
    }
  } else {
    b.box([x - 1, tall, front - 1], [wide + 2, 1, deep + 2], shade(wall, 1.24));
    b.box([x, tall, front], [wide, 1, deep], "#6a6c6c");
    top += 1;
    if (isTallest) crown(b, x, top, front + 5, wide, wall);
    else if (isCold && luck(16) > 0.35) {
      const left = luck(15) > 0.5 ? x + wide - 4 : x + 1;
      chimney(b, left, top, front + deep - 5);
      fires.push([left + 1, top + 4, front + deep - 4]);
    } else if (luck(14) > 0.45) waterTower(b, luck(15) > 0.5 ? x + wide - 3 : x + 2, top, front + deep - 4, size);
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
  one.panes = [];
  const sill = (left, y, across) =>
    b.box([left, y, front - 1], [across, 1, 1], (i) => sillOf(year, shade(wall, 1.3), left + i, y));
  items.forEach(({ id }, j) => {
    const newest = one.isLast && j === items.length - 1,
      isFresh = fresh.has(id),
      y = base + j * floor + (isHouse ? 4 : 1),
      high = isHouse ? 6 : Math.max(2, floor - 2);
    panes.forEach(([left, across], n) => {
      const its = chance(hour * 31 + j, n + 20),
        glass = newest ? "#ffe2ae" : its > 0.6 ? "#ff9340" : "#ffab52";
      one.panes.push([left, y, across, high]);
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
        sill(left - 1, y - 1, across + 2);
      } else if (floor > 3) sill(left, y - 1, across);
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

// `scene` is what `townOf` made of the day, with the characters that did each thing. `fresh` is what shipped since you last looked,
// `crew` the programs of the sessions that shipped, for the day they all come out, and `wears` a holiday's name. By day the lamps are off.
// With `isReady` it's the town right before the launch, with nothing on the pad.
export function build(
  scene,
  { fresh = new Set(), crew = [], wears = null, season = "summer", isDay = false, isReady = false } = {},
) {
  const { size, buildings, crowned, parks, pad, water, front, most } = scene,
    b = new Blocks(front + BOX.behind, isDay, front);
  const its = SEASONS[season],
    isSnowy = season === "winter",
    { near } = its,
    fires = [];
  land(b, scene, its);
  streets(b, scene);
  b.settle();
  bridge(b, scene);
  const luck = (i, n) => chance(i + scene.seed * 74, n);
  for (let i = 0; i < 74; i++) {
    const x = Math.round(-24 + luck(i, 80) * 246),
      z = Math.round(front + 19 + luck(i, 81) * 24);
    if ([-3, 0, 3].some((by) => isRoad(scene, x + by, z))) continue;
    // Lower ones where the bridge and a low sun stand behind them.
    its.far[i % its.far.length](b, x, z, (luck(i, 80) > 0.45 ? 4 : 6) + Math.floor(luck(i, 82) * 5));
  }
  for (const one of buildings)
    one.top = building(b, one, scene, front, { fresh, isTallest: one === crowned, its, fires });

  for (const x of lampsOf(scene)) lamp(b, x, front - 3);
  parks.forEach(({ x, wide }, i) => {
    const middle = Math.round(x + wide / 2),
      by = front - 3;
    if (wide > 24) {
      lamp(b, middle, by);
      near(b, middle - 11, front + 5, 16, 0);
      near(b, middle + 11, front + 6, 13, 0);
      near(b, middle + 4, front + 11, 10, 0);
      if (season === "summer" && wide > 27) parasol(b, middle + 9, front - 1);
    } else if (wide > 11) {
      lamp(b, middle - 3, by);
      near(b, middle + 4, front + 5, 12, 0);
    } else if (wide > 5) near(b, middle, front + 5, 11 + Math.floor(chance(i, 90) * 3), 0);
  });

  if (its.lies) litter(b, scene, its.lies, (x, z) => isRoad(scene, x, z));
  if (isSnowy) {
    snow(b, scene, (x, z) => isRoad(scene, x, z));
    for (const one of buildings) one.top += 1;
  }
  // Over the snow, which would lie on every branch and bulb.
  for (const one of scene.stands)
    STANDS[one.name](
      b,
      Math.round(one.x + (one.wide - SLOPE[0] * one.back) / 2),
      front + one.back,
      isSnowy ? 1 : 0,
      one,
      fires,
    );
  if (scene.stands.some(({ name }) => name === "christmas")) for (const one of buildings) strung(b, one, front);
  fires.forEach(([x, y, z], i) => scene.isCold && plume(b, x, y + (isSnowy ? 1 : 0), z, CHIMNEY - 4, i + scene.seed));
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
        y: (isSnowy && !isRoad(scene, 0, z) ? 1 : 0) - (z < scene.road.to ? 1 : 0),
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
  // Small, its windows are a few blocks each, and it's their light on the ground that makes it a town at night.
  const lights = scene.isStrip ? b.lights.map((one) => one.map((v, i) => (i > 4 && i < 8 ? v * 3 : v))) : b.lights;
  const { y, z } = deckOf(scene);
  return {
    blocks: b.all,
    deep: b.deep,
    lights,
    flame,
    fires: scene.isCold ? fires : [],
    road: { y: y + 1, z, towers: TOWERS },
  };
}

// The rocket by itself, where `built` has it, for the card to move.
export function rocketOf({ pad, front }, built) {
  const b = new Blocks(built.deep, false);
  rocket(b, Math.round(pad), ROCKET_BASE, front + 6);
  return { ...built, blocks: b.all };
}

// The sessions that run now, for the panel to put before the strip (`PETS`). One at work stands in a lit stall.
export function petsOf({ wears = null, isDay = false } = {}) {
  const b = new Blocks(24, isDay);
  PETS.apps.forEach((app, a) =>
    PETS.poses.forEach((pose, p) => {
      const x = (a * PETS.poses.length + p + 0.5) * PETS.cell,
        isAtWork = pose.startsWith("works");
      if (isAtWork) stall(b, Math.round(x), PETS.z, pose === "works" ? "#c9503f" : "#3f7f78");
      character(b, {
        app,
        pose: isAtWork ? "stands" : pose,
        size: "M",
        x,
        y: isAtWork ? 2 : 0,
        z: PETS.z + (isAtWork ? 3 : 0),
        wears,
      });
    }),
  );
  return { blocks: b.all, deep: b.deep, lights: b.lights, flame: null };
}
function stall(b, x, z, awning) {
  const left = x - 8;
  b.box([left, 0, z], [16, 5, 2], (i, j) => shade(j === 4 ? "#b98a5a" : "#8a6242", 0.92 + chance(i, j) * 0.14));
  for (const side of [left, left + 15]) b.box([side, 5, z], [1, 9, 1], "#6d4c34");
  b.box([left, 0, z + 9], [16, 14, 1], "#ffb45e", KIND.lamp);
  for (let k = 0; k < 9; k++)
    b.box([left - 1, 15 - Math.floor((8 - k) / 4), z - 2 + k], [18, 1, 1], (i) =>
      Math.floor(i / 3) % 2 ? "#f1e9d8" : awning,
    );
  b.light([left + 1, 5, z + 8.9], [14, 9], times(warm(0), 9));
}
