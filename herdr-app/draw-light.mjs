#!/usr/bin/env run-js
// Draws the three pictures of the light behind the window, for a dark and a light theme, from its colors and shape (shared/light-colors.js) into
// mods/tc-docs/. Run it after changing one: `run-js herdr-app/draw-light.mjs`. A test fails while they differ.
//
// They're pictures since Herdr has no shaders, and draws a one-color svg anew at each size it's shown at. Each is as large as it's shown, a pixel
// for a pixel, and has fine noise in it: the light falls by some twenty shades over 1,500px, and with nothing between them each shade was a stripe
// 40 to 80 wide, which an OLED shows (Tommy, 12/25: "I'm noticing some color banding").
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { pngOf } from "./draw-sky.mjs";
import { LIGHTS, SHADES, TALL, WIDE, strengthAt } from "./shared/light-colors.js";
import { FRAME } from "./shared/folded.js";

// The noise, the same at each run: what a pixel is short of its true strength goes to those around it, not always in the same shares, or the
// dots stand in rows.
const chance = (n) => {
  const h = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
// How strong each pixel is, from 0 to 255, for a light that's `strong` at its middle.
export function strengths(strong) {
  const out = Buffer.alloc(WIDE * TALL);
  let short = new Float64Array(WIDE + 2),
    under = new Float64Array(WIDE + 2);
  for (let y = 0; y < TALL; y++) {
    const back = y % 2 === 1;
    for (let i = 0; i < WIDE; i++) {
      const x = back ? WIDE - 1 - i : i,
        way = back ? -1 : 1,
        is = 255 * strengthAt(x + 0.5, y + 0.5, strong);
      const want = is + short[x + 1],
        put = is ? Math.max(0, Math.floor(want - 0.4 + 1.8 * chance(y * WIDE + x))) : 0,
        left = is ? want - put : 0;
      out[y * WIDE + x] = put;
      short[x + 1 + way] += (left * 7) / 16;
      under[x + 1 - way] += (left * 3) / 16;
      under[x + 1] += (left * 5) / 16;
      under[x + 1 + way] += left / 16;
    }
    [short, under] = [under, short.fill(0)];
  }
  return out;
}
// One color at 256 strengths, so each pixel is one byte.
export function png(color, pixels) {
  const head = Buffer.alloc(13),
    lines = Buffer.alloc(TALL * (WIDE + 1));
  head.writeUInt32BE(WIDE, 0);
  head.writeUInt32BE(TALL, 4);
  head.set([8, 3], 8);
  for (let y = 0; y < TALL; y++) pixels.copy(lines, y * (WIDE + 1) + 1, y * WIDE, (y + 1) * WIDE);
  const most = pixels.reduce((a, b) => Math.max(a, b)) + 1,
    rgb = Buffer.from(color.slice(1), "hex");
  return pngOf([
    ["IHDR", head],
    ["PLTE", Buffer.concat(Array(most).fill(rgb))],
    ["tRNS", Buffer.from(Array.from({ length: most }, (_, i) => i))],
    ["IDAT", deflateSync(lines, { level: 9 })],
  ]);
}
export const pictures = () =>
  Object.entries(LIGHTS).flatMap(([id, themes]) =>
    Object.entries(themes).map(([theme, [color, strong]]) => ({
      name: `light-${id}-${theme}.png`,
      color,
      pixels: strengths(strong),
    })),
  );

// How the light ends over the panes (`shadeOver` in window-light.js), in one color, which the window gives it: more of it from left to right and
// from top to bottom.
export const ENDS = {
  name: "light-ends.svg",
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${FRAME}" viewBox="0 0 ${WIDE} ${FRAME}"><defs><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="${SHADES[0]}" y1="0" x2="${SHADES[1]}" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="m"><rect width="${WIDE}" height="${FRAME}" fill="url(#d)"/></mask></defs><rect width="${WIDE}" height="${FRAME}" fill="url(#a)" mask="url(#m)"/></svg>\n`,
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const put = (name, its) => writeFileSync(new URL(`./mods/tc-docs/${name}`, import.meta.url), its);
  for (const { name, color, pixels } of pictures()) put(name, png(color, pixels));
  put(ENDS.name, ENDS.svg);
}
