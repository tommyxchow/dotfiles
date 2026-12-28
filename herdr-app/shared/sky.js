// The sidebar hills and Home's land share one clock and the same pictures of the sky.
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
export const LAND_PICTURES = { wide: 1400, view: { up: 60 }, ridge: { up: 28, down: 54 } };
// Which of them show, and how much of each, as the lights of the hours go over into one another like the skies do.
export const landsOf = ({ was, next, part }) =>
  /** @type {[string, number][]} */ ([[was, Math.min(1, 5 * (1 - part))], ...(part ? [[next, part]] : [])]);
