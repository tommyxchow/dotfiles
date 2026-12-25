// What the year does to the shipped card's town (town-blocks.mjs): what grows there and what lies about, by the season (`seasonOf` in town.js).

import { BOX, KIND, shade } from "./town-box.mjs";
import { chance } from "./town.js";

// A trunk with a round crown, a little ragged at its edge.
function tree(b, x, z, tall, y, colors, bark = "#4a382c") {
  const r = tall * 0.36,
    up = Math.max(2, Math.round(tall * 0.34)),
    middle = y + up + r * 0.8;
  b.box([x, y, z], [1, up + 1, tall > 9 ? 2 : 1], bark);
  for (let i = -8; i <= 8; i++)
    for (let j = -8; j <= 8; j++)
      for (let k = -8; k <= 8; k++) {
        const [a, c, d] = [x + i, Math.round(middle) + j, z + k],
          luck = chance(a * 7 + d, c * 13);
        if (Math.hypot(i, j * 1.12, k) <= r * (0.84 + 0.3 * chance((a >> 1) * 7 + (d >> 1), c >> 1)) && c > y + 1)
          b.leaf(a, c, d, shade(colors[Math.floor(luck * colors.length)], 0.92 + 0.14 * chance(c, a + d)));
      }
}

function blossom(b, x, z, tall, y = b.landAt(x, z) + 1) {
  tree(b, x, z, tall, y, ["#f1b0c4", "#f7ccd8", "#e896b1", "#f4bccd"], "#54392f");
}

function green(b, x, z, tall, y = b.landAt(x, z) + 1) {
  tree(b, x, z, tall, y, ["#5c9550", "#4e8748", "#6aa257"]);
}

function red(b, x, z, tall, y = b.landAt(x, z) + 1) {
  tree(b, x, z, tall, y, ["#b5432c", "#c4532f", "#a63c2c"]);
}

function orange(b, x, z, tall, y = b.landAt(x, z) + 1) {
  tree(b, x, z, tall, y, ["#d8702f", "#e08a34", "#c95f2b", "#e2a03a"]);
}

function gold(b, x, z, tall, y = b.landAt(x, z) + 1) {
  tree(b, x, z, tall, y, ["#dca03a", "#e6b44c", "#cf8d30"]);
}

function palm(b, x, z, size, y = b.landAt(x, z) + 1) {
  const tall = Math.round(size * 1.45),
    leans = (chance(x, 61) - 0.5) * 0.7,
    at = (j) => x + Math.round(leans * (j / tall) ** 2 * tall),
    long = 3 + size * 0.36;
  for (let j = 0; j <= tall; j++) b.put(at(j), y + j, z, j % 3 ? "#97775a" : "#7c5e41");
  // Its leaves go up a little and then hang, each a line that's thin at its end.
  for (let n = 0; n < 9; n++) {
    const turn = ((n + chance(x, 62)) / 9) * Math.PI * 2;
    for (let s = 0; s <= long; s += 0.5) {
      const part = s / long,
        up = y + tall + 1 + Math.round(long * (0.75 * part - 1.35 * part * part));
      for (const wide of part < 0.7 ? [0, 0.8] : [0])
        b.leaf(
          at(tall) + Math.cos(turn) * s - Math.sin(turn) * wide,
          up,
          z + Math.sin(turn) * s + Math.cos(turn) * wide,
          shade("#4a9c55", 0.8 + 0.36 * chance(n, Math.floor(s))),
        );
    }
  }
  for (const i of [0, 1]) b.put(at(tall) + i, y + tall - 1, z - 1, "#6b4a30");
}

function pine(b, x, z, tall, y = b.landAt(x, z) + 1) {
  b.box([x, y, z], [1, 2, 1], "#4a382c");
  for (let j = 0; j < tall; j++) {
    const r = Math.max(0.4, tall * 0.34 * (1 - j / tall) * [1.12, 0.92, 0.74][j % 3]);
    for (let i = -5; i <= 5; i++)
      for (let k = -5; k <= 5; k++)
        if (i * i + k * k <= r * r + 0.4)
          b.put(x + i, y + 2 + j, z + k, shade("#3f6a4c", 0.82 + chance(x + i, j * 7 + k) * 0.32));
  }
}

export function parasol(b, x, z) {
  b.box([x, 0, z], [1, 9, 1], "#efe7d6");
  for (let i = -5; i <= 5; i++)
    for (let k = -5; k <= 5; k++) {
      const far = Math.hypot(i, k);
      if (far > 5.2) continue;
      const part = Math.floor(((Math.atan2(k, i) + Math.PI) / Math.PI) * 4);
      b.put(x + i, 10 - Math.floor(far / 2.2), z + k, part % 2 ? "#f5eedd" : "#e2604a");
    }
}

const SNOW = "#eef3f7";
// What the year does to it: the hills and the paving, what grows on the hills and in the gaps between the houses, and what lies about.
export const SEASONS = {
  winter: { hills: "#4a614b", paving: "#77797a", far: [pine], near: pine, covers: SNOW },
  spring: {
    hills: "#5f8452",
    paving: "#7d7e7a",
    far: [blossom, pine, green],
    near: blossom,
    lies: { colors: ["#f3b4c8", "#f8d3de", "#eb9bb6"], much: 0.05 },
  },
  summer: { hills: "#5a8a4c", paving: "#cdb485", far: [green, green, palm], near: palm },
  fall: {
    hills: "#84724a",
    paving: "#77736c",
    far: [red, gold, pine, orange],
    near: orange,
    lies: { colors: ["#d8702f", "#e2a03a", "#b5432c", "#c98a30"], much: 0.07 },
  },
};

// The color of a window's sill: under snow, with a petal or a leaf here and there, or its own. The roof is over it, so nothing falls on it from
// above, and a block on top would cover the window.
const ON_SILLS = 0.22;
export const sillOf = ({ covers, lies }, own, x, y) => {
  if (covers) return covers;
  const luck = chance(x * 5 + 3, y * 3 + 1);
  return lies && luck < ON_SILLS ? lies.colors[Math.floor((luck / ON_SILLS) * lies.colors.length)] : own;
};

// Petals and leaves lie where they fell, more of them under the trees, and few on the roads, where they're driven off.
export function litter(b, { front, water }, { colors, much }, isRoad) {
  for (let z = water + 1; z < front + 18; z++)
    for (let x = -BOX.left; x < BOX.wide - BOX.left; x++) {
      const luck = chance(x * 3 + 1, z * 5 + 2);
      if (luck > (isRoad(x, z) ? much / 4 : much)) continue;
      let y = 110;
      while (y > -BOX.under && !b.kindAt(x, y, z)) y--;
      if (b.kindAt(x, y, z) === KIND.solid) b.put(x, y + 1, z, colors[Math.floor((luck / much) * colors.length)]);
    }
}

// Snow lies on whatever faces the sky. The roads are cleared, with some left at their sides.
export function snow(b, { front, water, buildings, road }, isRoad) {
  const lies = [];
  const isLeft = (x, z) => {
    const isSide = z === road.from || z === road.to - 1 || !isRoad(x - 1, z) || !isRoad(x + 1, z);
    return isSide && chance(x >> 2, z >> 2) > 0.7;
  };
  for (let z = water; z < front + 46; z++)
    for (let x = -BOX.left; x < BOX.wide - BOX.left; x++) {
      if (isRoad(x, z) && !isLeft(x, z)) continue;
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
}
