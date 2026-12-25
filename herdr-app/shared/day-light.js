// The colors of the light over Home, Docs and the Inbox (lamp.js), all of them here: a pixel sky for each time of day, in the blocks of the town at
// the sidebar's bottom, and embers for when something waits on you. A sky is five tones from the edge it hangs from down to the last wisps, once for a
// dark window and once for a light one. The second is the one behind the words, so it's a quiet one, and the horizon's colors are under them. `hue` is the one color it's
// known by, which the headline under it catches a little of.
//
// To change one: change it here, then run `node herdr-app/draw-light.mjs`, which draws the pictures the window shows. None is near the red,
// which is the only one that means something.

import { hourOf, sunTimes } from "./sun.js";

// How long a picture is and how far down it reaches, in blocks. It goes on seamlessly where it ends, so a page has as many side by side as it takes.
export const LONG = 960,
  HIGH = 24,
  BLOCK = 2; // In px, as in the town (tc-side/town.js), which a test holds.

// `from` and `to` are when it's wholly that light, in hours from sunrise, noon or sunset. In between, one turns into the next.
export const DAY = [
  {
    id: "dawn",
    says: "First light",
    from: { rise: -0.5 },
    to: { rise: 0.6 },
    hue: { dark: "#ffb277", light: "#ffcf98" },
    dark: ["#34558f", "#2c3a63", "#74506a", "#8a5f3c", "#3d2d20"],
    light: ["#a3c0ee", "#cbd6f2", "#f0c6cd", "#ffcfa4", "#ffe8cf"],
  },
  {
    id: "morning",
    says: "Morning",
    from: { rise: 1.8 },
    to: { noon: -1.2 },
    hue: { dark: "#6cc3ee", light: "#7fd0ff" },
    dark: ["#1f5f86", "#1a4761", "#1d5672", "#19455a", "#142c37"],
    light: ["#8accf2", "#b9e0f6", "#a2d7f4", "#c1e5f6", "#dff0f5"],
  },
  {
    id: "midday",
    says: "Midday",
    from: { noon: -0.4 },
    to: { noon: 1.4 },
    hue: { dark: "#a9d8ee", light: "#a5d8f2" },
    dark: ["#2d5f7a", "#22434f", "#28505f", "#213d48", "#18272d"],
    light: ["#b0daf4", "#d2e9f6", "#c0e1f4", "#d9edf5", "#ebf4f4"],
  },
  {
    id: "golden",
    says: "The hour before sunset",
    from: { set: -1.3 },
    to: { set: -0.2 },
    hue: { dark: "#ffab2e", light: "#ffc257" },
    dark: ["#6b4a26", "#46321c", "#8a5a1c", "#6b4516", "#352411"],
    light: ["#f3cf98", "#fbe0ae", "#ffd27a", "#ffdf9c", "#ffefcd"],
  },
  {
    id: "dusk",
    says: "Dusk",
    from: { set: 0.3 },
    to: { set: 0.9 },
    hue: { dark: "#a976ea", light: "#c493ff" },
    dark: ["#33306b", "#45305f", "#823f63", "#7f4a2a", "#3a2618"],
    light: ["#b3abea", "#ddd4f3", "#ecb0c6", "#ffbf9a", "#ffe0ca"],
  },
  {
    id: "night",
    says: "Night",
    from: { set: 1.9 },
    to: { rise: -1.4 },
    hue: { dark: "#4d6fd6", light: "#8199f2" },
    dark: ["#2c418c", "#213169", "#263a7a", "#1d2c5c", "#141d3a"],
    light: ["#8fa3e6", "#cad5f6", "#a9b9ee", "#c2cdf3", "#dee4f7"],
    stars: { dark: ["#dfe8ff", "#8c9fd8"], light: ["#ffffff", "#f1f4ff"] },
  },
];
export const RED = {
  id: "needs",
  says: "Something needs you",
  hue: { dark: "#e2574c", light: "#f5716a" },
};

// One light turns into the next in this many steps, each too small to see. The shortest takes about 30 minutes and the longest over three
// hours, so it's a few changes an hour, and none while a light holds.
export const STEPS = 12;
const later = (from, to) => (((to - from) % 24) + 24) % 24;
// Which two lights are on at `at`, as { a, b, part }: `part` of the way from one to the next, and 0 while `a` holds.
export function dayAt(at) {
  const sun = sunTimes(at),
    hour = hourOf(at),
    when = (one) => Object.entries(one).map(([of, by]) => sun[of] + by)[0];
  for (const [i, { id, from, to }] of DAY.entries()) {
    const next = DAY[(i + 1) % DAY.length],
      [starts, ends, turned] = [from, to, next.from].map(when);
    if (later(starts, hour) < later(starts, ends)) return { a: id, b: next.id, part: 0 };
    if (later(ends, hour) < later(ends, turned))
      return { a: id, b: next.id, part: Math.floor((later(ends, hour) / later(ends, turned)) * STEPS) / STEPS };
  }
}
