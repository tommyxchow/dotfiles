// The weather over the sidebar's hills and the city on Home: clear, cloudy, or a light rain. It's made up from the season and the day alone, so it never asks where the
// computer is, and it's the same in every panel. A day with something of its own in the land, like fireworks, is always clear.
import { landOn } from "./holidays.js";

// How many days of ten are wet and how many more are cloudy, by the month, as they about are by the Bay. To have none, make them all zero.
const DAYS = [
  [2.6, 3], // January
  [2.4, 3],
  [2, 2.5],
  [1, 2.5],
  [0.4, 2],
  [0, 1.5],
  [0, 1.5],
  [0, 1.5],
  [0.2, 1.5],
  [0.8, 2],
  [1.8, 2.5],
  [2.6, 3],
];
const NIGHT_MS = 5 * 3600_000; // A day goes on until it's light, so nothing turns at midnight.
// From 0 to 1, the same for the same day.
function chanceOf(day) {
  let h = Math.imul(day + 101, 374761393) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** @returns {"clear" | "cloudy" | "rain"} */
export function weatherAt(at) {
  const d = new Date(at - NIGHT_MS);
  if (Object.keys(landOn(at)).length) return "clear";
  const by = 10 * chanceOf(Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)),
    [wet, cloudy] = DAYS[d.getMonth()];
  return by < wet ? "rain" : by < wet + cloudy ? "cloudy" : "clear";
}
// How gray the light is.
export const GRAY = { clear: 0, cloudy: 0.45, rain: 0.8 };
export const RAIN = { size: 760, far: 320 };
export const rainFile = "turns-rain.svg";
// The rain falls where the right side of a wheel goes down.
export const FALLS = 0.25;
