// Draws the hills at the sidebar's bottom (town-strip.js) and on the card behind "48 shipped today" (shipped-card.js), and nothing else does. From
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
  CITY,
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
import { STARS, isLive, livelierAt, livesIn } from "./town-alive.js";
import { STEP } from "./town-moves.js";
import { CALMER, INK, isCalmer } from "./town-sky.js";
import { chance, isTree, seasonOf, skyAt } from "./town.js";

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
const asideIn = (wide) => Math.max(0, Math.round(SEEN_TO - wide / 2));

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
  const half = wide / 2 - 4;
  return [
    ...OAKS,
    ...Array.from({ length: Math.min(MOST_OAKS, shipped) }, (_, i) => {
      const land = i % 3 === 1 ? "domes" : "front",
        at = Math.round((((i * 0.618 + 0.31) % 1) * 2 - 1) * half),
        near = at - (HOUSE + TREE) / 2, // None stands by the house and its fir.
        x = Math.abs(near) > 20 ? at : at + (near < 0 && at - 21 > -half ? -21 : near < 0 ? 42 : 21);
      return { land, x, size: (land === "front" ? 1.7 : 1.2) + chance(i, 31) * 0.8, seed: i + 50 };
    }),
  ];
};

// All of it for a place `wide` cells wide, as { back, front }: lists of shapes, each { fill, runs } or { fill, line }, where a `fill` is a
// color or two from its top to its bottom. The fog goes between them. The sky is only in it for
// a card, whose corners are `round`. What Herdr itself keeps moving over it (town-alive.js) is left out of the drawing, and with `still` nothing is.
function* madeOf({ wide, now, dark, shipped = 0, round = 0, still = false }) {
  const hour = skyAt(now),
    light = HOURS[hour],
    season = SEASONS[seasonOf(now)],
    from = -Math.ceil(wide / 2),
    to = -from,
    aside = asideIn(wide),
    [far, ridge, domes, hills] = ["far", "ridge", "domes", "front"].map((name) =>
      known((x) => LAND[name](x + aside), from - 4, to + 4),
    ),
    ground = known(groundAt, from - 4, to + 4),
    calm = (color) => (isCalmer(hour, dark) ? mix(color, INK, CALMER) : color);
  // `color` as it's lit, or in the shade, and so `far` away.
  const seen = (color, away, isLit = true) => calm(mix(lit(color, isLit ? light.sun : light.shade), light.haze, away));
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

  const [zenith, end] = light.sky.map(calm),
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
  if (hour === "night")
    one(back, "#dfe6ff8c", (its) => {
      for (let i = 0; i < 26; i++) {
        const x = from + chance(i, 5) * (to - from),
          y = HIGH * (0.64 + (dark || round ? 0.26 : 0.18) * chance(i, 6));
        stars.push({ x: Math.round(x), y: Math.round(y), nth: i, seed: i });
        if (isAlive && STARS.has(i)) continue;
        if (!round || x > from + 96 || y < HIGH - 24) its.put(x, y); // A card has its count there.
      }
    });
  yield;
  if (ORBS[hour]) {
    const [x, y, size, color] = ORBS[hour];
    for (const [big, fill] of [
      [size + 6, clear(color, 0.05)],
      [size + 3, clear(color, 0.07)],
      [size, color],
    ])
      one(back, fill, (its) => {
        for (let row = 0; row < 2 * big; row++) {
          const half = Math.round(Math.sqrt(big ** 2 - (row - big + 0.5) ** 2));
          its.put(x - (x > 60 ? aside : 0) - half, y - big + row, 2 * half);
        }
      });
  }
  yield;
  back.push({ fill: light.sea.map(calm), line: outline(SEA_FROM - aside, to, () => SEA) });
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
  // The city stands in the haze over there, a little darker than the sky it's in front of, and at night with a light here and there.
  one(back, hour === "night" ? mix(end, zenith, 0.7) : mix(end, seen("#4a6a5c", 0.4, false), 0.42), (its) => {
    for (const [x, wide, high] of [...CITY.hill, ...CITY.towers]) its.put(x - aside, SEA, wide, high);
    const { x, over, rows } = CITY.mast;
    for (const [i, row] of rows.toReversed().entries())
      for (const { index } of row.matchAll(/#/g)) its.put(x + index - aside, SEA + over + i);
  });
  yield;
  const lamps = [0, 4].map((on) => ({
    x: CITY.mast.x + on - aside,
    y: SEA + CITY.mast.over + CITY.mast.rows.length - 1,
  }));
  if (hour === "night") {
    // On the water under each tower, in short dashes that get wider apart and fade toward here.
    for (const [part, from, to, least] of [
      [0.24, 2, 6, 0.35],
      [0.15, 6, 11, 0.5],
      [0.08, 11, 17, 0.6],
    ])
      one(back, clear(CITY.lights, part), (its) => {
        for (const [x, wide, high] of CITY.towers)
          for (let down = from; down < Math.min(to, 3 + 1.7 * high); down += 2)
            if (chance(x, down + 40) > least)
              its.put(
                x - aside + Math.round(chance(down, x) * 2 - 1),
                SEA - down,
                wide + Math.round(chance(down, x + 1)),
              );
      });
    if (!isAlive) one(back, CITY.red, (its) => lamps.forEach(({ x, y }) => its.put(x, y)));
  }
  const landAt = back.length;
  yield;
  land(back, far, seen("#4a6a5c", 0.62, false));
  yield;
  back.push({ fill: seen("#35523f", 0.36, false), line: outline(from, to, ridge) });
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
  const falls = dark ? 0.55 : 0.15; // How much the ground darkens toward its foot: in a light sidebar that would be a dark band at the edge.
  const hill = function* (top, away, seed, foot = null) {
    const slope = (x) => top(x + 4) - top(x - 4);
    land(front, top, [seen(season.dry, away), mix(seen(season.grass, away), seen(season.grass, away, false), falls)]);
    yield;
    one(
      front,
      foot ? clear(seen(season.steep, away, false), 0.6) : clear(seen(season.oak, away, false), 0.34),
      (its) => {
        for (let x = from; x < to; x++) {
          const deep = Math.round(Math.min(26, 3.4 * slope(x) + chance(x >> 1, seed) * Math.min(2, slope(x))));
          if (deep > 1) its.put(x, Math.round(top(x)) - deep, 1, deep);
        }
      },
    );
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
    one(front, clear(mix(seen(season.dry, away), "#fff4d8", 0.25), 0.45), (its) => {
      for (let x = from; x < to; x++) if (slope(x) < 0.8) its.put(x, Math.round(top(x)) - 1);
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
    const [body, bright, trunk] = [cells(), cells(), cells()];
    oaks(
      grown
        .filter(({ land }) => land === name)
        .map(({ x, size, seed }) => {
          const edge = Math.round(top(x)),
            isFront = name === "front",
            y = edge - (isFront && byRoad(x + aside) ? 5 : 2) - Math.floor(chance(seed, 4) * (isFront ? 5 : 8));
          return [x, Math.max(y, isFront ? Math.round(ground(x)) : (behind.get(x) ?? 0) + 1), size, seed];
        }),
      body,
      bright,
      trunk,
    );
    for (const [its, fill] of [
      [trunk, seen("#5a4636", away, false)],
      [body, seen(season.oak, away, false)],
      [bright, seen(mix(season.oak, "#a8b860", 0.35), away)],
    ])
      if (its.rows.size) front.push({ fill, runs: its.runs });
    if (name === "front")
      leaves.push(
        ...bright.runs
          .filter(({ x, y, wide }) => wide > 2 && y > ground(x) + 1 && (x + wide < HOUSE - 2 || x > TREE + 6))
          .map(({ x, y, wide }) => ({ x, y, wide: Math.min(4, wide - 1) })),
      );
    if (name !== "domes") continue;
    yield;
    // With the sun low it's half in the shade, or it would outshine the cars' lights. From dusk until dawn those have it glow a little, each lane
    // in its own, as it does from far away.
    const lit = seen(hour === "night" ? ROAD.moonlit : ROAD.pale, 0.12),
      paved = hour === "dawn" || hour === "dusk" ? mix(lit, seen(ROAD.pale, 0.12, false), 0.4) : lit;
    for (const { goes, at } of lanes)
      one(
        front,
        hour === "day" ? paved : mix(paved, LAMPS[goes].color, LAMPS[goes].glows * (hour === "night" ? 1 : 0.6)),
        (its) => {
          for (const [x, y, high] of at) its.put(x, y, 1, high);
        },
      );
    roadAt = front.length;
  }

  const at = Math.round(hills(HOUSE)) - 3,
    isDay = hour === "day";
  yield;
  one(front, seen("#d8cdb8", 0.05), (its) => its.put(HOUSE, at, 8, 5));
  yield;
  one(front, seen("#8a4b3a", 0.05), (its) =>
    its
      .put(HOUSE - 1, at + 5, 10)
      .put(HOUSE, at + 6, 8)
      .put(HOUSE + 2, at + 7, 4),
  );
  yield;
  one(front, isDay ? seen("#4b6070", 0, false) : "#ffd38a", (its) => its.put(HOUSE + 5, at + 2, 2, 2));
  // From the first of December until the sixth of January one fir beside it is lit.
  yield;
  if (isTree(now)) {
    const foot = Math.round(hills(TREE)) - 3,
      high = 13,
      half = (row) => Math.max(0, Math.round((high - row) * 0.36 - (row % 3) * 0.5));
    one(front, seen("#2f5a3c", 0, false), (its) => {
      for (let row = 0; row < high; row++) its.put(TREE - half(row), foot + row, 2 * half(row) + 1);
    });
    for (const [nth, color] of LIGHTS.entries())
      one(front, color, (its) => {
        for (let row = 1 + nth; row < high - 1; row += 3) {
          const x = TREE - half(row) + Math.floor(chance(row, nth) * (2 * half(row) + 1));
          // One that goes on and off by itself isn't drawn, or it'd be there under its own light.
          if (chance(row, nth + 5) > 0.4) lights.push({ x, y: foot + row, color });
          if (!isAlive || chance(row, nth + 5) <= 0.4) its.put(x, foot + row);
        }
        if (!nth) its.put(TREE - 1, foot + high, 3).put(TREE, foot + high - 1, 1, 3);
      });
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
    roadTop = Math.max(...lanes.flatMap(({ at }) => at.map(([, y, high]) => y + high)));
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
        .map(([x, y, high]) => [x, { y, high }]),
    ),
  }));
  yield;
  // Each window over there that no hill hides. They go on and off by themselves, so they're drawn with the cars.
  const windows = new Map();
  if (hour === "night")
    for (const [x, wide, high] of CITY.towers)
      for (let i = 0; i < wide; i++)
        for (let up = 0; up < high - 1 || up < 1; up++) {
          const [at, y] = [x + i - aside, SEA + up];
          if (at >= from && at < to && y >= Math.round(Math.max(far(at), ridge(at), domes(at), hills(at))))
            windows.set(`${at} ${y}`, { x: at, y, seed: 100 * (x + i) + up });
        }
  yield;
  // What's alive has to be in sight: over all the land, and behind nothing that stands on it.
  const open = (spots) => {
    const seen = spots.filter(({ x, y, wide = 1 }) =>
        [x, x + wide - 1].every(
          (at) =>
            at >= from && at < to && y >= Math.round(Math.max(far(at), ridge(at), domes(at), hills(at), ground(at))),
        ),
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
  const near = isAlive && highest([domes, hills], front);
  yield;
  const sky = isAlive && highest([far, ridge, domes, hills], [...back.slice(landAt), ...front]);
  yield;
  const { slots, more } = isAlive
    ? yield* livesIn({
        hour,
        from,
        to,
        seaFrom: SEA_FROM - aside,
        stars,
        windows: [...windows.values()],
        mast: lamps,
        open,
        land: {
          near,
          sky,
          fog: (x) => (x < FOG_TO - aside ? thinnest(x) : 0),
          orb: ORBS[hour] && {
            x: ORBS[hour][0] - (ORBS[hour][0] > 60 ? aside : 0),
            y: ORBS[hour][1],
            size: ORBS[hour][2],
          },
        },
        grass,
        leaves,
        lights,
        colors: {
          window: CITY.lights,
          lamp: CITY.red.slice(0, 7),
          isDark: dark,
          wisp: mix(calm(light.fog), "#ffffff", 0.5),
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
    windows: [...windows.values()].filter((one) => !isAlive || !isLive(one)),
    slots,
    more,
    isLit: hour !== "day",
    ridge,
    back,
    front,
    fog: calm(light.fog),
    foot: mix(seen(season.grass, 0), seen(season.grass, 0, false), falls), // The ground's last color, which goes on under it.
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
  // From dusk until dawn a car is only its lights, white from the front and red from behind, and what they shed on the road: how much on each
  // cell toward here, which is ahead of the one and behind the other.
  LAMPS = {
    1: { color: "#ff6a55", glows: 0.12, sheds: [0.5, 0.3, 0.16, 0.08] },
    "-1": { color: "#ffe9bd", glows: 0.26, sheds: [0.6, 0.42, 0.26, 0.14, 0.07] },
  };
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
// Where they are as their clock has it. `out` are those that go, or all.
export function carsAt({ road, aside, isLit }, at, out = null) {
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
      if (!isLit) {
        for (let on = x; on < x + Math.round(ROAD.lane(x + aside)) + 1; on++)
          if (seen.has(on)) put(PAINTS[(n + i) % PAINTS.length], on, seen.get(on).y, 1, seen.get(on).high);
        continue;
      }
      const { color, sheds } = LAMPS[goes];
      if (seen.has(x)) lamps.set(`${i} ${n}`, { cell: `${x} ${seen.get(x).y}`, color, x, y: seen.get(x).y });
      for (const [k, part] of [sheds[0], ...sheds].entries()) {
        const on = seen.get(x - k);
        if (!on) continue;
        for (let y = on.y; y < on.y + on.high; y++) {
          const cell = `${x - k} ${y}`;
          if (!(shed.get(cell)?.part >= part)) shed.set(cell, { x: x - k, y, part, color });
        }
      }
    }
  const under = new Set([...lamps.values()].map(({ cell }) => cell));
  for (const [cell, { x, y, part, color }] of shed) if (!under.has(cell)) put(clear(color, part), x, y);
  for (const { color, x, y } of lamps.values()) put(color, x, y);
  return [...sheet].map(([fill, { runs }]) => ({ fill, runs }));
}
// The windows that are lit after `lived` ms. Each may change every couple of minutes and at a time of its own, so there's one now and then.
const TURNS_MS = 170_000;
export function windowsAt({ windows }, lived) {
  const its = new Cells();
  for (const { x, y, seed } of windows)
    if (chance(seed, 17 + Math.floor(lived / TURNS_MS + chance(seed, 18))) > 0.58) its.put(x, y);
  return its.runs.length ? [{ fill: CITY.lights, runs: its.runs }] : [];
}
// All that also moves with nobody pointing at it, and with `pace` of what the pointer adds.
export const carsOf = (its, at, { out = null, lived = 0, pace = 0 } = {}) =>
  pathsOf([...windowsAt(its, lived), ...livelierAt(its, lived, pace), ...carsAt(its, at, out)], its);

// A panel has 50 ms to draw itself, and all of this takes longer in Herdr's engine. So it's made ahead, a slice of a few ms at a time, once for an
// hour's light, a season, a width and a count, and until then a place shows the one it had.
const SLICE_MS = 5,
  LOST_MS = 2000, // With no slice for this long its timer went with the view it came from.
  KEPT = 8;
const kept = new Map(); // By key, each { its, waits, at }: the hills once they're made, and what to call then.
// The hills for `how` (`madeOf`), or null while they're being made. `ready(cx)` is called once they are.
export function scene(how, cx, ready) {
  const { wide, now, dark, shipped = 0, round = 0, still = false } = how,
    key = JSON.stringify([
      wide,
      skyAt(now),
      seasonOf(now),
      isTree(now),
      dark,
      Math.min(MOST_OAKS, shipped),
      round,
      still,
    ]),
    has = kept.get(key);
  if (has?.its) return has.its;
  if (checking()) return null; // Herdr's check warns of any timer it leaves behind.
  if (has && Date.now() - has.at < LOST_MS) {
    has.waits.add(ready);
    return null;
  }
  const mine = { its: null, waits: new Set([ready]), at: Date.now() },
    making = slices(how, key);
  kept.delete(key);
  kept.set(key, mine);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  const goOn = (cx) => {
    const began = (mine.at = Date.now());
    while (Date.now() - began < SLICE_MS) {
      const { done, value } = making.next();
      if (!done) continue;
      mine.its = value;
      for (const ready of mine.waits) ready(cx);
      return;
    }
    cx.timer.after(SLICE_MS, goOn);
  };
  cx.timer.after(0, goOn);
  return null;
}
function* slices(how, key) {
  const made = yield* madeOf(how),
    paths = { back: [], front: [] };
  for (const part of ["back", "front"])
    for (const shape of made[part]) {
      yield;
      paths[part].push(...pathsOf([shape], made));
    }
  return { ...made, ...paths, key, light: skyAt(how.now), dark: how.dark };
}
// The sky at the top of a card, for its words to stand on until the hills are made.
export const skyOver = (now) => mix(HOURS[skyAt(now)].sky[0], INK, 0.3);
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
