// The sky over the hills at the sidebar's bottom (hills-scene.js), as facts: its colors by the hour, and how much of it is there from the
// horizon up. It has no edge. It's strongest behind the hills and thins out until it's the sidebar's own color, where the list over it ends.
//
// It's a picture for each hour (herdr-app/draw-sky.mjs), as large as the room there is, since Herdr draws a picture once and then for
// next to nothing, and a color that fades by itself over this far shows stripes on a dark screen.

import { RIM, carWheels } from "./hills-road.js";

// Each hour's color overhead, at the horizon under the sun, and at the horizon away from it.
export const SKY = {
  night: ["#141c3a", "#33446f", "#33446f"],
  dawn: ["#6a68b2", "#ffc096", "#d09ab0"],
  day: ["#4c93cf", "#c9e6f0", "#c9e6f0"],
  dusk: ["#3f386f", "#ff9a52", "#a45c70"],
};
// Where the sun is: how far right of the middle, in shares of how high the sky is, and how wide it glows. The hills' own is at ORBS in hills-bay.js.
export const GLOWS = { dawn: [-0.08, 0.75], dusk: [0.45, 0.8] };
export const INK = "#10141c"; // By day a dark sidebar has it all this much calmer, or it would glare there.
export const STAR = "#dfe6ff";
export const CALMER = 0.2;
// Over a light sidebar a night that thins out is only gray, so there it's bluer and goes on further up.
export const DEEP = ["#33457c", "#2b3963", "#2b3963"];

// Herdr shows a picture whole and never stretches it. So it's this much wider than it's high, for the widest sidebar with the least sky, and what's
// past the sides is cut off.
export const WIDER = 7;
const soft = (share) => share * share * (3 - 2 * share);
const within = (n) => Math.max(0, Math.min(1, n));
// `up` goes from 0 at the horizon to 1 where it ends. How far the horizon's color has turned into the one overhead, and how much is there.
export const turned = (up) => soft(within(up / 0.44));
export const left = (up, isDeep = false) => (1 - within(up)) ** (isDeep ? 1.1 : 1.9);

// How far it goes up in the sidebar, in px: into the room that's free over the hills, and a little under the last rows, where there's too little of
// it left to see. It stays out of the upper half, where a red light says that something needs you.
const UNDER = 44,
  MOST = 0.5;
export const skyTall = ({ hills, horizon, free, whole, wide = 0 }) => {
  const least = Math.max(hills - horizon, Math.ceil(wide / WIDER));
  return Math.round(Math.max(least, Math.min(whole * MOST - horizon, hills - horizon + (free > 0 ? free + UNDER : 0))));
};
// How much more sky than the hills' own the lists always leave it, by how high the window is, so however long they get it's still a painting that
// fades and never land cut off across the water. In one 1080 high the rows need that room more. To have more or less of it, change these two.
const LEAST_FROM = 1080,
  LEAST_MOST = 72;
export const leastAir = (window) =>
  Math.round(LEAST_MOST * Math.max(0, Math.min(1, (window - LEAST_FROM) / (2160 - LEAST_FROM))));
// The room Activity leaves it by having fewer rows, in a sidebar so high.
export const airIn = (whole) => Math.round(Math.max(0, Math.min(140, (whole - 560) * 0.12)));

// The wheels behind what's alive in the hills (hills-alive.js): how large each is and how far over its middle its slot is, in px. The large ones have
// something on their rim that passes through.
/** @type {Record<string, { size: number, far: number }>} */
export const WHEELS = {
  star: { size: 48, far: 16 },
  glint: { size: 48, far: 16 },
  lit: { size: 48, far: 16 },
  lamp: { size: 48, far: 16 },
  gust: { size: 48, far: 16 },
  wisp: { size: 200, far: 84 },
  cloud: { size: 640, far: 300 },
  birds: { size: 440, far: 204 },
  sleigh: { size: 440, far: 204 }, // On Christmas Eve, where the birds go by day.
  ...Object.fromEntries(carWheels.map((name) => [name, { size: 660, far: RIM }])),
};
export const wheelFile = (name) => `turns-${name}.svg`;
