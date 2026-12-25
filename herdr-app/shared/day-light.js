// The colors of the light over Home, Docs and the Inbox (lamp.js), all of them here: one for each time of day, and the red for when something
// waits on you. Each has three, for its brightest spot and what it throws to its left and right, once for a dark window and once for a light
// one, where the same color has to be paler, or thinned out on cream it's a stain and not a light. How strong each is, draw-light.mjs works out.
//
// To change one: change it here, then run `node herdr-app/draw-light.mjs`, which draws the pictures the window shows. None is near the red,
// which is the only one that means something.

import { hourOf, sunTimes } from "./sun.js";

// From where to where along it the light is at its brightest, as parts of its width: over the page's first words, and with no one spot that is
// the brightest, which in the sidebar looked like a line under the wrong tab.
export const BRIGHTEST = [0.2, 0.42];

// `from` and `to` are when it's wholly that light, in hours from sunrise, noon or sunset. In between, one turns into the next.
export const DAY = [
  {
    id: "dawn",
    says: "First light",
    from: { rise: -0.5 },
    to: { rise: 0.6 },
    dark: ["#ffb277", "#ffcf80", "#4f86ff"],
    light: ["#ffcf98", "#ffe39f", "#a9cbff"],
  },
  {
    id: "morning",
    says: "Morning",
    from: { rise: 1.8 },
    to: { noon: -1.2 },
    dark: ["#6cc3ee", "#8fe0d8", "#4a93e6"],
    light: ["#7fd0ff", "#a5f0e6", "#86b9ff"],
  },
  {
    id: "midday",
    says: "Midday",
    from: { noon: -0.4 },
    to: { noon: 1.4 },
    dark: ["#ffeaa6", "#ffdd80", "#3f9dff"],
    light: ["#fff08a", "#fff6b0", "#c4e8ff"],
  },
  {
    id: "golden",
    says: "The hour before sunset",
    from: { set: -1.3 },
    to: { set: -0.2 },
    dark: ["#ffab2e", "#ffd34d", "#f0902e"],
    light: ["#ffc257", "#ffe07c", "#ffb86b"],
  },
  {
    id: "dusk",
    says: "Dusk",
    from: { set: 0.3 },
    to: { set: 0.9 },
    dark: ["#a976ea", "#c78be6", "#4c5be0"],
    light: ["#c493ff", "#dcaeff", "#8f9dff"],
  },
  {
    id: "night",
    says: "Night",
    from: { set: 1.9 },
    to: { rise: -1.4 },
    dark: ["#4d6fd6", "#3b57ad", "#3345a8"],
    light: ["#8199f2", "#8da6e8", "#7c86e6"],
  },
];
export const RED = {
  id: "needs",
  says: "Something needs you",
  dark: ["#e2574c", "#da5450", "#c94a72"],
  light: ["#f5716a", "#fa8778", "#f0819b"],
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
