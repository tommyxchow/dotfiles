// What can move in the town (town-wheels.js), found as it's drawn (draw-town.mjs), for its card and for the sidebar.

import { BOX, KIND } from "./town-box.mjs";
import { SLOPE, WIDE } from "./town.js";

const OVER_STALLS = 14; // Blocks over the ground from which a window is clear of who stands before it.
const LEAST = 4; // A shorter piece of the road is only a gap between two chimneys.
// Where the chimneys, the lit windows and the bridge's road of a built town are in its picture, in blocks from its left and its bottom: each window
// with its size, and each piece of road that nothing stands before as its left, its bottom and how wide it is.
export function spotsOf({ ground, front, buildings, high }, { fires, road, blocks, deep }) {
  const round = (list) => list.map((v) => Math.round(v * 10) / 10);
  return {
    smoke: fires.map(([x, y, z]) => round([x + SLOPE[0] * (z - front), ground + y + SLOPE[1] * (z - front)])),
    panes: buildings.flatMap(({ panes = [] }) =>
      panes
        .filter(([, y]) => y >= OVER_STALLS)
        .map(([x, y, wide, high]) => round([x + SLOPE[0], ground + y + SLOPE[1], wide, high])),
    ),
    road: roadOf({ ground, front }, { road, blocks, deep }).map(round),
  };
}

function roadOf({ ground, front }, { road, blocks, deep }) {
  const y = ground + road.y + SLOPE[1] * (road.z - front);
  // Looked at through each point of it, block by block toward the bridge. What only drifts, like smoke, hides no light.
  const isSeen = (x) => {
    // The bridge's towers too, so a car that comes out of nowhere does it behind one.
    const beside = x - SLOPE[0] * (road.z - front);
    if (road.towers.some((tower) => beside > tower - 1 && beside < tower + 2)) return false;
    for (let z = 0; z < Math.min(deep, road.z); z++) {
      const i = Math.floor(x - SLOPE[0] * (z - front)) + BOX.left,
        j = Math.floor(y + 0.5 - ground - SLOPE[1] * (z - front)) + BOX.under;
      if (i < 0 || j < 0 || i >= BOX.wide || j >= BOX.tall) continue;
      const kind = blocks[((z * BOX.tall + j) * BOX.wide + i) * 4 + 3];
      if (kind !== KIND.air && kind !== KIND.smoke) return false;
    }
    return true;
  };
  const pieces = [];
  let from = null;
  for (let x = 0; x <= WIDE; x++) {
    const seen = x < WIDE && isSeen(x + 0.5);
    if (seen) from ??= x;
    else if (from !== null) {
      if (x - from >= LEAST) pieces.push([from, y, x - from]);
      from = null;
    }
  }
  return pieces;
}
