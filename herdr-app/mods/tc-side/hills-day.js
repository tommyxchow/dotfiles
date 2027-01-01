// What the hours, the season and the day make of the Bay's hills (hills-scene.js), as facts, with nothing drawn.

import { shippedOn } from "./shared/shipped.js";

// Looks random, and comes out the same every time.
export { chance } from "./hills-chance.js";

// Whether two lights are so near that going from one to the other shows nothing.
const ORDER = ["night", "dawn", "day", "dusk"];
export function isNear(...lights) {
  const [a, b] = lights.map(({ was, part }) => ORDER.indexOf(was) + part),
    apart = Math.abs(a - b);
  return Math.min(apart, ORDER.length - apart) < 0.1;
}
// By the month alone, as the weather services count them.
export const seasonOf = (at) =>
  ["winter", "spring", "summer", "fall"][Math.floor(((new Date(at).getMonth() + 1) % 12) / 3)];
// How the land looks on its way from one season to the next, over two weeks before the month that has it and two after, a step every other day, so nothing
// turns overnight: { from, to, part }.
const DAY = 86_400_000,
  TURNS = 14;
export function turnOf(at) {
  const d = new Date(at),
    season = seasonOf(at);
  for (const later of [0, 1]) {
    const first = new Date(d.getFullYear(), d.getMonth() + later, 1).getTime(),
      days = Math.floor((at - first) / DAY),
      [from, to] = [seasonOf(first - DAY), seasonOf(first)];
    if (from !== to && days >= -TURNS && days < TURNS)
      return { from, to, part: (2 * Math.floor(days / 2) + TURNS) / (2 * TURNS) };
  }
  return { from: season, to: season, part: 0 };
}
export function isTree(at) {
  const d = new Date(at);
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
}

// What happens in it, from today's count and the days' before it, the newest first, as many as the log has whole.
const WEEK = 6;
export function happens(count, before) {
  const [yesterday = null] = before,
    beats = yesterday > 0 && count > yesterday,
    most = beats && before.length >= WEEK && before.slice(0, WEEK).every((one) => count > one);
  return { beats, most, more: beats ? count - yesterday : 0 };
}
export const saysOf = ({ most, more }) => (most ? "the most in a week" : more ? `${more} more than yesterday` : "");

// The same from the log, whose first entry is at `from`.
export function dayIn({ entries, from }, count, now = Date.now()) {
  const d = new Date(now),
    before = [];
  for (let i = 1; i <= WEEK; i++) {
    const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, 12).getTime();
    if (noon - 12 * 3600_000 < from) break;
    before.push(shippedOn(entries, noon).length);
  }
  return happens(count, before);
}
