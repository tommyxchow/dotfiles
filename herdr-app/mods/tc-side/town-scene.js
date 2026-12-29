// Draws the hills at the sidebar's bottom (town-strip.js), and nothing else does. From
// the back to the front there's the sky, the sea with a far city on it and the coast's hills running down to it, a dark ridge with firs, the fog
// that spills over it, bare hills with oaks and a highway along the far one, and the ground whoever is at work stands on. What makes it the Bay is
// all in town-bay.js: the colors by the hour and the season, and how everything lies. Each thing that shipped today is an oak on the hills.
//
// Each shape is a list of runs of cells of 2px, so its edges are steps, and all of one color is one path. They're worked out once for a
// width and a time and kept, so a draw only hands them over. Everything is counted in cells, from the middle and from the bottom up.

import { PathBuilder, div } from "gpui-kit";
import { checking } from "herdr";
import { down } from "./shared/shapes.js";
import {
  FAR_FOOT,
  FIRS_TO,
  FOG_FOOT,
  FOG_TO,
  HOURS,
  HOUSE,
  LAND,
  OAKS,
  ORBS,
  ROAD,
  SEA,
  SEA_FROM,
  SEASONS,
  SEEN_TO,
  TREE,
  fogAt,
  groundAt,
  waves,
} from "./town-bay.js";
import {
  BEACONS,
  BRIDGE,
  LIGHTS as CITY_LIGHTS,
  ISLAND,
  WALLS,
  WINDOWS,
  cityOf,
  cityTop,
  lightsOnWater,
} from "./town-city.js";
import { STARS, isLive, livelierAt, livesIn } from "./town-alive.js";
import { STEP } from "./town-moves.js";
import { isCalmer, lightAt } from "./shared/sky.js";
import { CALMER, INK, STAR } from "./town-sky.js";
import { chance, isTree, seasonOf } from "./town.js";

export const CELL = 2; // In px.
export const HIGH = 84;
const LIGHTS = ["#ffd36b", "#ff7a5c", "#8fd0ff"]; // On the fir.
const MOST_OAKS = 60; // More than that would hide the hills, and the card has the count in words.

const rgb = (c) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
/** @type {(all: number[]) => Color} */
const hex = (all) => `#${all.map((n) => Math.round(Math.min(255, n)).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a, b, part) => {
  const to = rgb(b);
  return hex(rgb(a).map((n, i) => n + (to[i] - n) * part));
};
const lit = (color, by) => {
  const light = rgb(by);
  return hex(rgb(color).map((n, i) => (n * light[i]) / 200));
};
// The same, with `part` of its color gone.
const grayed = (color, part) => {
  const [r, g, b] = rgb(color),
    gray = 0.3 * r + 0.59 * g + 0.11 * b;
  return hex([r, g, b].map((n) => n + (gray - n) * part));
};
// How bright it looks, from 0 to 1.
const shines = (color) => {
  const [r, g, b] = rgb(color).map((n) => (n / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// `a` on its way into `b`, whatever they're made of.
const between = (a, b, part) =>
  typeof a === "number"
    ? a + (b - a) * part
    : typeof a === "string"
      ? mix(a, b, part)
      : Array.isArray(a)
        ? a.map((one, i) => between(one, b[i], part))
        : Object.fromEntries(Object.keys(a).map((key) => [key, between(a[key], b[key], part)]));
const clear = (color, part) =>
  color.slice(0, 7) +
  Math.round(part * 255)
    .toString(16)
    .padStart(2, "0");

// `top` worked out once for each cell from `from` to `to`, since a hill's edge is asked for several times and Herdr's own engine is slow at it.
const known = (top, from, to) => {
  const at = new Float64Array(to - from);
  for (let x = from; x < to; x++) at[x - from] = top(x);
  return (x) => at[Math.round(x) - from] ?? top(x);
};
// A narrow place has the land this much further to the left, or the sea would be out of sight.
// And the house and its fir further in, or its edge would cut them off.
export const homeIn = (wide) => Math.max(0, HOUSE_IN - (wide / 2 + HOUSE));
const HOUSE_IN = 14;
export const asideIn = (wide) => Math.max(0, Math.round(SEEN_TO - wide / 2));

// Cells of one color, each only once, however much of what's put there overlaps: Herdr leaves out what a path covers twice.
export class Cells {
  constructor(from = -Infinity, to = Infinity) {
    this.from = from;
    this.to = to;
    this.rows = new Map();
  }
  put(x, y, wide = 1, high = 1) {
    const [a, b] = [Math.max(this.from, Math.round(x)), Math.min(this.to, Math.round(x) + wide)];
    if (a < b)
      for (let row = Math.round(y); row < Math.round(y) + high; row++) {
        if (!this.rows.has(row)) this.rows.set(row, []);
        this.rows.get(row).push([a, b]);
      }
    return this;
  }
  // As { x, y, wide }, no two of them touching.
  get runs() {
    return [...this.rows].flatMap(([y, all]) => {
      const runs = [];
      for (const [a, b] of all.sort((one, other) => one[0] - other[0])) {
        const last = runs.at(-1);
        if (last && a <= last.x + last.wide) last.wide = Math.max(last.wide, b - last.x);
        else runs.push({ x: a, y, wide: b - a });
      }
      return runs;
    });
  }
}
// Land from `from` to `to`, whose edge is `top(x)`, down to `foot`, as the corners of one outline.
export function outline(from, to, top, foot = 0) {
  const corners = [[from, foot]];
  let was = null;
  for (let x = from; x < to; x++) {
    const y = Math.round(top(x));
    if (y === was) continue;
    if (was !== null) corners.push([x, was]);
    corners.push([x, (was = y)]);
  }
  return [...corners, [to, was], [to, foot]];
}
const band = (from, to, top, foot) => outline(from, to, () => top, foot);
// A box with its two upper corners `round`.
const rounded = (from, to, foot, round) => [
  [from, foot],
  ...[0, 1].flatMap((side) =>
    Array.from({ length: 9 }, (_, i) => {
      const turn = ((side ? i : 8 - i) / 8) * (Math.PI / 2),
        x = round * (1 - Math.sin(turn));
      return [side ? to - x : from + x, HIGH - round * (1 - Math.cos(turn))];
    }),
  ),
  [to, foot],
];

function oaks(list, body, light, trunk) {
  for (const [x, y, size, seed] of list) {
    const wide = Math.round(3 * size + 2 * size * chance(seed, 1)),
      high = Math.max(3, Math.round(wide * 0.62));
    trunk.put(x, y - 1, Math.max(1, Math.round(size / 2)), 2);
    for (let row = 0; row < high; row++) {
      const up = (row + 0.5) / high,
        round = Math.sqrt(Math.max(0.08, 1 - ((up - 0.42) / 0.62) ** 2)),
        half = Math.max(1, Math.round((wide / 2) * round + (chance(seed * 7 + row, 3) - 0.5) * 1.2));
      body.put(x - half, y + 1 + row, 2 * half);
      if (up > 0.45) light.put(x - Math.round(half * 0.2), y + 1 + row, Math.max(1, Math.round(half * 1.1)));
    }
  }
}
// The oaks there are: those that are always there (OAKS), and one more for each thing that shipped, each day's in the same places, so one more
// moves none of the others.
export const oaksFor = (shipped, wide) => {
  const half = wide / 2 - 4,
    home = homeIn(wide) + (HOUSE + TREE) / 2;
  return [
    ...OAKS,
    ...Array.from({ length: Math.min(MOST_OAKS, shipped) }, (_, i) => {
      const land = i % 3 === 1 ? "domes" : "front",
        // Where the sea begins, and on the near hill none stands by the house and its fir.
        to = Math.min(half, SHORE[land] - asideIn(wide)),
        [left, right] = land === "front" ? [Math.max(-half, home - 20), Math.min(to, home + 20)] : [to, to],
        on = ((i * 0.618 + 0.88) % 1) * (left + half + to - right) - half;
      return {
        land,
        x: Math.round(on < left ? on : on + right - left),
        size: (land === "front" ? 1.7 : 1.2) + chance(i, 31) * 0.8,
        seed: i + 60,
      };
    }),
  ];
};
const SHORE = { front: 58, domes: 46 };

const lightIn = (now) => {
  const { was, next, part } = lightAt(now);
  return part ? between(HOURS[was], HOURS[next], part) : HOURS[was];
};

// All of it for a place `wide` cells wide, as { back, front }: lists of shapes, each { fill, runs } or { fill, line }, where a `fill` is a
// color or two from its top to its bottom. The fog goes between them. The sky is only in it for
// a card, whose corners are `round`. What Herdr itself keeps moving over it (town-alive.js) is left out of the drawing, and with `still` nothing is.
function* madeOf({ wide, now, dark, shipped = 0, round = 0, still = false }) {
  const { is: hour, was, next, part } = lightAt(now),
    light = lightIn(now),
    // What only one hour has, like its stars, fades out until halfway into the next, and what that one has comes in from there.
    own = part ? Math.abs(2 * part - 1) : 1,
    { lamps } = light,
    season = SEASONS[seasonOf(now)],
    from = -Math.ceil(wide / 2),
    to = -from,
    aside = asideIn(wide),
    [house, tree] = [HOUSE, TREE].map((x) => x + homeIn(wide)),
    [far, ridge, domes, hills] = ["far", "ridge", "domes", "front"].map((name) =>
      known((x) => LAND[name](x + aside), from - 4, to + 4),
    ),
    ground = known(groundAt, from - 4, to + 4),
    calmer =
      CALMER *
      (part ? between(Number(isCalmer(was, dark)), Number(isCalmer(next, dark)), part) : Number(isCalmer(hour, dark))),
    calm = (color) => (calmer ? mix(color, INK, calmer) : color);
  // `color` as it's lit, or in the shade, and so `far` away.
  const seen = (color, away, isLit = true) =>
    calm(mix(lit(light.grays ? grayed(color, light.grays) : color, isLit ? light.sun : light.shade), light.haze, away));
  // A soft light in steps, as the moon has it: `rings` as [how far across, how far up, how much].
  const glow = (into, x, y, color, rings) => {
    for (const [wide, high, part] of /** @type {number[][]} */ (rings))
      one(into, clear(color, part * lamps), (its) => {
        for (let row = -high; row < high; row++) {
          const half = Math.round(wide * Math.sqrt(1 - ((row + 0.5) / high) ** 2));
          its.put(x - half, y + row, 2 * half);
        }
      });
  };
  const isAlive = !round && !still,
    back = [],
    front = [],
    stars = [],
    cells = () => new Cells(from, to),
    one = (into, fill, fills) => {
      const its = cells();
      fills(its);
      const { runs } = its;
      if (runs.length) into.push({ fill, runs });
    },
    land = (into, top, fill, foot = 0) => into.push({ fill, line: outline(from, to, top, foot) });

  const [zenith, end, away] = light.sky.map(calm),
    beyond = mix(away, end, light.over), // Behind the city.
    middle = mix(zenith, end, 0.35),
    bends = Math.round(HIGH * 0.66);
  yield;
  // Over the sidebar it's a picture behind all this (town-sky.js), and on a card it's whole up to its round corners.
  if (round) {
    back.push({ fill: [mix(zenith, INK, 0.3), middle], line: rounded(from, to, bends, round) });
    yield;
    back.push({ fill: [middle, end], line: band(from, to, bends, SEA) });
  }
  yield;
  const moon = ORBS.night && { x: ORBS.night[0] - aside, y: ORBS.night[1], size: ORBS.night[2] };
  if (hour === "night")
    one(back, clear(STAR, 0.55 * own), (its) => {
      for (let i = 0; i < 26; i++) {
        const x = from + chance(i, 5) * (to - from),
          y = HIGH * (0.64 + (dark || round ? 0.26 : 0.18) * chance(i, 6));
        if (Math.hypot(x - moon.x, y - moon.y) < 2.4 * moon.size || y < SEA + cityTop(x + aside) + 2) continue;
        stars.push({ x: Math.round(x), y: Math.round(y), nth: i, seed: i });
        if (isAlive && STARS.has(i)) continue;
        if (!round || x > from + 96 || y < HIGH - 24) its.put(x, y); // A card has its count there.
      }
    });
  yield;
  if (ORBS[hour]) {
    const [x, y, size, color] = ORBS[hour];
    for (const [big, fill] of /** @type {[number, string][]} */ ([
      [size + 6, clear(hour === "night" ? light.rim : color, 0.04 * own)],
      [size + 3, clear(hour === "night" ? light.rim : color, 0.07 * own)],
      [size, own < 1 ? clear(color, own) : color],
    ]))
      one(back, fill, (its) => {
        for (let row = 0; row < 2 * big; row++) {
          const half = Math.round(Math.sqrt(big ** 2 - (row - big + 0.5) ** 2));
          its.put(x - (ORBS[hour][4] ? aside : 0) - half, y - big + row, 2 * half);
        }
      });
  }
  yield;
  back.push({ fill: light.sea.map(calm), line: outline(Math.max(from, SEA_FROM - aside), to, () => SEA) });
  yield;
  one(back, clear(calm(light.fog), 0.3), (its) => {
    for (let i = 0; i < 40; i++)
      its.put(
        SEA_FROM - aside + chance(i, 9) * (to + aside - SEA_FROM),
        SEA - 2 - chance(i, 8) ** 1.6 * 24,
        2 + Math.round(chance(i, 10) * 5),
      );
  });
  yield;
  // A thin line of light where the sky meets it.
  one(back, clear(calm(light.rim), light.rims[1]), (its) => its.put(SEA_FROM - aside, SEA - 1, to + aside - SEA_FROM));
  // The city stands in the haze over there. In a low sun behind it it's dark, with its first lights on.
  const behindIt = mix(beyond, zenith, 0.3),
    wall = (color, isLit, isFurther = false) =>
      mix(mix(seen(color, 0.32, isLit), behindIt, isFurther ? 0.5 : 0.14), mix(zenith, INK, 0.2), 0.55 * light.over);
  for (const { fill, cells } of cityOf({
    wall,
    lamps,
    side: light.shades[0] > light.shades[1] ? -1 : 1,
    fog: calm(light.fog),
  })) {
    one(back, fill, (its) => {
      for (const { x, up, wide = 1 } of cells) its.put(x - aside, SEA + up, wide);
    });
    yield;
  }
  const masts = BEACONS.map(({ x, up, turned }) => ({ x: x - aside, y: SEA + up, turned }));
  if (lamps > 0.05)
    for (const { fill, cells } of lightsOnWater(lamps)) {
      one(back, fill, (its) => {
        for (const { x, down, wide } of cells) its.put(x - aside, SEA - down, wide);
      });
      yield;
    }
  for (const [name, cells] of Map.groupBy(ISLAND, ({ wall }) => wall))
    one(back, mix(seen(WALLS[name], 0.24, light.over < 0.5), mix(zenith, INK, 0.2), 0.3 * light.over), (its) => {
      for (const { x, down } of cells) its.put(x - aside, SEA - down);
    });
  if (lamps > 0.05)
    one(back, clear(CITY_LIGHTS.white, lamps), (its) => its.put(ISLAND[0].x - aside, SEA - ISLAND[0].down));
  if (hour === "night")
    // The moon's own way over it.
    for (const [part, first, last] of [
      [0.34, 3, 9],
      [0.24, 9, 18],
      [0.15, 18, 28],
    ])
      one(back, clear(ORBS.night[3], part * own), (its) => {
        for (let down = first; down < last; down++) {
          const half = 1.5 + down / 6;
          if (chance(down, 51) > 0.3)
            its.put(moon.x - half + chance(down, 52) * half, SEA - down, 1 + Math.round(chance(down, 53) * half));
        }
      });
  if (hour === "night" && !isAlive)
    one(back, `${CITY_LIGHTS.red}90`, (its) => masts.forEach(({ x, y }) => its.put(x, y)));
  // The thin line of light along `top`, where that faces it.
  const edge = (into, top, part = 1) => {
    const facing = Map.groupBy([0, 1, 2], (side) => light.rims[side]);
    for (const [strong, sides] of facing)
      if (strong * part > 0.02)
        one(into, clear(calm(light.rim), strong * part), (its) => {
          for (let x = from; x < to; x++) {
            const slope = top(x + 4) - top(x - 4);
            if (sides.includes(slope > 0.8 ? 0 : slope < -0.8 ? 2 : 1)) its.put(x, Math.round(top(x)) - 1);
          }
        });
  };
  const landAt = back.length;
  yield;
  land(back, far, seen("#4a6a5c", 0.62, false), FAR_FOOT);
  yield;
  if (light.rims[1] !== light.rims[0] || light.rims[1] !== light.rims[2]) edge(back, far, 0.55);
  yield;
  back.push({ fill: seen("#35523f", 0.36, false), line: outline(from, to, (x) => Math.max(0, ridge(x))) });
  yield;
  one(back, seen("#35523f", 0.36, false), (its) => {
    // Firs along it, as far as it's a ridge, with a bare stretch now and then.
    for (let x = from; x < FIRS_TO - aside; x += 3 + Math.floor(chance(x, 11) * 2)) {
      if (waves(x + aside, [1, 47, 0.3], [0.6, 19, 0]) > 0.75) continue;
      const foot = Math.round(ridge(x)) - 1,
        high = 3 + Math.floor(chance(x, 12) * 3);
      its.put(x - 1, foot, 3, high - 1).put(x, foot, 1, high + 1);
    }
  });

  // A bare hill, brighter at its crest and with a fine lit edge, and in the shade where it turns away from the light.
  const falls = dark ? 0.55 : 0.15 + 0.3 * lamps; // How much the ground darkens toward its foot: by day in a light sidebar that would be a dark band at the edge.
  const shaded = mix(seen(season.grass, 0), seen(season.grass, 0, false), falls),
    foots = dark || round ? shaded : mix(shaded, light.mist, 0.24 * lamps);
  const hill = function* (top, away, seed, foot = null) {
    const slope = (x) => top(x + 4) - top(x - 4);
    land(front, top, [
      seen(season.dry, away),
      away ? mix(seen(season.grass, away), seen(season.grass, away, false), falls) : foots,
    ]);
    yield;
    const [leftward, rightward] = light.shades;
    for (const [side, fill] of /** @type {[number, string][]} */ ([
      // Where it's steep something else grows, in the light too.
      [
        1,
        foot
          ? clear(mix(seen(season.steep, away), seen(season.steep, away, false), leftward), 0.6)
          : clear(seen(season.oak, away, false), 0.42 * leftward),
      ],
      [-1, clear(seen(season.oak, away, false), (foot ? 0.62 : 0.5) * rightward)],
    ]))
      if (!fill.endsWith("00"))
        one(front, fill, (its) => {
          for (let x = from; x < to; x++) {
            const steep = side * slope(x),
              deep = Math.round(Math.min(26, 3.4 * steep + chance(x >> 1, seed) * Math.min(2, steep)));
            if (deep > 1) its.put(x, Math.round(top(x)) - deep, 1, deep);
          }
        });
    yield;
    // Brush holds on to where it's steep, thicker down by the highway.
    if (foot)
      one(front, seen(mix(season.oak, season.steep, 0.3), away, false), (its) => {
        for (let x = from; x < to; x += 3)
          for (let y = Math.round(foot(x)), n = 0; y < top(x) - 3; y += 3, n++)
            if (slope(x) > 2.4 && chance(x, y + seed) > 0.35 + 0.12 * n) {
              const by = Math.round(2 * chance(y, x));
              its.put(x + by, y, 3).put(x + by, y + 1, 2);
            }
      });
    yield;
    // Behind whoever stands there it's fainter, and gone in the dark, or it'd be a wire.
    edge(front, top, away > 0.1 ? 1 : away ? 1 - 0.45 * lamps : 0.7 * (1 - lamps));
  };
  // What stands on `top` has a shadow, long with the sun low: `all` as [x, y, how high].
  const shadows = (all, top, away) => {
    if (Math.abs(light.casts) > 0.1)
      one(front, clear(seen(season.oak, away, false), 0.4), (its) => {
        for (const [x, y, high] of all)
          for (const [row, share] of [1, 0.7].entries()) {
            const long = Math.round(light.casts * high * share);
            for (let on = Math.min(x, x + long); on <= Math.max(x, x + long); on++)
              if (y - 1 - row < Math.round(top(on)) - 1) its.put(on, y - 1 - row);
          }
      });
  };
  const grown = oaksFor(shipped, wide),
    // Where the highway lies until it goes over the far hill, as [x, y, high] for each lane. Every edge is rounded by itself, so it narrows evenly.
    lanes = [
      { goes: 1, at: [] }, // The near one leads away.
      { goes: -1, at: [] },
    ];
  for (let on = Math.max(ROAD.from, from + aside); on < Math.min(ROAD.to, to + aside); on++) {
    const [near, lane, grass] = [ROAD.at(on), ROAD.lane(on), ROAD.grass(on)];
    let edge = Infinity; // Of the near one, which the other touches once there's no grass between them.
    for (const [i, foot] of [near, near + lane + grass].entries()) {
      const y = Math.min(Math.round(foot), grass < 0.5 ? edge : Infinity),
        high = Math.max(1, Math.round(foot + lane) - y);
      edge = y + high;
      if (y < Math.round(domes(on - aside))) lanes[i].at.push([on - aside, y, high]);
    }
  }
  // Its far edge, since the oaks of the far hill stand behind it.
  const behind = new Map(lanes.flatMap(({ at }) => at.map(([x, y, high]) => [x, y + high])));
  const leaves = [],
    grass = [],
    lights = [];
  const byRoad = (x) => x > ROAD.from && x < ROAD.low;
  let roadAt = 0;
  yield;
  /** @type {[string, (x: number) => number, number][]} */
  const lands = [
    ["domes", domes, 0.17],
    ["front", hills, 0.05],
  ];
  for (const [name, top, away] of lands) {
    yield* hill(top, away, away * 100, name === "domes" && ((x) => ROAD.at(x + aside) + 6));
    yield;
    const [body, bright, trunk] = [cells(), cells(), cells()],
      theirs = grown
        .filter(({ land }) => land === name)
        .map(({ x, size, seed }) => {
          const edge = Math.round(top(x)),
            isFront = name === "front",
            y = edge - (isFront && byRoad(x + aside) ? 5 : 2) - Math.floor(chance(seed, 4) * (isFront ? 7 : 8));
          return [x, Math.max(y, isFront ? Math.round(ground(x)) : (behind.get(x) ?? 0) + 1), size, seed];
        });
    shadows(
      [
        ...theirs.map(([x, y, size]) => [x, y, 3 * size]),
        ...(name === "front"
          ? [
              [house + (light.casts > 0 ? 7 : 0), Math.round(top(house)) - 2, 5],
              ...(isTree(now) ? [[tree, Math.round(top(tree)) - 2, 11]] : []),
            ]
          : []),
      ],
      top,
      away,
    );
    yield;
    oaks(theirs, body, bright, trunk);
    for (const [its, fill] of [
      [trunk, seen("#5a4636", away, false)],
      [body, seen(season.oak, away, false)],
      [bright, seen(mix(season.oak, "#a8b860", 0.35), away)],
    ])
      if (its.rows.size) front.push({ fill, runs: its.runs });
    if (name === "front")
      leaves.push(
        ...bright.runs
          .filter(({ x, y, wide }) => wide > 2 && y > ground(x) + 1 && (x + wide < house - 2 || x > tree + 6))
          .map(({ x, y, wide }) => ({ x, y, wide: Math.min(4, wide - 1) })),
      );
    if (name !== "domes") continue;
    yield;
    // The more the lamps show, the less of the road does, or it would outshine them. They have it glow a little, each lane in its own.
    const paved = mix(seen(ROAD.pale, 0.12), seen(ROAD.dark, 0.12, false), 0.7 * lamps);
    for (const { goes, at } of lanes)
      one(front, lamps ? mix(paved, LAMPS[goes].color, LAMPS[goes].glows * lamps) : paved, (its) => {
        for (const [x, y, high] of at) its.put(x, y, 1, high);
      });
    roadAt = front.length;
  }

  const at = Math.round(hills(house)) - 3;
  yield;
  one(front, seen("#d8cdb8", 0.05), (its) => its.put(house, at, 8, 5));
  yield;
  one(front, seen("#8a4b3a", 0.05), (its) =>
    its
      .put(house - 1, at + 5, 10)
      .put(house, at + 6, 8)
      .put(house + 2, at + 7, 4),
  );
  yield;
  one(front, mix(seen("#4b6070", 0, false), "#ffd38a", Math.min(1, 2 * lamps)), (its) =>
    its.put(house + 5, at + 2, 2, 2),
  );
  yield;
  // What falls out of it, on the wall and down the grass.
  if (lamps)
    for (const [part, rows] of /** @type {[number, number[][]][]} */ ([
      [
        0.3,
        [
          [4, 3, 4],
          [4, 2, 1],
          [7, 2, 1],
          [4, 1, 4],
          [3, -1, 6],
          [3, -2, 7],
        ],
      ],
      [
        0.14,
        [
          [2, -1, 1],
          [9, -1, 1],
          [2, -2, 1],
          [10, -2, 1],
          [2, -3, 9],
          [2, -4, 8],
        ],
      ],
    ]))
      one(front, clear("#ffc878", part * lamps), (its) => {
        for (const [x, y, wide] of rows) its.put(house + x, at + y, wide);
      });
  // From the first of December until the sixth of January one fir beside it is lit.
  yield;
  if (isTree(now)) {
    const foot = Math.round(hills(tree)) - 3,
      high = 13,
      half = (row) => Math.max(0, Math.round((high - row) * 0.36 - (row % 3) * 0.5));
    if (lamps)
      glow(front, tree, foot + 3, "#ffc878", [
        [11, 8, 0.05],
        [7, 5, 0.075],
      ]);
    one(front, seen("#2f5a3c", 0, false), (its) => {
      for (let row = 0; row < high; row++) its.put(tree - half(row), foot + row, 2 * half(row) + 1);
    });
    for (const [nth, color] of LIGHTS.entries())
      one(front, color, (its) => {
        for (let row = 1 + nth; row < high - 1; row += 3) {
          const x = tree - half(row) + Math.floor(chance(row, nth) * (2 * half(row) + 1));
          // One that goes on and off by itself isn't drawn here, or it'd be there under its own light.
          if (chance(row, nth + 5) > 0.4) lights.push({ x, y: foot + row, color });
          if (!isAlive || chance(row, nth + 5) <= 0.4) its.put(x, foot + row);
        }
        if (!nth) its.put(tree - 1, foot + high, 3).put(tree, foot + high - 1, 1, 3);
      });
    // Once it's dark each still glows a little while it's off.
    if (isAlive && lamps)
      one(front, clear("#ffb870", 0.4 * lamps), (its) => lights.forEach(({ x, y }) => its.put(x, y)));
  }

  yield* hill(ground, 0, 4);
  yield;
  one(front, seen(mix(season.grass, season.oak, 0.45), 0), (its) => {
    for (let x = from; x < to; x += 3)
      if (chance(x, 12) > 0.45) {
        const y = ground(x) - 3 - chance(x, 13) * 9;
        its.put(x, y, 1, 1 + Math.round(chance(x, 14)));
        if (y >= 0) grass.push({ x, y: Math.round(y) });
      }
  });
  yield;
  if (season.blooms)
    one(front, seen(season.blooms, 0), (its) => {
      for (let x = from; x < to; x += 3) if (chance(x, 15) > 0.62) its.put(x + 1, ground(x) - 2 - chance(x, 16) * 10);
    });
  // What stands in front of the highway hides its cars too, so there's only a car where its lane is in sight.
  yield;
  const hides = new Set(),
    roadTop = 1 + Math.max(...lanes.flatMap(({ at }) => at.map(([, y, high]) => y + high))),
    paves = new Set(
      lanes.flatMap(({ at }) => at.flatMap(([x, y, high]) => Array.from({ length: high }, (_, i) => `${x} ${y + i}`))),
    );
  for (const { fill, runs = [] } of front.slice(roadAt))
    if (fill.length === 7)
      // What's see-through is only shade.
      for (const { x, y, wide } of runs) if (y < roadTop) for (let i = 0; i < wide; i++) hides.add(`${x + i} ${y}`);
  yield;
  const road = lanes.map(({ goes, at }) => ({
    goes,
    at: new Map(
      at
        .filter(
          ([x, y, high]) => y >= Math.round(hills(x)) && !hides.has(`${x} ${y}`) && !hides.has(`${x} ${y + high - 1}`),
        )
        .map(([x, y, high]) => [
          x,
          {
            y,
            high,
            // The grass right by it, which a car's lights reach too.
            beside: [y - 1, y + high].filter(
              (row) =>
                row >= Math.round(hills(x)) &&
                row < Math.round(domes(x)) &&
                !hides.has(`${x} ${row}`) &&
                !paves.has(`${x} ${row}`),
            ),
          },
        ]),
    ),
  }));
  yield;
  // Whether a cell is in sight past the land. The headland's foot is at the water's far side, with more water before it.
  const isOut = (x, y) =>
    y >= Math.round(Math.max(ridge(x), domes(x), hills(x), ground(x))) && !(y >= FAR_FOOT && y < Math.round(far(x)));
  // Each window over there that goes on and off by itself and that no hill hides. They're drawn with the cars.
  const windows = [];
  if (hour === "night")
    for (const { x, up, seed, tone } of WINDOWS) {
      const [at, y] = [x - aside, SEA + up];
      if (at >= from && at < to && isOut(at, y)) windows.push({ x: at, y, seed, tone });
    }
  yield;
  // What's alive has to be in sight: over all the land, and behind nothing that stands on it.
  const open = (spots) => {
    const seen = spots.filter(({ x, y, wide = 1 }) =>
        [x, x + wide - 1].every((at) => at >= from && at < to && isOut(at, y)),
      ),
      rows = Map.groupBy(seen, ({ y }) => y),
      hidden = new Set();
    for (const { fill, runs = [] } of [...back.slice(landAt), ...front])
      if (fill.length === 7)
        for (const run of runs)
          for (const spot of rows.get(run.y) ?? [])
            if (run.x < spot.x + (spot.wide ?? 1) && spot.x < run.x + run.wide) hidden.add(spot);
    return seen.filter((spot) => !hidden.has(spot));
  };
  // How high the land comes, by what lies in front: `near` hides the fog, and all of it the sky.
  const highest = (tops, shapes) => {
      const at = new Map();
      for (const { fill, runs = [] } of shapes)
        if (fill.length === 7)
          for (const { x, y, wide } of runs)
            for (let on = x; on < x + wide; on++) if (y >= (at.get(on) ?? 0)) at.set(on, y + 1);
      return (x) => Math.max(...tops.map((top) => Math.round(top(x))), at.get(x) ?? 0);
    },
    thinnest = fogAt(0, aside, ridge).at(-1).top;
  yield;
  const near = isAlive && highest([domes, hills], front),
    boat = seen("#f4f1e8", 0.2),
    hull = seen("#3f6a94", 0.2);
  yield;
  const sky =
    isAlive && highest([far, ridge, domes, hills, (x) => SEA + cityTop(x + aside)], [...back.slice(landAt), ...front]);
  yield;
  const { slots, more } = isAlive
    ? yield* livesIn({
        hour,
        own,
        from,
        to,
        seaFrom: SEA_FROM - aside,
        stars,
        windows,
        mast: masts,
        open,
        land: {
          near,
          sky,
          fog: (x) => (x < FOG_TO - aside ? thinnest(x) : 0),
          orb: ORBS[hour] && {
            x: ORBS[hour][0] - (ORBS[hour][4] ? aside : 0),
            y: ORBS[hour][1],
            size: ORBS[hour][2],
          },
        },
        grass,
        leaves,
        lights,
        colors: {
          window: `${CITY_LIGHTS.warm}cc`,
          lamp: CITY_LIGHTS.red,
          isDark: dark,
          wisp: mix(calm(light.fog), "#ffffff", 0.5 - 0.25 * lamps), // On dark fog that much more would be a lamp.
          birds: `${mix(light.haze, "#1c2430", 0.7)}d0`,
          blade: mix(seen(mix(season.grass, season.dry, 0.6), 0), "#fff4d8", 0.08),
          leaf: mix(seen(season.oak, 0.05), "#d9dc96", 0.4),
        },
      })
    : { slots: [], more: [] };
  return {
    from,
    to,
    aside,
    road,
    ferry: isAlive && { sees: (x, y) => x >= from && x < to && y >= near(x) && isOut(x, y), boat, hull },
    windows: windows.filter((one) => !isAlive || !isLive(one)),
    slots,
    more,
    sky: { was, next, part },
    own,
    lamps,
    casts: light.casts,
    // Whether what stands there needs the colors for dark ground, in a light sidebar too: where white stands out from it more than black does.
    isDarkOut: shines(mix(seen(season.dry, 0), foots, 0.5)) < 0.18,
    ridge,
    back,
    front,
    fog: calm(light.fog),
    foot: foots, // The ground's last color, which goes on under it.
    tint: (color) => (hour === "day" ? color : mix(color, light.sky[1], hour === "night" ? 0.2 : 0.1)),
  };
}

// All of it at once, which takes Herdr's engine too long for a draw.
export function sceneOf(how) {
  const making = madeOf(how);
  for (;;) {
    const { done, value } = making.next();
    if (done) return value;
  }
}

// `shapes` as paths, in a box `high` cells high whose left is at the cell `from`.
export const pathsOf = (shapes, { from, high = HIGH, px = CELL }) =>
  shapes.map(({ fill, runs, line }) => {
    const path = PathBuilder.fill(),
      go = (corners) => {
        corners.forEach(([x, y], i) => path[i ? "line_to" : "move_to"]((x - from) * px, (high - y) * px));
        path.close();
      };
    if (line) go(line);
    for (const { x, y, wide } of runs ?? [])
      go([
        [x, y],
        [x + wide, y],
        [x + wide, y + 1],
        [x, y + 1],
      ]);
    return { path: path.build(), fill: Array.isArray(fill) ? down(...fill) : fill };
  });
export const painted = (paths) =>
  paths.map(({ path, fill }) => globalThis.window.paint_path(path, fill).absolute().inset_0().size_full());
// The time each of the fog's layers is drawn at. They move one after another, a step apart, or all of its edge would go at once.
const FOG_STEP = 3 * STEP;
export const fogTimes = (at) => [0, 1, 2].map((i) => FOG_STEP * Math.floor((at + i * STEP) / FOG_STEP) - i * STEP);
// The fog as the town's clock has it, over the back and behind the front.
export const fogOf = ({ from, aside, ridge, fog }, at) =>
  pathsOf(
    fogTimes(at).map((at, i) => {
      const { top, part } = fogAt(at, aside, ridge)[i];
      return { fill: clear(fog, part), line: outline(from, FOG_TO - aside, top, FOG_FOOT) };
    }),
    { from },
  );

// The cars, each a cell further at every step: how far it is until the same ones come again, and where each lane's start, the ones that also go late
// at night first and the ones that only go in the evening last. They're unevenly apart and stay so, or one would run into another.
const AGAIN = 156,
  CARS = [
    [12, 118, 58, 71, 34, 95, 141],
    [31, 104, 76, 149, 11, 57, 128],
  ],
  PAINTS = ["#fbfaf5", "#2c3440", "#3f6a94", "#c0402f"],
  // Once it's dark a car is only its lights, white from the front and red from behind, and what they shed: how much on each cell of the road
  // toward here, which is `ahead` of the one that comes, and further along, where the one that leaves lights its own way. From the third
  // cell on the grass by the road has some of it too. Two cells often share one, since each other strength is one more shape at every step.
  AHEAD = [0.86, 0.66, 0.66, 0.42, 0.42, 0.24, 0.24, 0.1, 0.1],
  LAMPS = {
    1: { color: "#ff4d3d", glows: 0.03, sheds: [0.34, 0.13], ahead: AHEAD.slice(2) },
    "-1": { color: "#fff0cc", glows: 0.05, sheds: AHEAD, ahead: [] },
  },
  BEAM = "#ffdf9e",
  // As it gets dark each puts its lights on in its own time.
  isOn = (lamps, i, n) => lamps > 0.12 + 0.55 * chance(10 * i + n, 77);
// How many go in each lane at `now`: the evening's traffic, and hardly any late at night.
export const trafficAt = (now) => {
  const hour = new Date(now).getHours();
  return hour >= 17 && hour < 22 ? 7 : hour >= 23 || hour < 5 ? 2 : 4;
};
// Which go, as a Set of "lane nth", from `was`: one only comes or goes where nobody sees it.
export function carsOut({ road, aside }, at, was, now) {
  const many = trafficAt(now);
  return new Set(
    road.flatMap(({ goes, at: seen }, i) =>
      CARS[i].flatMap((start, n) => {
        const id = `${i} ${n}`,
          inSight = was && seen.has(whereAt(start, goes, at) - aside);
        return (inSight ? was.has(id) : n < many) ? [id] : [];
      }),
    ),
  );
}
const whereAt = (start, goes, at) => ROAD.from + ((((start + goes * Math.floor(at / STEP)) % AGAIN) + AGAIN) % AGAIN);
// A ferry that goes over the water, and at night the lights of a car on the bridge now and then. Both go by the cars' clock, a cell every so many
// of its steps, and are out of sight for much of their way.
const FERRY = { from: 128, long: 190, steps: 3, down: 9, rows: ["..##..", ".####.", "######"] },
  CROSSES = { long: 130, color: "#fff3d6" };
export function boatsAt({ ferry, aside, lamps }, at) {
  if (!ferry) return [];
  const [boat, hull, light, car] = Array.from({ length: 4 }, () => new Cells()),
    step = Math.floor(at / STEP),
    left = FERRY.from - (Math.floor(step / FERRY.steps) % FERRY.long) - aside,
    put = (its, x, y) => ferry.sees(x, y) && its.put(x, y);
  for (const [i, row] of FERRY.rows.toReversed().entries())
    for (const { index } of row.matchAll(/#/g)) {
      const [x, y] = [left + index, SEA - FERRY.down + i];
      put(i ? boat : hull, x, y);
      if (i === 1) put(light, x, y);
      else if (!i && index % 2) put(light, x, y - 1);
    }
  const on = BRIDGE.from + (step % CROSSES.long);
  if (lamps > 0.5 && on <= BRIDGE.to) put(car, on - aside, SEA + BRIDGE.deck + 1);
  return [
    [hull, ferry.hull],
    [boat, ferry.boat],
    [light, clear(CITY_LIGHTS.warm, lamps)],
    [car, CROSSES.color],
  ].flatMap(([{ runs }, fill]) => (runs.length && !fill.endsWith("00") ? [{ fill, runs }] : []));
}
// Where they are as their clock has it. `out` are those that go, or all.
export function carsAt({ road, aside, lamps: dark }, at, out = null) {
  const lamps = new Map(),
    shed = new Map(), // By cell, the most any of them sheds there.
    sheet = new Map(),
    put = (color, ...cell) => {
      if (!sheet.has(color)) sheet.set(color, new Cells());
      sheet.get(color).put(...cell);
    };
  for (const [i, { goes, at: seen }] of road.entries())
    for (const [n, start] of CARS[i].entries()) {
      if (out ? !out.has(`${i} ${n}`) : n > 3) continue;
      const x = whereAt(start, goes, at) - aside;
      if (!isOn(dark, i, n)) {
        for (let on = x; on < x + Math.round(ROAD.lane(x + aside)) + 1; on++)
          if (seen.has(on)) put(PAINTS[(n + i) % PAINTS.length], on, seen.get(on).y, 1, seen.get(on).high);
        continue;
      }
      const { color, sheds, ahead } = LAMPS[goes];
      if (seen.has(x)) lamps.set(`${i} ${n}`, { cell: `${x} ${seen.get(x).y}`, color, x, y: seen.get(x).y });
      const falls = (x, part, color, k) => {
        const on = seen.get(x);
        if (!on) return;
        const put = (y, part) => {
          const cell = `${x} ${y}`;
          if (!(shed.get(cell)?.part >= part)) shed.set(cell, { x, y, part, color });
        };
        for (let y = on.y; y < on.y + on.high; y++) put(y, part);
        if (color === BEAM && k > 1)
          for (const y of on.beside) put(y, AHEAD[Math.min(AHEAD.length - 1, AHEAD.indexOf(part) + 2)]);
      };
      for (const [k, part] of [sheds[0], ...sheds].entries()) falls(x - k, part, goes < 0 ? BEAM : color, k);
      for (const [k, part] of ahead.entries()) falls(x + 1 + k, part, BEAM, k);
    }
  const under = new Set([...lamps.values()].map(({ cell }) => cell));
  for (const [cell, { x, y, part, color }] of shed) if (!under.has(cell)) put(clear(color, part * dark), x, y);
  for (const { color, x, y } of lamps.values()) put(color, x, y);
  return [...sheet].map(([fill, { runs }]) => ({ fill, runs }));
}
// The windows that are lit after `lived` ms. Each may change every couple of minutes and at a time of its own, so there's one now and then.
const TURNS_MS = 170_000;
export function windowsAt({ windows, own }, lived) {
  const its = new Cells();
  for (const { x, y, seed } of windows)
    if (chance(seed, 17 + Math.floor(lived / TURNS_MS + chance(seed, 18))) > 0.58) its.put(x, y);
  return its.runs.length ? [{ fill: clear(CITY_LIGHTS.warm, 0.9 * own), runs: its.runs }] : [];
}
// All that also moves with nobody pointing at it, and with `pace` of what the pointer adds. `kept` is one `keptCars` for each place that shows it, which
// has the lit windows for a few seconds and what was last drawn. A draw that's late already gives that again: on a full computer Herdr cut
// one off in here, and the hills had its error in place of the cars (12/28).
const LIT_MS = 5000,
  LATE_MS = 15; // Of the 50 ms, since the next piece can be slow too.
/** @returns {{ its: object | null, lit: { nth: number, paths: any[] } | null, drawn: any[] | null }} */
export const keptCars = () => ({ its: null, lit: null, drawn: null });
export function carsOf(its, at, { out = null, lived = 0, pace = 0, kept = keptCars() } = {}) {
  if (kept.its !== its) Object.assign(kept, { its, lit: null, drawn: null });
  const began = Date.now(),
    isLate = () => kept.drawn && Date.now() - began > LATE_MS,
    nth = Math.floor(lived / LIT_MS);
  if (kept.lit?.nth !== nth) kept.lit = { nth, paths: pathsOf(windowsAt(its, lived), its) };
  const all = [...kept.lit.paths];
  for (const shapes of [() => livelierAt(its, lived, pace), () => boatsAt(its, at), () => carsAt(its, at, out)]) {
    if (isLate()) return kept.drawn;
    for (const shape of shapes()) {
      if (isLate()) return kept.drawn;
      all.push(...pathsOf([shape], its));
    }
  }
  return (kept.drawn = all);
}

// A panel has 50 ms to draw itself, and all of this takes longer in Herdr's engine. So it's made ahead, a slice of a few ms at a time, once for an
// hour's light, a season, a width and a count, and until then a place shows the one it had.
const SLICE_MS = 5,
  LOST_MS = 2000, // With no slice for this long its timer went with the view it came from.
  KEPT = 8;
// The hills for `how` (`madeOf`), or null while they're being made. `ready(cx)` is called once they are.
export function scene(kept, how, cx, ready) {
  const { wide, now, dark, shipped = 0, round = 0, still = false } = how,
    lies = JSON.stringify([wide, seasonOf(now), isTree(now), dark, Math.min(MOST_OAKS, shipped), round, still]),
    key = `${lies} ${JSON.stringify(Object.values(lightAt(now)))}`,
    has = kept.get(key);
  if (has?.its) return has.its;
  if (checking()) return null; // Herdr's check warns of any timer it leaves behind.
  if (has && Date.now() - has.at < LOST_MS) {
    has.waits.add(ready);
    return null;
  }
  const mine = { its: null, waits: new Set([ready]), at: Date.now() },
    making = slices(how, key, lies);
  kept.delete(key);
  kept.set(key, mine);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  const goOn = (cx) => {
    const began = (mine.at = Date.now());
    while (Date.now() - began < SLICE_MS) {
      const { done, value } = making.next();
      if (!done) continue;
      mine.its = value;
      const waiting = mine.waits;
      mine.waits = null;
      for (const ready of waiting) ready(cx);
      return;
    }
    cx.timer.after(SLICE_MS, goOn);
  };
  cx.timer.after(0, goOn);
  return null;
}
function* slices(how, key, lies) {
  const made = yield* madeOf(how),
    paths = { back: [], front: [] };
  for (const part of ["back", "front"])
    for (const shape of made[part]) {
      yield;
      paths[part].push(...pathsOf([shape], made));
    }
  return { ...made, ...paths, key, lies, light: lightAt(how.now).is, dark: how.dark };
}
// How wide they're made for a place `wide` px wide, in cells: in steps, so an edge that's dragged mostly shows more or less of the same.
const STEPS = 20;
export const cellsIn = (wide) => STEPS * Math.ceil(wide / CELL / STEPS);
// One of its layers, standing on the bottom and in the middle of what it's in.
export const layer = ({ from, to }, paths, wide) =>
  div()
    .absolute()
    .left(CELL * Math.round((wide / CELL - (to - from)) / 2))
    .bottom(0)
    .w((to - from) * CELL)
    .h(HIGH * CELL)
    .children(painted(paths));
