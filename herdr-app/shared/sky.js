// The sidebar hills and Home's land share one clock, and so the light of each hour.
import { hourOf, nightTurns, sunTimes } from "./sun.js";

const turnsOf = (at) => {
  const { rise, set } = sunTimes(at),
    { ends, starts } = nightTurns(at);
  return /** @type {[number, string, string][]} */ ([
    [ends, "night", "dawn"],
    [rise + 1.2, "dawn", "day"],
    [set - 1.2, "day", "dusk"],
    [starts, "dusk", "night"],
  ]);
};
export const skyAt = (at) => turnsOf(at).findLast(([from]) => hourOf(at) >= from)?.[2] ?? "night";
// One light goes over into the next through these many steps, from this long before it turns until as long after, in hours.
const EASES = 1 / 3,
  STEPS = 32;
// The light at `at`: what's `is` there most, and how far, as a `part` of 1, it has gone from `was` into `next`.
export function lightAt(at) {
  const hour = hourOf(at),
    is = skyAt(at),
    turn = turnsOf(at).find(([from]) => Math.abs(hour - from) < EASES);
  if (!turn) return { is, was: is, next: is, part: 0 };
  const [from, was, next] = turn;
  return { is, was, next, part: (Math.floor(((hour - from) / EASES + 1) * (STEPS / 2)) + 0.5) / STEPS };
}

export const isCalmer = (hour, dark) => dark && (hour === "day" || hour === "dawn");
export const isDeep = (hour, dark) => !dark && hour === "night";
export const skyFile = (hour, dark) =>
  `sky-${hour}${isCalmer(hour, dark) ? "-calm" : isDeep(hour, dark) ? "-deep" : ""}.png`;

// While one hour goes over into the next, that one's picture comes in over the first, which
// stays whole until it's nearly there, or the background would show through both.
export const skiesOf = ({ sky: { was, next, part }, dark }) =>
  /** @type {[string, number][]} */ ([
    [skyFile(was, dark), Math.min(1, 5 * (1 - part))],
    ...(part ? [[skyFile(next, dark), part]] : []),
  ]);
// The pictures of Home's landscape (tc-docs/home-land.js, drawn by herdr-app/land-pictures.mjs): how wide, in px, and how many cells of 2px each goes up over
// the foot of the row it's for and down under it.
// `city` is how many cells from the right end San Francisco starts.
// The meadow is for all the rows at once: it goes `deep` down to where what lies on it is as large as it gets, and the part of it after that comes `again` and again.
export const LAND_PICTURES = {
  wide: 1400,
  city: 136,
  view: { up: 78 },
  meadow: { up: 24, deep: 230, again: 240, ends: 32, left: 52 },
};
// The lie of the land as it goes down to the bay, by how far from its right end, and how far up the meadow's far edge is there.
export const coast = (x, wide = 9) => 1 / (1 + Math.exp((x - 150) / wide));
export const wave = (x, ...all) =>
  all.reduce((sum, [high, long, from]) => sum + high * Math.sin((x / long + from) * 2 * Math.PI), 0);
export const meadowEdge = (x) => 15.5 + wave(x, [1.3, 330, 0.1], [0.6, 120, 0.4]) - 7 * coast(x - 36, 26);
// How far the middle of the meadow's path is from its right end, so many cells `down` from its far edge. It starts at the bay.
export function pathAt(down) {
  const { deep, again } = LAND_PICTURES.meadow,
    on = down < deep ? Math.log(1 + down / 26) / Math.log(1 + deep / 26) : 1 + (down - deep) / again;
  return 118 + 46 * Math.sin(2 * Math.PI * on) * farIn(down) + 30 * Math.sin(Math.PI * Math.min(1, on));
}
// From nearly 0 at the far edge to 1 where things on it are as large as they get.
export const farIn = (down) => Math.min(1, (down + 10) / (LAND_PICTURES.meadow.deep + 10));
// What stands on it here and there, wide and high in cells.
export const GROWS = { oak: [40, 29], young: [26, 20], stones: [14, 7], poppies: [20, 9] };
// Which of them show, and how much of each, as the lights of the hours go over into one another like the skies do.
export const landsOf = ({ was, next, part }) =>
  /** @type {[string, number][]} */ ([[was, Math.min(1, 5 * (1 - part))], ...(part ? [[next, part]] : [])]);
// And of the ponds on it, by who's at one: whoever `swims` is in the middle of the first, and has the `over` one in front of them, and one of the `shore`
// stands at the second. `front` is for the small ones at the front of the sidebar's hills. How wide each is, how far to the right its middle is of theirs, and how many cells it goes up over their feet and down under them, the reeds too.
export const PONDS = {
  swims: { wide: 36, right: 0, up: 11, down: 6 },
  over: { wide: 36, right: 0, up: 5, down: 6 },
  shore: { wide: 22, right: 14, up: 8, down: 5 },
  front: { wide: 19, right: 0, up: 5, down: 3 },
};
