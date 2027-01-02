// What goes on in the hills at the sidebar's bottom with nobody there: a star gets brighter, a window over there goes out, light runs over the
// water, the fog drifts. Each is a slot over a wheel that turns (draw-sky.mjs draws the wheels), whose strength goes up and down around it, so what
// shows in the slot gets brighter and dimmer and never looks like it turns. Herdr turns them by itself: none of it runs a script or draws the
// sidebar again. That's only so in the sidebar's own view, so these stand there (main.js), and Herdr puts what turns over all else that view has,
// so each is only where nothing lies over it.
//
// So they go on whether an agent works or not, and when the processor is full too. Each has a pace of its own, or they'd blink as one.
// What the pointer adds comes with that clock (`livelierAt`), and goes with it.

import { ORBS, SEA } from "./hills-bay.js";
import { WHEELS as OWN, wheelFile } from "./hills-sky.js";
import { chance } from "./hills-day.js";
import { FIRE, fireWheels } from "./shared/fireworks.js";
import { turning } from "./shared/turning.js";
import { FALLS, RAIN } from "./shared/weather.js";

const CELL = 2; // As in hills-scene.js.
const WHEELS = { ...OWN, ...Object.fromEntries([...fireWheels.map((name) => [name, FIRE]), ["rain", RAIN]]) };

const WHITE = "#ffffff";
// The light on the water, by the hour.
const GLINTS = { night: ORBS.night[3], dawn: "#fff0dc", day: WHITE, dusk: "#ffe6b4" };
const twoHex = (part) =>
  Math.round(255 * part)
    .toString(16)
    .padStart(2, "0");
// How long the wheel of one takes, in ms: `from` and up to `more` later.
const PACES = {
  star: { from: 11_000, more: 11_000 },
  lit: { from: 30_000, more: 60_000 },
  glint: { from: 9000, more: 9000 },
  lights: { from: 7000, more: 8000 },
  leaf: { from: 8000, more: 6000 },
};
const LAMP_MS = 6400,
  GUST_MS = 12_000,
  DRIFTS_MS = 200_000,
  CLOUDS_MS = 860_000,
  BIRDS_MS = 128_000;
// `part` of a color that may be see-through already.
const faint = (color, part) =>
  color.slice(0, 7) + twoHex(((color.length > 7 ? Number.parseInt(color.slice(7), 16) : 255) / 255) * part);
const paced = (kind, seed) => Math.round(PACES[kind].from + chance(seed, 71) * PACES[kind].more);
// Which `most` of `all`, always the same ones, spread by chance.
const some = (all, most, salt) =>
  all
    .map((one, i) => [chance(i, salt), one])
    .sort(([a], [b]) => a - b)
    .slice(0, most)
    .map(([, one]) => one);

// Which stars and windows of the hills' own drawing are left out of it, since they're here.
export const STARS = new Set([1, 4, 6, 9, 13, 16, 20, 23]);
export const isLive = ({ seed }) => chance(seed, 61) > 0.45;

// Those with nothing of the land right beside or `under` them.
const roomy = (spots, open, under) => {
  const around = spots.flatMap((spot) =>
      Array.from({ length: under + 1 }, (_, down) => ({
        x: spot.x - 1,
        y: spot.y - down,
        wide: (spot.wide ?? 1) + 2,
        spot,
      })),
    ),
    free = Map.groupBy(open(around), ({ spot }) => spot);
  return spots.filter((spot) => free.get(spot)?.length === under + 1);
};

// What's alive in a scene, in cells, as { slots, more }: a slot is { wheel, x, y, wide, color, ms } and so is one of those the pointer adds. `open(spots)` leaves
// out what the land hides.
export function* livesIn({
  hour,
  own,
  from,
  to,
  seaFrom,
  stars,
  windows,
  mast,
  open,
  land,
  grass,
  leaves,
  lights,
  hasSleigh = false,
  isWet = false,
  colors,
}) {
  const { orb = null } = land,
    slots = [],
    more = [],
    put = (into, wheel, color, pace) => (spot, i) =>
      into.push({ wheel, color, ms: pace(spot.seed ?? i), wide: 1, ...spot });
  if (hour === "night") {
    // One on the ridge would be a lamp there, and one in the moon's glow a speck on it.
    const clear = roomy(stars, open, 2).filter(
      ({ x, y }) => !orb || Math.hypot(x - orb.x, y - orb.y) > 2 * orb.size + 3,
    );
    clear.filter(({ nth }) => STARS.has(nth)).forEach(put(slots, "star", "#f4f6ffc0", (seed) => paced("star", seed)));
    clear
      .filter(({ nth }) => !STARS.has(nth) && nth % 2)
      .forEach(put(more, "star", "#f4f6ffc0", (seed) => paced("star", seed) / 4));
    windows.filter(isLive).forEach(put(slots, "lit", colors.window, (seed) => paced("lit", seed)));
    // One a good while after the other, or they'd be an alarm.
    open(mast).forEach(put(slots, "lamp", colors.lamp, () => LAMP_MS));
  }
  yield;
  const water = [];
  for (let down = 2; down < 24; down += 2)
    for (let x = seaFrom + Math.round(5 * chance(down, 81)); x < to - 6; x += 7)
      water.push({ x: x + Math.round(3 * chance(x, down)), y: SEA - down, wide: 3 + Math.round(2 * chance(down, x)) });
  const shows = roomy(
      water.filter(({ x }) => x > from),
      open,
      1,
    ),
    glint = `${GLINTS[hour]}${hour === "night" ? "90" : "c0"}`;
  yield;
  const first = some(shows, 9, 83);
  first.forEach(put(slots, "glint", glint, (i) => paced("glint", i)));
  some(
    shows.filter((one) => !first.includes(one)),
    10,
    84,
  ).forEach(put(more, "glint", glint, (i) => paced("glint", i) / 4));
  yield;
  // The wind goes over the grass from the left, so a blade further on has it later: its slot is further around the same wheel.
  if (hour !== "night") {
    const blades = some(grass, 24, 85);
    for (const [i, { x, y }] of blades.entries())
      (i < 9 ? slots : more).push({
        wheel: "gust",
        x,
        y,
        wide: 1,
        high: 2,
        color: colors.blade,
        ms: i < 9 ? GUST_MS : GUST_MS / 3,
        turned: (x - from) / 110,
      });
    some(leaves, 11, 86).forEach((spot, i) =>
      put(i < 5 ? slots : more, "gust", colors.leaf, () => paced("leaf", i) / (i < 5 ? 1 : 2))(spot, i),
    );
  }
  yield;
  slots.push(...(yield* wisps({ from, to, land, color: colors.wisp })));
  yield;
  // In the rain no birds fly and no thin cloud shows, so it costs no more than they do.
  if (isWet) slots.push(...rainIn({ from, to, color: colors.rain }));
  else if (hour !== "night") {
    slots.push(...cloudsIn({ hour, from, to, isDark: colors.isDark }));
    const birds = yield* birdsIn({ from: from + SPARE, to: to - BESIDE, land, color: colors.birds });
    if (birds) slots.push(birds);
  } else if (hasSleigh) {
    const way = yield* birdsIn({ from: from + SPARE, to: to - BESIDE, land, color: "#e6cf9c" });
    if (way) slots.push(...comesAndGoes({ ...way, wheel: "sleigh" }));
  }
  // What the next hour hasn't. The fog is there at every hour, and the fir's lights are, which come after this.
  if (own < 1) for (const one of [...slots, ...more]) if (one.wheel !== "wisp") one.color = faint(one.color, own);
  lights.forEach((spot, i) => put(slots, "lit", spot.color, () => paced("lights", i))(spot, i));
  return { slots, more };
}

// The fog's own drift: a brighter wisp now and then from left to right, in the longest stretches it's in plain sight in, one over another. It pours over the
// ridge up to `land.fog(x)` and is hidden up to `land.near(x)`.
const WISP = 3, // As high as one is, in cells.
  LEAST = 43, // And as long as such a stretch is at the least, or what drifts through is cut off at its ends.
  MOST_LONG = 110;
// `what` of each column, a few at a time: each asks for the height of every hill.
function* columns(from, to, what) {
  const all = [];
  for (let x = from; x < to; x++) {
    all.push(what(x));
    if (!(x % 40)) yield;
  }
  return all;
}
function* wisps({ from, to, land, color }) {
  const near = yield* columns(from, to, land.near),
    fog = yield* columns(from, to, land.fog),
    all = [];
  for (let y = 26; y < 46; y += 2) {
    let start = null;
    for (let x = 0; x <= near.length; x++) {
      if (x < near.length && near[x] <= y && fog[x] >= y + WISP) start ??= x;
      else if (start !== null) {
        if (x - start >= LEAST) all.push({ x: from + start, y, wide: Math.min(MOST_LONG, x - start) });
        start = null;
      }
    }
    yield;
  }
  const picked = [];
  for (const one of all.sort((a, b) => b.wide - a.wide || b.y - a.y))
    if (
      picked.length < 3 &&
      picked.every(({ x, y, wide }) => Math.abs(y - one.y) > WISP || one.x > x + wide || x > one.x + one.wide)
    )
      picked.push(one);
  // Once whole and once more down its middle, so it's thin at its top and foot.
  return picked.flatMap((one, i) =>
    [WISP, 1].map((high) => ({
      wheel: "wisp",
      ...one,
      y: one.y + (WISP - high) / 2,
      high,
      color: `${color}${high === 1 ? "50" : "3c"}`,
      ms: DRIFTS_MS * (0.5 + 0.19 * i),
    })),
  );
}
// Over all the land: two thin clouds, and now and then a pair of birds from behind one hill to behind another, out of sight for two thirds of their way.
const CLOUDS = { dawn: "#fbd9c4", day: WHITE, dusk: "#ffd0a4" },
  SHORT = 90, // The least a cloud drifts through.
  CHORD = 92, // How far the birds go, in cells.
  SPARE = 10, // A sidebar can show as many cells less than these at either side.
  BESIDE = 22 + SPARE, // And what the button that folds it all takes at the right.
  TOP = 84; // As in hills-scene.js.
function cloudsIn({ hour, from, to, isDark }) {
  const long = Math.min(MOST_LONG, to - BESIDE - from);
  if (long < SHORT) return [];
  return [
    { y: 70, at: 0.12, part: isDark ? 0.18 : 0.8 },
    { y: 77, at: 1, part: isDark ? 0.13 : 0.62 },
  ].flatMap(({ y, at, part }, i) =>
    // Once whole and once more down its middle, or it'd be a bar.
    [0.45, 0.6].map((share, inside) => ({
      wheel: "cloud",
      x: Math.round(from + at * (to - BESIDE - from - long)),
      y: y + inside,
      wide: long,
      high: 4 - 2 * inside,
      color: CLOUDS[hour] + twoHex(part * share),
      ms: CLOUDS_MS * (1 - 0.23 * i),
    })),
  );
}
// It falls before all but the near hills, in slots side by side, each with a pace of its own, or the same drops would come down in a row.
const SHEETS = 5,
  FALL_MS = 11_000;
function rainIn({ from, to, color }) {
  const wide = Math.ceil((to - from) / SHEETS);
  return Array.from({ length: SHEETS }, (_, i) => ({
    wheel: "rain",
    x: from + i * wide,
    y: 34,
    wide: Math.min(wide, to - from - i * wide),
    high: 44,
    color: `${color}70`,
    ms: Math.round(FALL_MS * (1 + 0.3 * chance(i, 93))),
    turned: FALLS,
  }));
}
// Where the land at both its ends is about as high as the highest between.
function* birdsIn({ from, to, land, color }) {
  const sky = yield* columns(from, to, land.sky);
  let best = null;
  for (let x = 0; x + CHORD <= sky.length; x += 4) {
    let y = 0;
    for (let on = x; on < x + CHORD; on += 2) y = Math.max(y, sky[on]);
    const off = 2 * y - sky[x + 4] - sky[x + CHORD - 4] + Math.abs(from + x + CHORD / 2) / 20;
    if (!best || off < best.off) best = { x: from + x, y, off };
    if (!(x % 32)) yield;
  }
  if (!best || best.y >= TOP - 14) return null;
  const high = Math.min(14, TOP - best.y);
  return {
    wheel: "birds",
    x: best.x,
    y: best.y,
    wide: CHORD,
    high,
    far: WHEELS.birds.far - (high * CELL) / 2 + 7, // At their highest they're this near the slot's top.
    color,
    ms: BIRDS_MS,
  };
}

// One that's as wide as the birds' way in pieces, fainter toward both of its ends, for what's too large to come out of nowhere. Each shows the same wheel.
const ENDS = ["28", "60", "98", "d0"],
  END = 4; // How long each is, in cells.
function comesAndGoes({ x, y, wide, high, far, color, ...one }) {
  const mid = { x: x + wide / 2, y: y + high / 2 + (WHEELS[one.wheel].far - far) / CELL },
    inner = ENDS.length * END,
    put = (from, wide, color) => ({ ...one, x: from, y, wide, high, color, mid, goes: 1 });
  return [
    put(x + inner, wide - 2 * inner, color),
    ...ENDS.flatMap((part, i) => [
      put(x + i * END, END, color + part),
      put(x + wide - (i + 1) * END, END, color + part),
    ]),
  ];
}

// What the pointer adds, `pace` of it, after `lived` ms, as shapes like the scene's own.
const SHADES = 5;
export function livelierAt({ more = [] }, lived, pace) {
  if (!pace) return [];
  const sheets = new Map();
  for (const [i, { x, y, wide, high = 1, color, ms, turned = chance(i, 91) }] of more.entries()) {
    const swell = Math.max(0, Math.cos((lived / ms - turned) * 2 * Math.PI)) ** 2,
      shade = Math.round(SHADES * swell * pace);
    if (!shade) continue;
    const most = color.length > 7 ? Number.parseInt(color.slice(7), 16) : 200,
      fill = `${color.slice(0, 7)}${twoHex((most * shade) / SHADES / 255)}`;
    if (!sheets.has(fill)) sheets.set(fill, []);
    for (let row = 0; row < high; row++) sheets.get(fill).push({ x, y: y + row, wide });
  }
  return [...sheets].map(([fill, runs]) => ({ fill, runs }));
}

// What drifts through a slot, which is much longer than what may lie over a part of it.
const DRIFTS = new Set(["wisp", "cloud", "birds", "sleigh", "rain"]);
/** @type {Transition} */
const FADES = { duration: 240, easing: "ease-out" };
// One slot, `left` and `bottom` in px in what it's in. `turned` is how far around the wheel it is.
export const drifts = ({ wheel }) => DRIFTS.has(wheel);
// What `gathered` takes of one that doesn't (turning.js).
export const wheelOf = (one) => ({
  ...one,
  file: wheelFile(one.wheel),
  size: WHEELS[one.wheel].size,
  far: one.far ?? WHEELS[one.wheel].far,
});
export function slot({
  wheel,
  left,
  bottom,
  wide,
  tall,
  color,
  ms,
  turned = 0,
  far = WHEELS[wheel].far,
  off = null,
  isUnder = false,
  turns = true,
}) {
  // One of the road's lies at the top of its wheel or at the foot, and `off` is how far its middle is from here.
  return turning({ file: wheelFile(wheel), size: WHEELS[wheel].size, far, wide, tall, color, ms, turned, off, turns })
    .absolute()
    .left(left)
    .bottom(bottom)
    .when(DRIFTS.has(wheel), (el) =>
      el
        .id(`alive-${wheel}-${left}-${bottom}`)
        .opacity(isUnder ? 0 : 1)
        .transition("opacity", FADES),
    );
}

// A scene's slots in px, in a room `wide` px wide it's in the middle of (`layer` in hills-scene.js). One that the room's edge would cut isn't there.
export function placed({ from, to, slots }, wide) {
  const left = CELL * Math.round((wide / CELL - (to - from)) / 2) - from * CELL;
  return slots
    .map(({ x, y, wide, high = 1, ...one }) => ({
      ...one,
      left: left + x * CELL,
      bottom: y * CELL,
      wide: wide * CELL,
      tall: high * CELL,
    }))
    .map((one) => (["wisp", "cloud", "rain"].includes(one.wheel) || one.mid ? cut(one, wide) : one))
    .filter((one) => one.wide > 0 && one.left >= 0 && one.left + one.wide <= wide)
    .map((one) => (one.mid ? { ...one, off: offOf(one, left + one.mid.x * CELL, one.mid.y * CELL) } : one));
}
// How far from a slot's middle its wheel's is, whose top is at `x` and `up` for what goes to the right, and whose foot is for what goes to the left.
const offOf = ({ wheel, goes, left, wide, bottom, tall }, x, up) => ({
  x: x - left - wide / 2,
  up: goes * WHEELS[wheel].far + bottom + tall / 2 - up,
});
const cut = (one, wide) => {
  const left = Math.max(0, one.left);
  return { ...one, left, wide: Math.min(wide, one.left + one.wide) - left };
};
// With what lies over them just now as `boxes` of { left, bottom, wide, tall }: a small one under those is left out, and one that drifts `isUnder`.
// Of the road, the ferry's way and the bridge only what's under them is. Fireworks go off in front of whoever `flies`, or a bite was taken out of one.
export const clearOf = (slots, boxes) =>
  slots
    .flatMap((one) => (one.off ? besides(one, boxes) : one))
    .map((one) => ({
      ...one,
      isUnder: boxes.some(
        (box) =>
          !(box.flies && /^(?:fire-|rain$)/.test(one.wheel)) &&
          one.left < box.left + box.wide &&
          box.left < one.left + one.wide &&
          one.bottom < box.bottom + box.tall &&
          box.bottom < one.bottom + one.tall,
      ),
    }))
    .filter(({ wheel, isUnder }) => !isUnder || DRIFTS.has(wheel));
function besides(one, boxes) {
  let all = [one];
  for (const box of boxes)
    if (one.bottom < box.bottom + box.tall && box.bottom < one.bottom + one.tall)
      all = all.flatMap((part) =>
        [
          [part.left, Math.min(part.left + part.wide, box.left)],
          [Math.max(part.left, box.left + box.wide), part.left + part.wide],
        ].flatMap(([a, b]) =>
          b > a
            ? [
                {
                  ...part,
                  left: a,
                  wide: b - a,
                  off: { ...part.off, x: part.off.x + part.left + part.wide / 2 - (a + b) / 2 },
                },
              ]
            : [],
        ),
      );
  return all;
}
export const starSlots = (stars, turns = true) =>
  stars.map(({ i, left, up, part }) =>
    slot({
      wheel: "star",
      left,
      bottom: up,
      wide: CELL,
      tall: CELL,
      color: `#f4f6ff${twoHex(Math.min(1, 1.7 * part))}`,
      ms: paced("star", i + 40),
      turns,
    }),
  );
