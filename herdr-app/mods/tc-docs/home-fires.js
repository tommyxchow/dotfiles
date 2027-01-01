// Fireworks over the bay on Home, at the right end of the agents' land (home-land.js), on the same nights and by the same show as the sidebar's hills
// (shared/fireworks.js). They're over the bridge and never on a word or on whoever stands there. Like a ring, they turn only in the page's own view, so home-rings.js draws them.

import { div } from "gpui-kit";
import { FIRE, fireFile, fireworks, fireworksAt } from "./shared/fireworks.js";
import { isDark } from "./shared/look.js";
import { LAND_PICTURES, skyAt } from "./shared/sky.js";
import { allTurning, gathered } from "./shared/turning.js";

const CELL = 2,
  SEA = 20, // As in land-pictures.mjs: how far over the land's foot the water ends.
  LEAST = 13, // Nothing is drawn in front of the bridge.
  // How far up they go, and how much lower they open than over the hills: on a short page the heading is right over the land.
  OPEN = { most: 42, lower: 0 },
  SHORT = { most: 31, lower: 4 };

// What there is of them now as { key, up, left, high, looks, draw }, or null: the foot of the first row's land is `up` px over the part's end, `room` is how wide
// the land is, and `over` what's in front of them, as boxes of { x, y, w, h } with `y` from that foot up. The land draws often and has little time to, so nothing of them
// is worked out before the page itself draws them, and then once for as long as it `looks` the same.
export function firesOn(t, { room, up, over, short = false, now = Date.now() }) {
  const party = isDark(t) && skyAt(now) === "night" ? fireworksAt(now) : null;
  if (!party) return null;
  const { most } = short ? SHORT : OPEN,
    looks = JSON.stringify([party, room, short, over]);
  return {
    key: "fires",
    up,
    left: 0,
    high: CELL * (SEA + most),
    looks,
    draw: () => {
      if (last.looks !== looks)
        last = { looks, blocks: gathered(blocksOf(party, { room, over, ...(short ? SHORT : OPEN) })) };
      return div().children(allTurning(last.blocks));
    },
  };
}
let last = { looks: "", blocks: [] };

function blocksOf(party, { room, over, most, lower }) {
  const west = room - CELL * LAND_PICTURES.city;
  return fireworks(party)
    .map(({ x, up, down, wide, high, ...one }) => ({
      ...one,
      rises: up === undefined ? null : up - lower,
      x: west + CELL * x,
      y: CELL * (SEA + (up === undefined ? -down : up - lower)),
      w: CELL * wide,
      h: CELL * high,
    }))
    .filter(
      ({ x, y, w, h, rises }) =>
        x >= 0 &&
        x + w <= room &&
        (rises === null || (rises >= LEAST && rises + h / CELL <= most)) &&
        !over.some((box) => x < box.x + box.w && box.x < x + w && y < box.y + box.h && box.y < y + h),
    )
    .map(({ wheel, x, y, w, h, color, ms, turned }) => ({
      ...FIRE,
      file: fireFile(wheel),
      left: x,
      bottom: y,
      wide: w,
      tall: h,
      color,
      ms,
      turned,
    }));
}
