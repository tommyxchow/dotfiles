// What stands beside the houses in the shipped card's town (town-blocks.mjs) and is there for a part of the year only, with a room of its own that
// `standsOn` in town.js keeps for it. Also what the cold months and Christmas do to the houses. All of it is still, like the rest of the picture.

import { KIND, shade, times } from "./town-box.mjs";
import { chance } from "./town.js";

const BULBS = ["#ff2a1c", "#ffb01c", "#1fd13c", "#2a6bff", "#ff3fa0"],
  SNOW = "#eef3f7",
  STAR = "#ffcf4a";
// The light a bulb throws, in its own color.
const glowOf = (color, by) => [1, 3, 5].map((at) => (parseInt(color.slice(at, at + 2), 16) / 255) ** 2.2 * by);

// A tall fir in five tiers, with lights wound around it and a star. It has little snow, or it would be a white one.
function christmas(b, x, z, y, { tall, wide }) {
  const TIERS = 5,
    trunk = 4,
    star = 5,
    high = tall - trunk - star,
    most = wide / 2 - 1.5;
  b.box([x - 1, y, z - 1], [3, trunk, 3], "#4a382c");
  for (let j = 0; j < high; j++) {
    const tier = Math.floor((j / high) * TIERS),
      part = (j / high) * TIERS - tier,
      from = most * (1 - tier / TIERS) ** 0.86,
      r = Math.max(0.6, from * (1 - 0.56 * part));
    for (let i = -Math.ceil(r); i <= r; i++)
      for (let k = -Math.ceil(r); k <= r; k++) {
        const far = Math.hypot(i, k);
        if (far > r + 0.2) continue;
        const isEdge = far > r - 1.1,
          its = chance(x + i * 3, j * 7 + k);
        b.put(
          x + i,
          y + trunk + j,
          z + k,
          isEdge && part > 0.12 && part < 0.36 && its > 0.72 ? SNOW : shade("#2c6b3f", 0.72 + its * 0.4),
        );
      }
    // The lights go around it as one line, and only where it's looked at from.
    if (j % 2 || r < 1.4) continue;
    for (let n = 0; n < 3; n++) {
      const turn = Math.PI * (1.12 + 0.76 * ((n + chance(j, 5) * 0.9) / 3)),
        color = BULBS[(j / 2 + n * 2) % BULBS.length];
      b.put(x + Math.cos(turn) * (r + 0.6), y + trunk + j, z + Math.sin(turn) * (r + 0.6), color, KIND.lamp);
    }
  }
  const top = y + trunk + high;
  for (const [i, j] of [
    [0, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [-2, 2],
    [-1, 2],
    [0, 2],
    [1, 2],
    [2, 2],
    [-1, 3],
    [0, 3],
    [1, 3],
    [0, 4],
  ])
    b.put(x + i, top + j, z - 1, STAR, KIND.lamp);
  b.light([x - 2, top, z - 2], [5, 4], times([1, 0.7, 0.25], 6));
  for (const [i, color] of BULBS.entries())
    b.light([x - most + i * (most / 2.4), y + 3 + (i % 2) * 5, z - most - 1], [3, 3], glowOf(color, 13));
}

const ball = (b, [x, y, z], [wide, tall, deep], color) => {
  for (let i = -Math.ceil(wide); i <= wide; i++)
    for (let j = -Math.ceil(tall); j <= tall; j++)
      for (let k = -Math.ceil(deep); k <= deep; k++)
        if ((i / wide) ** 2 + (j / tall) ** 2 + (k / deep) ** 2 <= 1) b.put(x + i, y + j, z + k, color(i, j, k));
};

// As tall as a house, with a hat, a scarf, and a stick for each arm.
function snowman(b, x, z, y) {
  const COAL = "#1d1b1c",
    SCARF = "#c8372d",
    snow = (i, j, k) => shade("#e9eff5", 0.95 + chance(i * 3 + k, j) * 0.06),
    [low, middle, head] = [
      [y + 7, 9.6],
      [y + 19, 7.2],
      [y + 28, 5.6],
    ];
  for (const [at, r] of [low, middle, head]) ball(b, [x, at, z], [r, r * 0.94, r], snow);
  // What's on its front, each on the nearest block there.
  const front = (i, j, color, out = 1) => {
    let k = z - 11;
    while (k < z && !b.kindAt(x + i, j, k)) k++;
    b.box([x + i, j, k - out], [1, 1, out], color);
  };
  for (const i of [-4, 2])
    for (const [a, c] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
      front(i + a, head[0] + 1 + c, COAL);
  for (const [i, j] of [
    [-3, -2],
    [-2, -3],
    [-1, -3],
    [0, -3],
    [1, -3],
    [2, -2],
  ])
    front(i, head[0] + j, COAL);
  b.box([x - 1, head[0] - 1, z - 10], [2, 2, 5], "#f07a24");
  b.put(x, head[0] - 1, z - 11, "#f07a24");
  for (const j of [2, -1, -4]) for (const i of [-1, 0]) front(i, middle[0] + j, COAL);
  for (let j = 0; j < 3; j++)
    ball(b, [x, head[0] - 6 + j, z], [6.4, 0.6, 6.4], (i) => (Math.floor((i + 20) / 2) % 3 ? SCARF : "#f2ead9"));
  b.box([x + 3, head[0] - 14, z - 8], [3, 9, 1], (_i, j) => (j % 3 ? SCARF : "#f2ead9"));
  for (const side of [-1, 1])
    for (let n = 0; n < 8; n++) {
      b.box([x + side * (6 + n * 0.8), middle[0] + 1 + n, z - 3], [1, 2, 1], "#5b4030");
      if (n > 5) b.put(x + side * (6 + n * 0.8 - 2), middle[0] + 2 + n, z - 3, "#5b4030");
    }
  const top = head[0] + 4;
  for (let j = 0; j < 8; j++) {
    const r = j ? 4 : 6.4;
    for (let i = -6; i <= 6; i++)
      for (let k = -6; k <= 6; k++)
        if (Math.hypot(i, k) <= r)
          b.put(x + i, top + j, z + k, j === 1 || j === 2 ? SCARF : shade("#2b2930", 1 + (j % 2) * 0.12));
  }
}

const TULIPS = ["#ffc62e", "#e5322d", "#f0599b", "#a259d9"];
// A mill with its four sails at rest, over tulips in rows.
function windmill(b, x, z, y, { wide }) {
  const tall = 27,
    hub = y + 27;
  for (let j = 0; j < tall; j++) {
    const r = 6.6 - j * 0.11;
    for (let i = -7; i <= 7; i++)
      for (let k = -7; k <= 7; k++)
        if (Math.hypot(i, k) <= r)
          b.put(
            x + i,
            y + j,
            z + k,
            j < 7
              ? shade("#9c4a34", 0.88 + chance(i + k * 5, j) * 0.24)
              : j === 7 || j === 8
                ? "#f3ecdc"
                : shade("#2f6a5c", 0.9 + chance((i + 20) >> 1, j + k) * 0.2),
          );
  }
  ball(b, [x, y + tall, z], [5.4, 5, 5.4], (i, j) => shade("#c9552f", 0.92 + chance(i, j) * 0.16));
  b.box([x - 1, y, z - 7], [3, 5, 2], "#3a2c24");
  for (const j of [12, 19]) {
    b.box([x - 1, y + j, z - 6], [3, 3, 2], "#ffb95e", KIND.window);
    b.light([x - 1, y + j, z - 6.05], [3, 3], times([1, 0.55, 0.2], 8));
  }
  const face = z - 9;
  b.box([x - 1, hub - 1, face], [2, 2, 5], "#4a3428");
  for (let n = 0; n < 4; n++) {
    const turn = 0.62 + (n * Math.PI) / 2,
      [a, c] = [Math.cos(turn), Math.sin(turn)];
    for (let far = 0; far <= 16; far += 0.5) {
      // The cloth is on one side of its arm, with a frame around it.
      if (far >= 4)
        for (let aside = 0; aside <= 4; aside += 0.5) {
          const isFrame = aside > 3.4 || far > 15.2 || far < 4.6 || Math.abs((far % 4) - 2) < 0.3;
          b.put(x + a * far - c * aside, hub + c * far + a * aside, face, isFrame ? "#b8452f" : "#fbf4e2");
        }
      b.put(x + a * far, hub + c * far, face - 1, "#4a3428");
    }
  }
  // In front, where the ground is flat, a color to each row and the lower ones nearer.
  for (let k = 0; k < 4; k++)
    for (let i = k % 2; i < wide - 1; i += 2) {
      const at = Math.round(x - wide / 2 + i + 1),
        row = b.front - 4 + k * 2;
      if (Math.abs(at - x) < 2 && k > 1) continue; // The way to the door.
      b.put(at, y, row, "#4c9446");
      b.box([at, y + 1, row], [1, 2, 1], shade(TULIPS[k], 0.92 + chance(at, k) * 0.12));
      if (chance(at, k + 9) > 0.4) b.put(at + 1, y, row, "#3f7d3c");
    }
}

const CABINS = ["#e4483a", "#f4b02e", "#36a37a", "#3f83d6", "#e66aa6"];
// A big wheel with ten cabins and a bulb on every spoke.
function wheel(b, x, z, y) {
  const r = 15,
    hub = y + r + 6,
    CABIN = 10;
  for (const side of [-1, 1])
    for (let j = 0; j <= hub - y; j++) {
      const at = x + side * Math.round((1 - j / (hub - y)) * 9);
      for (const k of [z - 3, z + 3]) b.box([at, y + j, k], [1, 1, 1], "#e8e4da");
    }
  b.box([x - 11, y, z - 4], [23, 1, 9], "#8a6242");
  for (let turn = 0; turn < Math.PI * 2; turn += 0.02)
    for (const [far, color] of [
      [r, "#d8402f"],
      [r - 3, "#f1ece0"],
    ])
      for (const k of [z - 1, z + 1]) b.put(x + Math.cos(turn) * far, hub + Math.sin(turn) * far, k, color);
  for (let n = 0; n < CABIN; n++) {
    const turn = ((n + 0.5) / CABIN) * Math.PI * 2,
      [a, c] = [Math.cos(turn), Math.sin(turn)];
    for (let far = 2; far < r; far += 0.5) b.put(x + a * far, hub + c * far, z, "#cfc9bc");
    for (const far of [5, 8, 11]) b.put(x + a * far, hub + c * far, z - 1, "#ffd98a", KIND.lamp);
    const [i, j] = [Math.round(x + a * r) - 1, Math.round(hub + c * r) - 4],
      color = CABINS[n % CABINS.length];
    b.box([i, j, z - 2], [4, 2, 4], color);
    b.box([i, j + 2, z - 2], [4, 1, 4], "#ffdf9c", KIND.lamp);
    b.box([i, j + 3, z - 2], [4, 1, 4], shade(color, 0.8));
  }
  for (let n = 0; n < 30; n++) {
    const turn = (n / 30) * Math.PI * 2;
    b.put(
      x + Math.cos(turn) * (r + 0.4),
      hub + Math.sin(turn) * (r + 0.4),
      z - 2,
      n % 2 ? "#ffd98a" : "#ff6a4a",
      KIND.lamp,
    );
  }
  ball(b, [x, hub, z - 1], [2.4, 2.4, 2], () => "#f4b02e");
  for (const i of [-10, 0, 10]) b.light([x + i - 1, y + 5, z - 4], [3, 6], times([1, 0.62, 0.3], 7));
}

// Someone lives in it: a door, two round windows and a chimney beside its stem.
function pumpkin(b, x, z, y, { wide }, fires) {
  const [across, up, deep] = [wide / 2 - 3.5, 10.5, 11],
    middle = y + up - 1;
  for (let i = -Math.ceil(across); i <= across; i++)
    for (let j = -Math.ceil(up); j <= up; j++)
      for (let k = -Math.ceil(deep); k <= deep; k++) {
        const turn = Math.atan2(k / deep, i / across),
          rib = Math.abs(Math.sin(turn * 5)),
          far = Math.hypot(i / across, j / up, k / deep);
        // Its ribs meet in a dent at the top.
        if (far > 0.9 + 0.1 * rib - 0.16 * Math.exp(-((i / 4) ** 2) - (k / 4) ** 2) * (j > 0 ? 1 : 0)) continue;
        if (middle + j < y) continue;
        b.put(x + i, middle + j, z + k, shade(rib > 0.42 ? "#e8792a" : "#c25a1c", 0.92 + chance(i + k * 3, j) * 0.14));
      }
  const top = middle + Math.round(up * 0.8);
  for (let j = 0; j < 7; j++)
    b.box([x - 1 + Math.round(j * j * 0.07), top + j, z - 1], [3, 1, 3], shade("#5f7a35", 0.85 + (j % 2) * 0.2));
  for (const [i, k] of [
    [-3, -3],
    [-4, -2],
    [-5, -3],
    [-5, -4],
    [-6, -3],
    [4, -4],
    [5, -4],
    [5, -3],
    [6, -4],
  ])
    b.put(x + i, top + 1, z + k, "#5c9550");
  // A hole that's lit from inside, with a frame.
  const nearest = (i, j) => {
    let k = z - deep - 1;
    while (k < z && !b.kindAt(x + i, j, k)) k++;
    return k;
  };
  for (const at of [-8, 7]) {
    const j = middle + 1,
      k = nearest(at, j);
    for (let a = -3; a <= 3; a++)
      for (let c = -3; c <= 3; c++) {
        const far = Math.hypot(a, c);
        if (far > 3.3) continue;
        b.box(
          [x + at + a, j + c, k - 1],
          [1, 1, 5],
          far > 2.3 ? "#7a3f1b" : "#ffc06a",
          far > 2.3 ? KIND.solid : KIND.window,
        );
        if (far <= 2.3 && (!a || !c)) b.box([x + at + a, j + c, k - 1], [1, 1, 1], "#7a3f1b");
      }
    b.light([x + at - 2, j - 2, k - 1.1], [5, 5], times([1, 0.55, 0.2], 9));
  }
  const door = nearest(0, y + 4) - 1;
  b.box([x - 3, y, door], [6, 10, 4], "#7a3f1b");
  b.box([x - 2, y, door - 1], [4, 9, 1], "#4b2c1a");
  b.put(x + 1, y + 4, door - 2, "#e8b85c");
  b.box([x - 3, y, door - 3], [6, 1, 3], "#b0aa9c");
  // Two small ones by the door.
  for (const [i, r] of [
    [-9, 3],
    [8, 2.4],
  ])
    ball(b, [x + i, y + r - 1, door - 2], [r, r * 0.8, r], (a) => shade("#e8792a", a % 2 ? 0.86 : 1.04));
  for (const [i, j] of [
    [-9, 4],
    [8, 3],
  ])
    b.put(x + i, y + j, door - 2, "#5f7a35");
  chimney(b, x + 5, top - 1, z);
  fires.push([x + 6, top + 3, z + 1]);
}

export const STANDS = { christmas, snowman, windmill, wheel, pumpkin };

// A string of lights under the edge of a roof, clear of the windows under that. `eaves` is how high the wall goes.
export function strung(b, { x, wide, eaves, hour }, front) {
  for (let i = 0; i < wide; i += 2)
    b.put(x + i, eaves - (i % 4 ? 1 : 0), front - 2, BULBS[(i / 2 + hour) % BULBS.length], KIND.lamp);
}

// A chimney on a flat roof, with what goes up from it if there's a fire. `CHIMNEY` is how high both are together, no more than what else
// stands on a roof.
export const CHIMNEY = 12;
export function chimney(b, x, y, z) {
  b.box([x, y, z], [3, 3, 3], (i, j, k) => shade("#8a5a4a", 0.88 + chance(i + k * 3, j) * 0.24));
  b.box([x, y + 3, z], [3, 1, 3], "#5d4a44");
}
// Smoke, as thick as `lit` says at its foot, up and off to the side, as on a cold day with little wind.
export function plume(b, x, y, z, tall, seed) {
  for (let j = 0; j < tall; j++) {
    const part = j / tall,
      sways = Math.sin(j * 0.55 + seed) * (0.3 + part),
      at = x + part * part * 6 + sways,
      r = 1.1 + part * 2.3;
    for (let i = -4; i <= 4; i++)
      for (let k = -4; k <= 4; k++) {
        const near = 1 - Math.hypot(i, k) / r,
          cell = b.index(at + i, y + j, z + k);
        if (near <= 0 || cell < 0 || b.all[cell + 3]) continue;
        const thick = (0.3 + near) * (1 - part) ** 0.7 * (0.6 + 0.6 * chance(seed * 9 + i, j * 5 + k)) * 62;
        b.all.set([Math.max(1, Math.round(thick)), Math.round(70 * (1 - part) ** 3), 0, KIND.smoke], cell);
      }
  }
}
