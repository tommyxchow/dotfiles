#!/usr/bin/env node
// Draws the pictures of the light over Home, Docs and the Inbox from its colors (shared/day-light.js), one for each light and theme, into
// mods/tc-docs/. Run it after changing a color or the shape below: `node herdr-app/draw-light.mjs`. A test fails while they differ.
//
// They're pictures since Herdr draws a one-color svg anew at each size it's shown at, and a big one stopped the window for 430ms. A
// full-color one is drawn once, this small, and stretched.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BRIGHTEST, DAY, RED } from "./shared/day-light.js";

const channels = (color) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)),
  mix = (from, to, share) =>
    `#${channels(from)
      .map((one, i) =>
        Math.round(one + (channels(to)[i] - one) * share)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;

export const WIDE = 1000,
  TALL = 200;
// How strong it is along the edge, and how much of that is left on the way down, each in even steps. Both start and end with no corner in them, so
// nothing shows where it stops. It was three round pools: at the sidebar's width they made one blob, which was the first thing you saw there.
const LONG_STEPS = 24,
  DEEP = [1, 0.8, 0.62, 0.47, 0.34, 0.235, 0.15, 0.085, 0.04, 0.012, 0],
  FAR = 0.94; // Where along it the light is gone.
const soft = (share) => share * share * (3 - 2 * share);
const [FROM, TO] = BRIGHTEST;
export const along = (x) => (x >= FAR ? 0 : soft(Math.min(1, x / FROM, (FAR - x) / (FAR - TO))));
export const deep = (y) => {
  const at = Math.min(1, y) * (DEEP.length - 1),
    i = Math.min(DEEP.length - 2, Math.floor(at));
  return DEEP[i] + (DEEP[i + 1] - DEEP[i]) * (at - i);
};
// Its three colors from the left end through the brightest part to the right.
export const colorAt = ([core, near, far], x) =>
  x < TO ? mix(near, core, Math.min(1, x / FROM)) : mix(core, far, Math.min(1, (x - TO) / (0.8 - TO)));
// How strong the red is where it's brightest: more, and it's the first thing on the page and not the words.
const STRONG = { dark: 0.36, light: 0.38 },
  // A light of the day changes the page this much of what the red does, whichever it is. As loud as the red, the red says nothing, and a bright color
  // like midday's lights a page more than a deep one just as strong.
  CALM = 0.75,
  PAGE = { dark: "#0f0f0e", light: "#faf9f7" };
const changes = (light, theme) => {
  const page = channels(PAGE[theme]);
  return Math.max(...channels(light[theme][0]).map((one, i) => Math.abs(one - page[i])));
};
export const strength = (light, theme) =>
  light === RED ? STRONG[theme] : (STRONG[theme] * CALM * changes(RED, theme)) / changes(light, theme);

export function picture(light, theme) {
  const strong = strength(light, theme),
    stops = Array.from({ length: LONG_STEPS + 1 }, (_, i) => {
      const x = i / LONG_STEPS;
      return `<stop offset="${+x.toFixed(4)}" stop-color="${colorAt(light[theme], x)}" stop-opacity="${+(strong * along(x)).toFixed(4)}"/>`;
    }),
    fades = DEEP.map((left, i) => `<stop offset="${i / (DEEP.length - 1)}" stop-color="#fff" stop-opacity="${left}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${TALL}" viewBox="0 0 ${WIDE} ${TALL}"><defs><linearGradient id="a">${stops.join("")}</linearGradient><linearGradient id="d" x2="0" y2="1">${fades.join("")}</linearGradient><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDE}" height="${TALL}"><rect width="${WIDE}" height="${TALL}" fill="url(#d)"/></mask></defs><rect width="${WIDE}" height="${TALL}" fill="url(#a)" mask="url(#m)"/></svg>\n`;
}
export const pictures = () =>
  [...DAY, RED].flatMap((light) =>
    ["dark", "light"].map((theme) => ({ name: `light-${light.id}-${theme}.svg`, svg: picture(light, theme) })),
  );

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const { name, svg } of pictures()) writeFileSync(new URL(`./mods/tc-docs/${name}`, import.meta.url), svg);
