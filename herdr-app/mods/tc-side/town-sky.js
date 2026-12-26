// The sky over the hills at the sidebar's bottom (town-scene.js), as facts: its colors by the hour, and how much of it is there from the
// horizon up. It has no edge. It's strongest behind the hills and thins out until it's the sidebar's own color, where the list over it ends.
//
// It's a picture for each hour (herdr-app/draw-sky.mjs), as large as the room there is, since Herdr draws a picture once and then for
// next to nothing, and a color that fades by itself over this far shows stripes on a dark screen.

// Each hour's color overhead and at the horizon.
export const SKY = {
  night: ["#141c3a", "#33446f"],
  dawn: ["#51557f", "#e9a88f"],
  day: ["#4c93cf", "#c9e6f0"],
  dusk: ["#4a4777", "#f2a566"],
};
export const INK = "#10141c"; // By day a dark sidebar has it all this much calmer, or it would glare there.
export const CALMER = 0.2;
export const isCalmer = (hour, dark) => dark && (hour === "day" || hour === "dawn");
export const skyFile = (hour, dark) => `sky-${hour}${isCalmer(hour, dark) ? "-calm" : ""}.png`;

// Herdr shows a picture whole and never stretches it. So it's this much wider than it's high, for the widest sidebar with the least sky, and what's
// past the sides is cut off.
export const WIDER = 7;
const soft = (share) => share * share * (3 - 2 * share);
const within = (n) => Math.max(0, Math.min(1, n));
// `up` goes from 0 at the horizon to 1 where it ends. How far the horizon's color has turned into the one overhead, and how much is there.
export const turned = (up) => soft(within(up / 0.44));
export const left = (up) => (1 - within(up)) ** 1.9;

// How far it goes up in the sidebar, in px: into the room that's free over the hills, and a little under the last rows, where there's too little of
// it left to see. It stays out of the upper half, where a red light says that something needs you.
const UNDER = 44,
  MOST = 0.5;
export const skyTall = ({ town, horizon, free, whole, wide = 0 }) => {
  const least = Math.max(town - horizon, Math.ceil(wide / WIDER));
  return Math.round(Math.max(least, Math.min(whole * MOST - horizon, town - horizon + (free > 0 ? free + UNDER : 0))));
};
// The room Activity leaves it by having fewer rows, in a sidebar so high.
export const airIn = (whole) => Math.round(Math.max(0, Math.min(140, (whole - 560) * 0.12)));

// The wheels behind what's alive in the hills (town-alive.js): how large each is and how far over its middle its slot is, in px. The large ones have
// something on their rim that passes through.
export const WHEELS = {
  star: { size: 48, far: 16 },
  glint: { size: 48, far: 16 },
  lit: { size: 48, far: 16 },
  lamp: { size: 48, far: 16 },
  gust: { size: 48, far: 16 },
  wisp: { size: 200, far: 84 },
  cloud: { size: 640, far: 300 },
  birds: { size: 440, far: 204 },
};
export const wheelFile = (name) => `turns-${name}.svg`;
