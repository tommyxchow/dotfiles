// Fireworks over the bay, behind the bridge, on the nights that have them (`land` in holidays.js), for the sidebar's hills and Home's land alike.
// Two small shows and a bigger one in every five minutes, and it's dark in between.
//
// Nothing of ours draws them. Each block of a burst is a slot over a wheel that turns (turning.js), as the stars are. All of these turn by one clock,
// so a block is lit in the moment its own wheel has its bright piece under it, and how late that is, is how far around it stands. Together that's a spark that goes up,
// opens, hangs and falls. So where in the five minutes a show is can't be said, only that it comes.
//
// To change it: BURSTS is where each is and when, in cells and seconds, SHAPES what one looks like, GLOWS how a block comes and goes, and SHOWS when in the five
// minutes they are. Everything is in cells of 2px as the city's are (tc-side/hills-city.js). No Herdr imports, since draw-sky.mjs
// reads it too.

import { landOn } from "./holidays.js";

export const FIRE = { size: 660, far: 318 }, // How large a wheel is and how far over its middle a block, in px.
  fireFile = (wheel) => `turns-${wheel}.svg`;
const TURN = 300; // In seconds. Slower, and a block takes too long to light up, since its wheel's edge goes over it.
// When each starts. `all` is every show, and `last` only the bigger one's own bursts.
const SHOWS = { all: [0, 104, 196], last: [196] };
// How strong a block is from the moment it's lit, as [for how many seconds, how much].
const GLOWS = {
  flash: [
    [0.5, 1],
    [0.4, 0.5],
  ],
  rise: [
    [0.45, 0.9],
    [0.35, 0.35],
    [0.3, 0.12],
  ],
  bloom: [
    [0.9, 1],
    [0.5, 0.66],
    [0.5, 0.36],
    [0.5, 0.15],
  ],
  hang: [
    [1.3, 1],
    [0.8, 0.72],
    [0.8, 0.45],
    [0.7, 0.24],
    [0.6, 0.1],
  ],
};
export const fireWheels = Object.keys(SHOWS).flatMap((when) =>
  Object.keys(GLOWS).map((glow) => `fire-${when}-${glow}`),
);
// One of those as { at, long, part }, each a stretch of its rim in degrees. What comes later is further back on it.
export function onShow(name) {
  const [, when, glow] = name.split("-"),
    degrees = 360 / TURN;
  return SHOWS[when].flatMap((start) => {
    let at = start;
    return GLOWS[glow].map(([long, part]) => ({ at: 360 - (at += long) * degrees, long: long * degrees, part }));
  });
}

// What a burst is made of, from its middle out: `rings` of blocks as [how far out, how many, how far turned, how late in seconds, which color, how it glows], the far ones
// as shares of its own size. Those on one line are an arm. Its outermost ones `fall`, as such shares too, one after the other.
const SHAPES = {
  // Round and full, the one everybody draws.
  flower: {
    rings: [
      [0.3, 8, 0, 0.1, 0, "bloom"],
      [0.45, 8, 0, 0.2, 0, "bloom"],
      [0.62, 8, 0, 0.3, 0, "bloom"],
      [0.8, 8, 0, 0.42, 0, "hang"],
      [1, 8, 0, 0.55, 1, "hang"],
      [0.72, 8, 0.5, 0.45, 1, "bloom"],
      [0.94, 8, 0.5, 0.6, 1, "hang"],
    ],
    fall: [0.2],
  },
  // Long arms that hang down like a willow's.
  willow: {
    rings: [
      [0.22, 8, 0, 0.1, 0, "bloom"],
      [0.36, 12, 0, 0.2, 0, "bloom"],
      [0.5, 12, 0, 0.3, 0, "bloom"],
      [0.64, 12, 0, 0.4, 0, "hang"],
      [0.78, 12, 0, 0.5, 0, "hang"],
      [0.9, 12, 0, 0.6, 1, "hang"],
      [1, 12, 0, 0.7, 1, "hang"],
    ],
    fall: [0.16, 0.34],
  },
  // One ring around a bright middle.
  ring: {
    rings: [
      [0.25, 6, 0, 0.12, 1, "hang"],
      [0.62, 8, 0.5, 0.3, 0, "bloom"],
      [1, 16, 0, 0.5, 0, "hang"],
    ],
    fall: [],
  },
};
// On either side of the strait, one over the city, and at the end of the bigger show the large one right over the bridge, with a small one beside it while it still hangs. `far` is how large, in cells, `at` how long after its show starts.
const BURSTS = [
  { x: 15, up: 27, at: 0, when: "all", far: 9 },
  { x: 57, up: 28, at: 1.8, when: "all", far: 10 },
  { x: 80, up: 26, at: 3.6, when: "last", far: 8, shape: "ring" },
  { x: 35, up: 28, at: 4.8, when: "last", far: 13, shape: "willow" },
  { x: 62, up: 31, at: 5.9, when: "last", far: 7, shape: "ring" },
];
const RISES_FROM = 14, // Over the city and the bridge.
  RISE = 1.2, // How long a spark is on its way up, in seconds,
  TRAIL = 4; // and in how many pieces.

// The fireworks of the night `now` is in, as what `fireworks` takes, or null for none. Every half hour they're other ones, and as a new year begins every show is the
// big one.
const HALF_HOUR = 1_800_000,
  CHEERS_MIN = 15;
export function fireworksAt(now) {
  const { fireworks: colors } = landOn(now),
    d = new Date(now),
    isNewYear = d.getMonth() === 0 && d.getDate() === 1 && d.getHours() === 0 && d.getMinutes() < CHEERS_MIN;
  return colors ? { colors, nth: Math.floor(now / HALF_HOUR) % 97, isNewYear } : null;
}
const white = "#fffbee";
// All of a night's blocks, each { x, up, wide, high, color, wheel, late, down }, `up` from the water's far edge, and of their light on the water `down` from there. `colors` are the
// night's, each a pair, and `nth` has the bursts take other ones and other shapes.
export function fireworks({ colors, nth = 0, isNewYear = false }) {
  const all = [];
  for (const [i, { x, up, at, when: usual, far: size, shape }] of BURSTS.entries()) {
    const when = isNewYear ? "all" : usual,
      { rings, fall } = SHAPES[shape ?? Object.keys(SHAPES)[(nth * 2 + i) % 3]],
      pair = colors[(i + nth) % colors.length],
      opens = at + RISE,
      put = (on, over, glow, late, color, wide = 1, high = 1) =>
        all.push({ x: x + on, up: up + over, wide, high, color, wheel: `fire-${when}-${glow}`, late });
    const step = (up - RISES_FROM) / TRAIL;
    for (let n = 0; n < TRAIL; n++)
      all.push({
        x,
        up: Math.round(RISES_FROM + n * step),
        wide: 1,
        high: Math.max(1, Math.round(step) - 1),
        color: "#ffd9a0",
        wheel: `fire-${when}-rise`,
        late: at + (n * RISE) / TRAIL,
      });
    for (const [on, over, high] of [
      [0, -1, 3],
      [-1, 0, 1],
      [1, 0, 1],
    ])
      put(on, over, "flash", opens, white, 1, high);
    const taken = new Set();
    for (const [share, many, turned, late, which, glow] of rings)
      for (let n = 0; n < many; n++) {
        const turn = ((n + turned) / many) * 2 * Math.PI,
          [on, over] = [Math.round(Math.sin(turn) * share * size), Math.round(Math.cos(turn) * share * size)];
        if (taken.has(`${on} ${over}`)) continue;
        taken.add(`${on} ${over}`);
        put(on, over, glow, opens + late, pair[which]);
        if (share === 1)
          for (const [i, by] of fall.entries()) {
            if (up + over - Math.round(by * size) <= RISES_FROM) continue; // Or it would look stuck to the bridge.
            put(
              on,
              over - Math.round(by * size),
              "bloom",
              opens + late + 1 + 0.4 * i,
              `${pair[1]}${["b0", "88", "60"][i]}`,
            );
          }
      }
    // And its light on the water, in lines that are wider and fainter the nearer they come.
    for (const [n, down] of [2, 5, 9].entries())
      all.push({
        x: x - 2 - n + ((i + n) % 3),
        down,
        wide: 4 + 2 * n,
        high: 1,
        color: `${pair[0]}${["b0", "80", "50"][n]}`,
        wheel: `fire-${when}-hang`,
        late: opens + 0.2,
      });
  }
  return stacked(all).map(({ late, ...one }) => ({ ...one, ms: TURN * 1000, turned: late / TURN }));
}
// With those right over one another that light up as good as together as one block, since each costs a little at every draw.
function stacked(all) {
  const made = [];
  for (const one of all.toSorted((a, b) => a.x - b.x || (a.up ?? 0) - (b.up ?? 0))) {
    const last = made.findLast(({ x, wheel, color }) => x === one.x && wheel === one.wheel && color === one.color);
    if (last?.up + last?.high === one.up && one.wide === 1 && Math.abs(last.late - one.late) < 0.25)
      last.high += one.high;
    else made.push({ ...one });
  }
  return made;
}
