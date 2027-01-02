// Draws the hills at the sidebar's bottom (hills-strip.js), and nothing else does. From
// the back to the front there's the sky, the sea with a far city on it and the coast's hills running down to it, a dark ridge with firs, the fog
// that spills over it, bare hills with trees and a highway along the far one, and the ground whoever is at work stands on. What makes it the Bay is
// all in hills-bay.js: the colors by the hour and the season, and how everything lies. Each thing that shipped today is an oak on the hills.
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
  FAR_ROAD,
  ROAD,
  SEA,
  SEA_FROM,
  SEASONS,
  SEEN_TO,
  TREE,
  fogAt,
  groundAt,
  waves,
} from "./hills-bay.js";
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
  tintAt,
} from "./hills-city.js";
import { STARS, isLive, livelierAt, livesIn } from "./hills-alive.js";
import { drives, paintsAt, sails, trafficAt } from "./hills-road.js";
import { STEP } from "./hills-moves.js";
import { SPOTS } from "./hills-roam.js";
import { fireworks, fireworksAt } from "./shared/fireworks.js";
import { landOn } from "./shared/holidays.js";
import { piecesOf } from "./hills-feasts.js";
import { isCalmer, lightAt } from "./shared/sky.js";
import { GRAY, weatherAt } from "./shared/weather.js";
import { CALMER, INK, STAR } from "./hills-sky.js";
import { chance, isTree, seasonOf, turnOf } from "./hills-day.js";

export const CELL = 2; // In px.
export const HIGH = 84;
const LIGHTS = ["#ffd36b", "#ff7a5c", "#8fd0ff"]; // On the fir.
const FIRST = 60, // The seed of a day's first tree. Those that are always there have smaller ones.
  ROOMY = 16; // So many of a day look for a place where their top is nowhere near somebody's feet. Past those it's a wood with no room for that, as in a sidebar under 300px.
const SHOWS = 3; // So many cells of a tree at the least are in sight beside the others.
const BESIDE = Array.from({ length: 49 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2)); // The nearest first, in cells.
const MOST_TREES = 60; // More than that would hide the hills, and the card has the count in words.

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

// Most are oaks. Now and then one is a cypress, flat and blown toward the land by the wind off the sea, and one a tall redwood, on the side by the sea
// with nothing beside it (`isClear`): where the fog drifts one that tall would stand in its way, and in a clump its top looks like a chimney.
const kindOf = (seed, isClear) =>
  isClear && chance(seed, 76) < 0.5 ? "redwood" : chance(seed, 77) < 0.7 ? "oak" : "cypress";
function grow(list, body, light, trunk, isClear) {
  for (const [i, [x, y, size, seed]] of list.entries()) {
    const wide = Math.round(3 * size + 2 * size * chance(seed, 1)),
      high = Math.max(3, Math.round(wide * 0.62)),
      kind = kindOf(seed, isClear(x, i));
    if (kind === "redwood") {
      const tall = Math.round(4 * size + 2 + 2 * chance(seed, 79));
      trunk.put(x, y - 1, 1, 2);
      for (let row = 0; row < tall; row++) {
        const half = Math.round((1 - row / tall) * size * 1.05 - (row % 3 === 2 ? 0.7 : 0));
        body.put(x - Math.max(0, half), y + 1 + row, 2 * Math.max(0, half) + 1);
        if (half > 0 && row % 3 === 1) light.put(x, y + 1 + row, half + 1);
      }
      continue;
    }
    if (kind === "cypress") {
      const stem = Math.max(2, Math.round(size));
      for (let row = -1; row < stem; row++) trunk.put(x + Math.round(row / 2), y + row, 1);
      // As three flat layers, the middle one the widest.
      for (const [row, share] of [0.72, 1.1, 0.66].entries()) {
        const across = Math.max(2, Math.round(share * wide)),
          at = x + Math.round(stem / 2) - Math.round(across * (0.36 + 0.06 * row));
        body.put(at, y + stem + row, across);
        if (row) light.put(at + 1, y + stem + row, Math.max(1, Math.round(across * 0.55)));
      }
      continue;
    }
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
// The trees there are: those that are always there (OAKS), and one more for each thing that shipped, each day's in the same places, so one more
// moves none of the others.
export const treesFor = (shipped, wide) => {
  const half = wide / 2 - 4,
    home = homeIn(wide) + (HOUSE + TREE) / 2;
  return [
    ...OAKS,
    ...Array.from({ length: Math.min(MOST_TREES, shipped) }, (_, i) => {
      const land = i % 3 === 1 ? "domes" : "front",
        // Where the sea begins, and on the near hill none stands by the house and its fir.
        to = Math.min(half, SHORE[land] - asideIn(wide)),
        [left, right] = land === "front" ? [Math.max(-half, home - 20), Math.min(to, home + 20)] : [to, to],
        on = ((i * 0.618 + 0.88) % 1) * (left + half + to - right) - half;
      return {
        land,
        x: Math.round(on < left ? on : on + right - left),
        size: (land === "front" ? 1.7 : 1.2) + chance(i, 31) * 0.8,
        seed: i + FIRST,
      };
    }),
  ];
};
const SHORE = { front: 58, domes: 46 };

// The land's colors, on its way from one season to the next too.
const colorsIn = (now) => {
  const { from, to, part } = turnOf(now),
    color = (name) => mix(SEASONS[from][name], SEASONS[to][name], part);
  return {
    grass: color("grass"),
    dry: color("dry"),
    oak: color("oak"),
    steep: color("steep"),
    blooms: SEASONS[seasonOf(now)].blooms, // As the ground under it has them.
  };
};
const lightIn = (now, weather) => {
  const { was, next, part } = lightAt(now),
    light = part ? between(HOURS[was], HOURS[next], part) : HOURS[was],
    gray = GRAY[weather];
  return gray ? under(light, gray) : light;
};
// The same light with clouds over it: less of the sun, no sharp edges, and everything a little grayer.
const under = (light, gray) => ({
  ...light,
  sun: mix(light.sun, light.shade, 0.5 * gray),
  grays: light.grays + 0.25 * gray,
  haze: grayed(light.haze, 0.55 * gray),
  fog: grayed(light.fog, 0.5 * gray),
  sea: light.sea.map((color) => grayed(color, 0.55 * gray)),
  sky: light.sky.map((color) => grayed(color, 0.6 * gray)),
  rims: light.rims.map((rim) => rim * (1 - 0.9 * gray)),
  casts: light.casts * (1 - gray),
  over: light.over * (1 - gray),
});

// How everything there is colored at `now`: `seen` gives a color as it's lit, or in the shade, and so `far` away, and `foot` is the ground's last one.
function paintOf({ now, dark, round = 0, weather = weatherAt(now) }) {
  const { was, next, part, is } = lightAt(now),
    light = lightIn(now, weather),
    { lamps } = light,
    season = colorsIn(now),
    calmer =
      CALMER *
      (part ? between(Number(isCalmer(was, dark)), Number(isCalmer(next, dark)), part) : Number(isCalmer(is, dark))),
    calm = (color) => (calmer ? mix(color, INK, calmer) : color),
    seen = (color, away, isLit = true) =>
      calm(
        mix(lit(light.grays ? grayed(color, light.grays) : color, isLit ? light.sun : light.shade), light.haze, away),
      ),
    falls = dark ? 0.55 : 0.15 + 0.3 * lamps, // How much the ground darkens toward its foot: by day in a light sidebar that would be a dark band at the edge.
    shaded = mix(seen(season.grass, 0), seen(season.grass, 0, false), falls);
  return { light, season, calm, seen, falls, foot: dark || round ? shaded : mix(shaded, light.mist, 0.24 * lamps) };
}
// What can be shown before any of it is made: which sky, and the ground's color.
export function plainAt({ now, dark }) {
  const { was, next, part, is } = lightAt(now);
  return { sky: { was, next, part }, light: is, dark, foot: paintOf({ now, dark }).foot };
}

// All of it for a place `wide` cells wide, as { back, front }: lists of shapes, each { fill, runs } or { fill, line }, where a `fill` is a
// color or two from its top to its bottom. The fog goes between them. The sky is only in it for
// a card, whose corners are `round`. What Herdr itself keeps moving over it (hills-alive.js) is left out of the drawing, and with `still` nothing is.
function* madeOf({ wide, now, dark, shipped = 0, round = 0, still = false }) {
  const { is: hour, was, next, part } = lightAt(now),
    weather = round || still ? "clear" : weatherAt(now), // A card and a window where nothing moves keep the plain one.
    { light, season, calm, seen, falls, foot } = paintOf({ now, dark, round, weather }),
    // What only one hour has, like its stars, fades out until halfway into the next, and what that one has comes in from there.
    own = part ? Math.abs(2 * part - 1) : 1,
    { lamps } = light,
    turn = turnOf(now),
    summer = (turn.to === "summer" ? turn.part : 0) + (turn.from === "summer" ? 1 - turn.part : 0),
    party = round || still ? null : fireworksAt(now), // Where nothing moves there are none, and the moon stays.
    day = landOn(now),
    isMoonless = Boolean(party || day.isMoonless || weather === "rain"),
    from = -Math.ceil(wide / 2),
    to = -from,
    aside = asideIn(wide),
    [house, tree] = [HOUSE, TREE].map((x) => x + homeIn(wide)),
    [far, ridge, domes, hills] = ["far", "ridge", "domes", "front"].map((name) =>
      known((x) => LAND[name](x + aside), from - 4, to + 4),
    ),
    ground = known(groundAt, from - 4, to + 4);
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
    lights = [], // What goes on and off by itself: the fir's, and a holiday's flames.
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
  // Over the sidebar it's a picture behind all this (hills-sky.js), and on a card it's whole up to its round corners.
  if (round) {
    back.push({ fill: [mix(zenith, INK, 0.3), middle], line: rounded(from, to, bends, round) });
    yield;
    back.push({ fill: [middle, end], line: band(from, to, bends, SEA) });
  }
  yield;
  const orbs = { ...ORBS, night: day.moon ?? ORBS.night },
    moon = { x: orbs.night[0] - aside, y: orbs.night[1], size: orbs.night[2] };
  // What a holiday has in the land (hills-feasts.js), one of its places at a time.
  const pieces = day.things
    ? [
        ...piecesOf(day.things, {
          house,
          tree,
          at: Math.round(hills(house)) - 3,
          hills,
          ground,
          aside,
          sea: SEA,
          moon,
          nth: day.nth ?? 0,
        }),
      ]
    : [];
  const feast = function* (where, into, away) {
    for (const { part, glow: its, letters, isNight, isDay, where: place } of pieces) {
      if (place !== where) continue;
      const shows = part * (isNight ? (hour === "night" ? own : 0) : isDay ? 1 - lamps : 1);
      if (shows < 0.02) continue;
      if (its && lamps) {
        const [wide, high, color] = its.rings;
        glow(into, its.x, its.y, color, [
          [wide, high, 0.07],
          [Math.round(wide * 0.65), Math.round(high * 0.65), 0.1],
        ]);
      }
      for (const { cells, day, night, isFlame } of letters) {
        const color = night ? mix(seen(day.slice(0, 7), away), night, lamps) : seen(day, away);
        if (day.length > 7 && !lamps) continue; // Not lit yet.
        if (isFlame && lamps) lights.push(...cells.map((cell) => ({ ...cell, color: night })));
        one(
          into,
          shows < 1 ? clear(color, shows) : isFlame && lamps && isAlive ? mix(color, INK, 0.3 * lamps) : color,
          (its) => {
            for (const { x, y } of cells) its.put(x, y);
          },
        );
      }
      yield;
    }
  };
  if (hour === "night" && weather !== "rain")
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
  if (orbs[hour] && !(hour === "night" && isMoonless)) {
    const [x, y, size, color] = orbs[hour];
    for (const [big, fill] of /** @type {[number, string][]} */ ([
      [size + 6, clear(hour === "night" ? light.rim : color, 0.04 * own)],
      [size + 3, clear(hour === "night" ? light.rim : color, 0.07 * own)],
      [size, own < 1 ? clear(color, own) : color],
    ]))
      one(back, fill, (its) => {
        for (let row = 0; row < 2 * big; row++) {
          const half = Math.round(Math.sqrt(big ** 2 - (row - big + 0.5) ** 2)),
            left = x - (orbs[hour][4] ? aside : 0);
          // A young moon is only its edge toward where the sun went down.
          const dark =
            hour === "night" && day.isYoungMoon && big === size
              ? Math.sqrt(Math.max(0, (size - 0.6) ** 2 - (row - big - 0.9) ** 2))
              : 0;
          if (dark) {
            const from = Math.round(left - 2.6 + dark);
            if (from < left + half) its.put(from, y - big + row, left + half - from);
          } else its.put(left - half, y - big + row, 2 * half);
        }
      });
  }
  if (weather !== "clear") {
    // Clouds round all about, each at a height of its own so their feet make no line, in banks with a gap between, and all along the sky in the rain.
    const isRain = weather === "rain",
      gray = mix(calm(light.haze), lamps > 0.9 ? INK : "#eef1f4", isRain ? 0.05 : 0.3);
    for (const [y, tall, part, salt] of isRain
      ? [
          [71, 12, 0.3, 31],
          [65, 9, 0.26, 37],
        ]
      : [[68, 11, 0.24, 31]]) {
      one(back, clear(gray, part), (its) => {
        for (let x = from - 10, i = 0; x < to; i++) {
          const wide = 18 + Math.round(30 * chance(i, salt)),
            high = Math.round(tall * (0.6 + 0.4 * chance(i, salt + 1))),
            foot = y + Math.round(7 * (chance(i, salt + 3) - 0.5)),
            widest = 0.3 * high; // A low belly, and the longer way up.
          for (let row = 0; row < high; row++) {
            const off = row < widest ? (widest - row) / (1.3 * widest) : (row - widest) / (high - widest),
              half = Math.round((wide / 2) * Math.sqrt(Math.max(0, 1 - off ** 2)));
            if (half) its.put(x + Math.round(wide / 2) - half, foot + row, 2 * half);
          }
          x += Math.round(wide * (isRain || i % 5 < 4 ? 0.6 : 1.9));
        }
      });
      yield;
    }
  }
  yield* feast("sky", back, 0.05);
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
    tints: day.lights,
  })) {
    one(back, fill, (its) => {
      for (const { x, up, wide = 1 } of cells) its.put(x - aside, SEA + up, wide);
    });
    yield;
  }
  const masts = BEACONS.map(({ x, up, turned }) => ({ x: x - aside, y: SEA + up, turned }));
  if (lamps > 0.05)
    for (const { fill, cells } of lightsOnWater(lamps, day.lights)) {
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
  if (hour === "night" && !isMoonless)
    // The moon's own way over it.
    for (const [part, first, last] of [
      [0.34, 3, 9],
      [0.24, 9, 18],
      [0.15, 18, 28],
    ])
      one(back, clear(orbs.night[3], part * own), (its) => {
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
  yield* feast("bay", back, 0.14);
  yield;
  land(back, far, seen("#4a6a5c", 0.62, false), FAR_FOOT);
  yield;
  if (light.rims[1] !== light.rims[0] || light.rims[1] !== light.rims[2]) edge(back, far, 0.55);
  // The highway, on its way to the bridge, and its lamps.
  const farRoad = Array.from({ length: FAR_ROAD.to - FAR_ROAD.from }, (_, i) => {
    const x = FAR_ROAD.from + i;
    return { x: x - aside, y: SEA + Math.round(FAR_ROAD.up(x, BRIDGE.deck)), isLamp: i % 5 === 2 };
  }).filter(({ x, y }) => y < Math.round(far(x)));
  one(back, mix(seen(ROAD.pale, 0.34), seen(ROAD.dark, 0.34, false), 0.5 * lamps), (its) =>
    farRoad.forEach(({ x, y }) => its.put(x, y)),
  );
  if (lamps > 0.05)
    one(back, clear(CITY_LIGHTS.warm, 0.6 * lamps), (its) =>
      farRoad.forEach(({ x, y, isLamp }) => isLamp && its.put(x, y + 1)),
    );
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
  yield;
  // A nearer row of them down its slope, with less haze on it, so it's a wood and no wall.
  one(back, seen("#2f4b39", 0.24, false), (its) => {
    for (let x = from; x < FIRS_TO - aside - 6; x += 4 + Math.floor(chance(x, 21) * 4)) {
      const foot = Math.round(ridge(x)) - 6 - Math.round(chance(x, 22) * 5),
        high = 3 + Math.floor(chance(x, 23) * 2);
      its
        .put(x - 1, foot, 3, 1)
        .put(x - 1, foot + 1, 2, high - 2)
        .put(x, foot, 1, high);
    }
  });

  // A bare hill, brighter at its crest and with a fine lit edge, and in the shade where it turns away from the light.
  const hill = function* (top, away, seed, brushFrom = null) {
    const slope = (x) => top(x + 4) - top(x - 4);
    land(front, top, [
      seen(season.dry, away),
      away ? mix(seen(season.grass, away), seen(season.grass, away, false), falls) : foot,
    ]);
    yield;
    const [leftward, rightward] = light.shades;
    for (const [side, fill] of /** @type {[number, string][]} */ ([
      // Where it's steep something else grows, in the light too.
      [
        1,
        brushFrom
          ? clear(mix(seen(season.steep, away), seen(season.steep, away, false), leftward), 0.6)
          : clear(seen(season.oak, away, false), 0.42 * leftward),
      ],
      [-1, clear(seen(season.oak, away, false), (brushFrom ? 0.62 : 0.5) * rightward)],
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
    if (brushFrom)
      one(front, seen(mix(season.oak, season.steep, 0.3), away, false), (its) => {
        for (let x = from; x < to; x += 3)
          for (let y = Math.round(brushFrom(x)), n = 0; y < top(x) - 3; y += 3, n++)
            if (slope(x) > 2.4 && chance(x, y + seed) > 0.35 + 0.12 * n) {
              const by = Math.round(2 * chance(y, x));
              its.put(x + by, y, 3).put(x + by, y + 1, 2);
            }
      });
    yield;
    // Behind whoever stands there it's fainter, and gone in the dark, or it'd be a wire.
    edge(front, top, away > 0.1 ? 1 : away ? 0.6 - 0.2 * lamps : 0.4 * (1 - lamps));
  };
  // Grass in the hills' own cells: short strokes of a lighter and a darker green, thick below the crest and none further down, so a slope isn't one smooth color.
  const turf = (top, away, seed, deep, ends = (_x) => 0) => {
    for (const [part, color, salt] of /** @type {[number, string, number][]} */ ([
      [0.5, mix(season.dry, "#fff4d8", 0.12), 0],
      [0.38, mix(season.grass, season.oak, 0.5), 40],
    ]))
      one(front, clear(seen(color, away), part * (1 - 0.45 * lamps)), (its) => {
        for (let x = from; x < to; x += 2)
          for (let down = 2; down < deep; down += 2) {
            const y = Math.round(top(x)) - down;
            if (y < ends(x) || chance(x + seed, y + salt) > 0.17 * (1 - down / deep) + 0.02) continue;
            its.put(x + (y & 1), y, 2 + Math.round(3 * chance(y + seed, x)));
          }
      });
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
  const grown = treesFor(shipped, wide),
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
  // Its far edge, since the trees of the far hill stand behind it.
  const behind = new Map(lanes.flatMap(({ at }) => at.map(([x, y, high]) => [x, y + high])));
  // Nobody rests on top of a tree: on its leaves one looked left there by a flood. So a tree with leaves at one's feet has its own foot a little
  // further up or down its hill, or else stands beside that place. With room for it, `isClean`, its top doesn't end near those feet either, which looks
  // the same. The far hill's leaves that the near one hides don't count.
  const rests = Object.values(SPOTS)
      .filter(({ isSea }) => !isSea)
      .map(({ x, up }) => ({ x: x - aside, up })),
    // Whether one may stand there. A tree of the far hill that showed isn't put where the near one hides all of it.
    fits = (tree, isClear, isFront, mustShow, isClean) => {
      const near = rests.filter(({ x }) => Math.abs(x - tree[0]) < 24);
      if (!near.length) return true;
      const body = cells();
      grow([tree], body, cells(), cells(), () => isClear);
      const seen = isFront ? body.runs : body.runs.filter(({ x, y }) => y >= hills(x));
      if (!seen.length) return !mustShow;
      return near.every((rest) => {
        const at = (from, to) =>
          seen.filter(({ x, wide }) => x < rest.x + to && x + wide > rest.x + from).map(({ y }) => y);
        if (at(-5, 5).some((y) => y === rest.up || y === rest.up - 1)) return false;
        return (
          !isClean ||
          [-2, 0, 2].every((by) => {
            const ends = Math.max(...at(by, by + 1));
            return ends < rest.up - 4 || ends > rest.up + 3;
          })
        );
      });
    };
  const roomy = wide < 150 ? 0 : FIRST + ROOMY;
  const leaves = [],
    crowns = [], // What's a tree's leaves, as runs, so nobody lies down on top of one.
    trees = [], // Where each stands. Both are for the tests.
    grass = [];
  const byRoad = (x) => x > ROAD.from && x < ROAD.low;
  let roadAt = 0;
  yield;
  /** @type {[string, (x: number) => number, number][]} */
  const lands = [
    ["domes", domes, 0.17],
    ["front", hills, 0.05],
  ];
  // Where a land runs into the water: a strip of sand, and surf in front of it, with a gap now and then. Further up it's a hill with the water behind it.
  const edgeOf = (x) => Math.round(Math.max(domes(x), hills(x), ground(x))),
    wet = (x) => edgeOf(x) < 27 && x > SEA_FROM - aside;
  const shore = (top) => {
    const ends = (x) => wet(x) && Math.round(top(x)) === edgeOf(x);
    one(front, seen("#e6d3a3", 0.08), (its) => {
      for (let x = from; x < to; x++) if (ends(x)) its.put(x, edgeOf(x) - 1, 1, edgeOf(x) < edgeOf(x - 2) ? 2 : 1);
    });
    one(front, clear(calm(mix(light.fog, "#ffffff", 0.5 * (1 - lamps))), 0.8), (its) => {
      for (let x = from; x < to; x++)
        if (ends(x) && chance(x >> 3, 26) > 0.15) its.put(x + 1, edgeOf(x), 1 + Number(chance(x, 27) > 0.7));
    });
  };
  for (const [name, top, away] of lands) {
    yield* hill(top, away, away * 100, name === "domes" && ((x) => ROAD.at(x + aside) + 6));
    yield;
    turf(top, away, name === "front" ? 7 : 3, name === "front" ? 20 : 12, name === "front" ? ground : () => 0);
    yield;
    shore(top); // Before its trees, which stand on it.
    yield;
    const [body, bright, trunk] = [cells(), cells(), cells()],
      isFront = name === "front",
      theirs = [],
      isAlone = (x) => x > FOG_TO - aside && theirs.every(([at]) => Math.abs(at - x) > 7); // Only those before it, so none changes as another is planted.
    const taken = new Set(), // The cells with leaves of this hill so far. One all inside those wouldn't show.
      cellsOf = (tree, isClear) => {
        const its = cells();
        grow([tree], its, cells(), cells(), () => isClear);
        return its.runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => 1000 * y + x + i));
      },
      shows = (tree, isClear) => cellsOf(tree, isClear).filter((cell) => !taken.has(cell)).length > SHOWS;
    for (const { x: at, size, seed } of grown.filter(({ land }) => land === name)) {
      const places = function* () {
        for (const by of BESIDE) {
          const x = at + by,
            edge = Math.round(top(x)),
            least = isFront ? Math.round(ground(x)) : (behind.get(x) ?? 0) + 1,
            y = Math.max(
              least,
              edge - (isFront && byRoad(x + aside) ? 5 : 2) - Math.floor(chance(seed, 4) * (isFront ? 7 : 8)),
            );
          if (by && (Math.abs(x) > wide / 2 - 4 || x > SHORE[name] - aside)) continue;
          if (by && isFront && x > house - 8 && x < tree + 8) continue;
          if (by && theirs.some(([other]) => Math.abs(other - x) < 3)) continue; // Or it'd hide behind that one.
          yield [x, y, size, seed];
          for (let on = 1; on < 9; on++)
            for (const other of [y + on, y - on]) if (other >= least && other < edge) yield [x, other, size, seed];
        }
      };
      let first = null,
        spare = null, // For a wood so full that all of them stand behind others.
        good = null;
      for (const one of places()) {
        first ??= one;
        const [x, y] = one;
        if (trees.some((other) => other.isMoved && other.land === name && other.x === x && other.y === y)) continue;
        if (!fits(one, isAlone(x), isFront, one !== first)) continue;
        spare ??= one;
        if (roomy && !shows(one, isAlone(x))) continue;
        const isClean = seed >= roomy || fits(one, isAlone(x), isFront, one !== first, true);
        if (isClean || !good) good = one;
        if (isClean) break;
      }
      const place = good ?? spare ?? first;
      for (const cell of cellsOf(place, isAlone(place[0]))) taken.add(cell);
      theirs.push(place);
      trees.push({ land: name, x: place[0], y: place[1], size, isMoved: place !== first });
      yield;
    }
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
    grow(
      theirs,
      body,
      bright,
      trunk,
      (x, i) => x > FOG_TO - aside && theirs.slice(0, i).every(([at]) => Math.abs(at - x) > 7),
    );
    for (const [its, fill] of [
      [trunk, seen("#5a4636", away, false)],
      [body, seen(mix(season.oak, season.grass, 0.35 * lamps), away, false)], // At night it was a black lump.
      [bright, seen(mix(season.oak, "#a8b860", 0.35), away)],
    ])
      if (its.rows.size) front.push({ fill, runs: its.runs });
    crowns.push(...body.runs.map((run) => ({ ...run, land: name })));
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
      one(
        front,
        lamps ? mix(paved, ...(goes < 0 ? ["#fff0cc", 0.05 * lamps] : ["#ff4d3d", 0.03 * lamps])) : paved,
        (its) => {
          for (const [x, y, high] of at) its.put(x, y, 1, high);
        },
      );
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

  yield* feast("hill", front, 0.03);
  yield* hill(ground, 0, 4);
  yield;
  turf(ground, 0, 11, 13);
  yield;
  // Tufts along its edge, or it'd be one straight line from side to side.
  one(front, seen(mix(season.grass, season.dry, 0.35), 0), (its) => {
    for (let x = from; x < to; x += 2)
      if (chance(x, 24) > 0.5 && !wet(x)) its.put(x, Math.round(ground(x)), 1, 1 + Number(chance(x, 25) > 0.6));
  });
  shore(ground);
  yield;
  one(front, seen(mix(season.grass, season.oak, 0.45), 0), (its) => {
    // Grass in clumps stands over the water's near edge, which is level here and would be a ruled line.
    for (let x = from; x < to; x++)
      if (wet(x) && chance(x >> 3, 28) > 0.4 && chance(x, 29) > 0.45)
        its.put(x, Math.round(ground(x)) - 1, 1, 2 + Math.round(2 * chance(x, 30) * chance(x >> 3, 31)));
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
  // The windows over there that no hill hides. Nearly half go on and off by themselves (hills-alive.js), and the rest are lit or dark all evening.
  const windows = [];
  if (hour === "night")
    for (const { x, up, seed, tone } of WINDOWS) {
      const [at, y] = [x - aside, SEA + up];
      if (at >= from && at < to && isOut(at, y))
        windows.push({
          x: at,
          y,
          seed,
          tone,
          color: `${tintAt(day.lights, x, seed, "warm")}cc`,
        });
    }
  for (const [color, all] of Map.groupBy(windows, ({ color }) => color.slice(0, 7)))
    one(back, clear(color, 0.9 * own), (its) => {
      for (const { x, y, seed } of all) if (!(isAlive && isLive({ seed })) && chance(seed, 17) > 0.42) its.put(x, y);
    });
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
    thinnest = fogAt(0, aside, ridge, summer).at(-1).top;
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
          orb: orbs[hour] && {
            x: orbs[hour][0] - (orbs[hour][4] ? aside : 0),
            y: orbs[hour][1],
            size: orbs[hour][2],
          },
        },
        grass,
        leaves,
        lights,
        hasSleigh: Boolean(day.hasSleigh),
        isWet: weather === "rain",
        colors: {
          window: `${CITY_LIGHTS.warm}cc`,
          lamp: CITY_LIGHTS.red,
          isDark: dark,
          wisp: mix(calm(light.fog), "#ffffff", 0.5 - 0.25 * lamps), // On dark fog that much more would be a lamp.
          birds: `${mix(light.haze, "#1c2430", 0.7)}d0`,
          blade: mix(seen(mix(season.grass, season.dry, 0.6), 0), "#fff4d8", 0.08),
          leaf: mix(seen(season.oak, 0.05), "#d9dc96", 0.4),
          rain: mix(calm(light.haze), "#eef4ff", 0.55 - 0.25 * lamps),
        },
      })
    : { slots: [], more: [] };
  yield;
  // What drives and sails (hills-road.js). With less motion asked for the cars stand on the road, on wheels that don't turn.
  const sees = (x, y) => isOut(x, y) && y >= near(x),
    moving = round
      ? []
      : [
          ...drives({ lanes: road, many: trafficAt(now), nth: paintsAt(now), lamps, faint: clear }),
          ...(isAlive
            ? sails({
                from,
                to,
                aside,
                sees,
                sea: SEA,
                span: { from: BRIDGE.from - aside, to: BRIDGE.to - aside, y: SEA + BRIDGE.deck + 1 },
                lamps,
                own,
                boat,
                hull,
                warm: CITY_LIGHTS.warm,
                faint: clear,
              })
            : []),
        ];
  yield;
  const fires =
    party && hour === "night"
      ? fireworks(party)
          .map(({ x, up, down, color, ...one }) => ({
            ...one,
            x: x - aside,
            y: SEA + (up ?? -down),
            color: own < 1 ? clear(color, own) : color,
          }))
          .filter(({ x, y, wide }) => sees(x, y) && sees(x + wide - 1, y))
      : [];
  yield;
  return {
    from,
    to,
    aside,
    road, // This one and the next are for the tests.
    windows,
    many: trafficAt(now),
    slots: [...moving, ...slots, ...fires],
    more,
    sky: { was, next, part },
    own,
    lamps,
    casts: light.casts,
    // Whether what stands there needs the colors for dark ground, in a light sidebar too: where white stands out from it more than black does.
    isDarkOut: shines(mix(seen(season.dry, 0), foot, 0.5)) < 0.18,
    ridge,
    back,
    front,
    crowns,
    trees,
    summer,
    fog: calm(light.fog),
    foot, // The ground's last color, which goes on under it.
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
// The fog as the hills' clock has it, over the back and behind the front.
export const fogOf = ({ from, aside, ridge, fog, summer }, at) =>
  pathsOf(
    fogTimes(at).map((at, i) => {
      const { top, part } = fogAt(at, aside, ridge, summer)[i];
      return { fill: clear(fog, part), line: outline(from, FOG_TO - aside, top, FOG_FOOT) };
    }),
    { from },
  );

// What the pointer adds, `pace` of it after `lived` ms, as paths. `kept` is one `keptMore` for each place that shows it, which has what was last drawn.
// A draw that's late already gives that again: on a full computer Herdr cut one off in here, and the hills had its error in its place (12/28).
const LATE_MS = 15; // Of the 50 ms, since the next piece can be slow too.
/** @returns {{ its: object | null, drawn: any[] | null }} */
export const keptMore = () => ({ its: null, drawn: null });
export function moreOf(its, { lived = 0, pace = 0, kept = keptMore() } = {}) {
  if (kept.its !== its) Object.assign(kept, { its, drawn: null });
  const began = Date.now(),
    isLate = () => kept.drawn && Date.now() - began > LATE_MS,
    all = [];
  for (const shape of livelierAt(its, lived, pace)) {
    if (isLate()) return kept.drawn;
    all.push(...pathsOf([shape], its));
  }
  return (kept.drawn = all);
}

// A panel has 50 ms to draw itself, and all of this takes longer in Herdr's engine. So it's made ahead, a slice of a few ms at a time, once for an
// hour's light, a season, a width and a count, and until then a place shows the one it had.
const SLICE_MS = 5,
  BARE_MS = 25, // With none to show till then, since the room is empty and a busy computer gives each next slice late. Under 50, where a press is felt to wait.
  KEPT = 8;
export const LOST_MS = 2000; // With no slice for this long its timer went with the view it came from.
// The hills for `how` (`madeOf`), or null while they're being made, sooner where it `isBare` till then. `ready(cx)` is called once they are.
export function scene(kept, how, cx, ready) {
  const { wide, now, dark, shipped = 0, round = 0, still = false, isBare = false } = how,
    lies = JSON.stringify([
      wide,
      Object.values(turnOf(now)),
      seasonOf(now),
      isTree(now),
      dark,
      Math.min(MOST_TREES, shipped),
      round,
      still,
    ]),
    key = `${lies} ${JSON.stringify(Object.values(lightAt(now)))} ${trafficAt(now)} ${paintsAt(now)} ${JSON.stringify([fireworksAt(now), landOn(now), weatherAt(now)])}`,
    has = kept.get(key);
  if (has?.its) return has.its;
  if (checking()) return null; // Herdr's check warns of any timer it leaves behind.
  if (has && Date.now() - has.at < LOST_MS) {
    has.waits.add(ready);
    return null;
  }
  const mine = { wide, its: null, waits: new Set([ready]), at: Date.now() },
    making = slices(how, key, lies);
  kept.delete(key);
  kept.set(key, mine);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  const goOn = (cx) => {
    const began = (mine.at = Date.now());
    while (Date.now() - began < (isBare ? BARE_MS : SLICE_MS)) {
      const { done, value } = making.next();
      if (!done) continue;
      mine.its = value;
      // Each step of sunset used to keep another 4 MB. The strip holds both sides of a fade itself. Keep other
      // widths for a drag back, and leave unfinished work and newer requests alone if this one finished late.
      if (kept.get(key) === mine)
        for (const [name, previous] of kept) {
          if (previous === mine) break;
          if (previous.wide === wide && previous.its) kept.delete(name);
        }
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
