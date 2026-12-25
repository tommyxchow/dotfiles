#!/usr/bin/env node
// Draws the pictures of the light over Home, Docs and the Inbox from its colors (shared/day-light.js), one for each light and theme, into
// mods/tc-docs/. Run it after changing a color or the shape below: `node herdr-app/draw-light.mjs`. A test fails while they differ.
//
// They're pictures since Herdr draws a one-color svg anew at each size it's shown at, and a big one stopped the window for 430ms. A
// full-color one is drawn once, this small, and stretched.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DAY, RED } from "./shared/day-light.js";

export const WIDE = 600,
  TALL = 200,
  LAMP = 260; // Where in it the lamp is, from the left. There's more of its light to the right, where a page has the room.
// How the light falls off from its middle: slowly at first and with no edge at its end, so the three read as one light.
const FALLS = [1, 0.95, 0.82, 0.65, 0.47, 0.31, 0.18, 0.09, 0.035, 0.008, 0];
// Each is an ellipse from the top edge: its color of the three, its middle, how far it reaches, and how strong it is, in the dark and in the light.
const POOLS = [
  { color: 2, x: 345, rx: 255, ry: 195, dark: 0.42, light: 0.62 },
  { color: 1, x: 200, rx: 200, ry: 190, dark: 0.32, light: 0.6 },
  { color: 0, x: LAMP, rx: 250, ry: 200, dark: 0.46, light: 0.8 },
];

// How strong all of it is: at 0.5 it's as easy to miss as the first one was (12/23), and at 1 it's the first thing on the page and not the headline.
const STRONG = 0.8;

export function picture(light, theme, strength = STRONG) {
  const by = strength * (theme === "dark" ? (light.dims ?? 1) : 1);
  const [stops, pools] = [[], []];
  POOLS.forEach(({ color, x, rx, ry, ...strong }, i) => {
    const falls = FALLS.map(
      (part, k) =>
        `<stop offset="${k / (FALLS.length - 1)}" stop-color="${light[theme][color]}" stop-opacity="${+(part * strong[theme] * by).toFixed(3)}"/>`,
    );
    stops.push(
      `<radialGradient id="p${i}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${x} 0) scale(${rx} ${ry})">${falls.join("")}</radialGradient>`,
    );
    pools.push(`<rect width="${WIDE}" height="${TALL}" fill="url(#p${i})"/>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${TALL}" viewBox="0 0 ${WIDE} ${TALL}"><defs>${stops.join("")}</defs>${pools.join("")}</svg>\n`;
}
export const pictures = () =>
  [...DAY, RED].flatMap((light) =>
    ["dark", "light"].map((theme) => ({ name: `light-${light.id}-${theme}.svg`, svg: picture(light, theme) })),
  );

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const { name, svg } of pictures()) writeFileSync(new URL(`./mods/tc-docs/${name}`, import.meta.url), svg);
