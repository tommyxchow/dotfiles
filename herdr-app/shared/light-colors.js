// The light behind the window (window-light.js) as numbers: its three colors, its shape and how strong it is where. To change it, change it here,
// then run `node herdr-app/draw-light.mjs`, which draws the pictures the window shows. No Herdr imports, so Node can read it.

// How big it is in the window, and its pictures. It's strongest at MIDDLE, over the sidebar.
export const WIDE = 1480,
  TALL = 320,
  MIDDLE = { x: 240, y: -50 },
  REACH = { x: 1240, y: 370 };
// Red is one deep red in every theme, since a theme's own can be orange, which turns brown over a dark page. Calm has no color of its own: a warm
// one is near the red and a cool one near the green, and then it would seem to say something.
// Each light's color, and how strong it is at its middle.
export const LIGHTS = {
  needs: { dark: ["#d9444a", 0.46], light: ["#e2585c", 0.4] },
  settled: { dark: ["#58b161", 0.32], light: ["#4aa64f", 0.36] },
  calm: { dark: ["#fff3dc", 0.09], light: ["#fffaf0", 0.7] },
};
// Where a bright line's color goes until it's clear enough against what's behind it: lighter in dark, and in light deeper but as strong a color, since
// one that only got darker looked like dirt.
export const LINES = {
  dark: { needs: "#ffffff", settled: "#ffffff" },
  light: { needs: "#c00018", settled: "#006e20" },
};
// How much of it is left so far from its middle, from 0 to 1.
export const left = (far) => (far >= 1 ? 0 : (1 - far) ** 1.8);
// How strong one is at a place in the window, if it's `strong` at its middle.
export const strengthAt = (x, y, strong) =>
  strong * left(Math.hypot((x - MIDDLE.x) / REACH.x, (y - MIDDLE.y) / REACH.y));

// From where in the window it goes out over the panes, and where it's all out (`shadeOver` in window-light.js).
export const SHADES = [480, 900];

// How much of it the sidebar's panel covers, from the panel's top down (frame.js): words further down stand on a plain color.
export const COVERS = [
  [0, 0.58],
  [130, 0.78],
  [330, 1],
];
