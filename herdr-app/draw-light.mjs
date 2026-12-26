#!/usr/bin/env node
// Draws the three pictures of the light behind the window, for a dark and a light theme, from its colors and shape (shared/light-colors.js) into
// mods/tc-docs/. Run it after changing one: `node herdr-app/draw-light.mjs`. A test fails while they differ.
//
// They're pictures since Herdr has no shaders, and draws a one-color svg anew at each size it's shown at. A full-color one is drawn once, this
// small, and stretched, and neighboring pixels then differ by a level or two of 255, so it shows no bands.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LIGHTS, MIDDLE, REACH, TALL, WIDE, left } from "./shared/light-colors.js";
import { FRAME, ROUND } from "./shared/folded.js";

const STOPS = 32;
export function picture([color, strong]) {
  const stops = Array.from({ length: STOPS + 1 }, (_, i) => {
    const far = i / STOPS;
    return `<stop offset="${+far.toFixed(4)}" stop-color="${color}" stop-opacity="${+(strong * left(far)).toFixed(4)}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE / 2}" height="${TALL / 2}" viewBox="0 0 ${WIDE} ${TALL}"><defs><radialGradient id="a" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${MIDDLE.x} ${MIDDLE.y}) scale(${REACH.x} ${REACH.y})">${stops.join("")}</radialGradient></defs><rect width="${WIDE}" height="${TALL}" fill="url(#a)"/></svg>\n`;
}
export const pictures = () =>
  Object.entries(LIGHTS).flatMap(([id, themes]) =>
    Object.entries(themes).map(([theme, light]) => ({ name: `light-${id}-${theme}.svg`, svg: picture(light) })),
  );

// The shade around the corner where the first pane begins (window-light.js), in one color, which the window gives it. It bends around the middle that
// the pane's own corner has, and is whole as far out as the straight ones are.
const BEND = FRAME + ROUND,
  WHOLE = ((ROUND + 4) / BEND).toFixed(4).slice(1);
export const CORNER = {
  name: "light-corner.svg",
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${BEND}" height="${BEND}" viewBox="0 0 ${BEND} ${BEND}"><defs><radialGradient id="a" gradientUnits="userSpaceOnUse" cx="${BEND}" cy="${BEND}" r="${BEND}"><stop offset="${WHOLE}" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs><rect width="${BEND}" height="${BEND}" fill="url(#a)"/></svg>\n`,
};

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const { name, svg } of [...pictures(), CORNER])
    writeFileSync(new URL(`./mods/tc-docs/${name}`, import.meta.url), svg);
