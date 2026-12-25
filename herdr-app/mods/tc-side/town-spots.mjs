// What can move in the town (town-wheels.js), found as it's drawn (draw-town.mjs), for its card and for the sidebar.

import { SLOPE } from "./town.js";

const OVER_STALLS = 14; // Blocks over the ground from which a window is clear of who stands before it.
// Where the chimneys and the lit windows of a built town are in its picture, in blocks from its left and its bottom: each window with its size.
export function spotsOf({ ground, front, buildings }, { fires }) {
  const round = (list) => list.map((v) => Math.round(v * 10) / 10);
  return {
    smoke: fires.map(([x, y, z]) => round([x + SLOPE[0] * (z - front), ground + y + SLOPE[1] * (z - front)])),
    panes: buildings.flatMap(({ panes = [] }) =>
      panes
        .filter(([, y]) => y >= OVER_STALLS)
        .map(([x, y, wide, high]) => round([x + SLOPE[0], ground + y + SLOPE[1], wide, high])),
    ),
  };
}
