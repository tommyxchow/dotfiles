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

export const STANDS = { christmas };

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
