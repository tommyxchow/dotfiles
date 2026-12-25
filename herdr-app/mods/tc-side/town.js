// What the hours, the season and the day make of the Bay's hills (town-scene.js), as facts, with nothing drawn.

import { shippedOn } from "./shared/shipped.js";
import { hourOf, sunTimes } from "./shared/sun.js";

// Looks random, and comes out the same every time.
export const chance = (a, b = 0) => {
  let h = (Math.imul(a + 101, 374761393) + Math.imul(b + 7, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function skyAt(at) {
  const hour = hourOf(at),
    { rise, set } = sunTimes(at);
  if (hour < rise - 0.6 || hour >= set + 0.7) return "night";
  if (hour < rise + 1.2) return "dawn";
  return hour < set - 1.2 ? "day" : "dusk";
}
// By the month alone, as the weather services count them.
export const seasonOf = (at) =>
  ["winter", "spring", "summer", "fall"][Math.floor(((new Date(at).getMonth() + 1) % 12) / 3)];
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
