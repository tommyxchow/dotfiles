#!/usr/bin/env node
// Draws the pictures of the sky over the hills at the sidebar's bottom (mods/tc-side/town-sky.js, which has its colors), one for each hour
// and a calmer one of the bright hours for a dark sidebar, beside it. Run it after changing a color or the shape: `node herdr-app/draw-sky.mjs`. A test fails while they differ.
//
// It thins out unevenly, like real air, so no line runs straight across, and each dot is a hair stronger or weaker than the one beside it: a
// long dark fade has fewer shades than dots, and even steps between those are stripes.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import { CALMER, INK, SKY, WIDER, isCalmer, left, skyFile, turned } from "./mods/tc-side/town-sky.js";

export const TALL = 100,
  WIDE = TALL * WIDER;
const channels = (color) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)),
  between = (a, b, part) => a.map((one, i) => one + (b[i] - one) * part);
const chance = (a, b, c = 0) => {
  let h = (Math.imul(a + 101, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 3, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const soft = (n) => n * n * (3 - 2 * n);
// Smooth hills and hollows between -1 and 1, one about every `wide` by `tall` dots.
const waves = (x, y, wide, tall, nth) => {
  const [across, down] = [x / wide, y / tall],
    [i, j] = [Math.floor(across), Math.floor(down)],
    [u, v] = [soft(across - i), soft(down - j)],
    at = (a, b) => chance(i + a, j + b, nth) * 2 - 1;
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
};
// How much higher or lower the air is there: long flat layers, with finer ones in them.
const uneven = (x, y) => 0.62 * waves(x, y, 74, 23, 1) + 0.28 * waves(x, y, 31, 9, 2) + 0.1 * waves(x, y, 13, 4, 3);
// Clouds in the low sun. By day that much reads as a storm over a dark sidebar.
const SWAYS = { dawn: 0.26, dusk: 0.3, day: 0.1, night: 0.1 };

// As { width, height, data } in RGBA, from its top down to the horizon.
export function picture(hour, dark) {
  const [over, end] = SKY[hour].map((color) =>
      isCalmer(hour, dark) ? between(channels(color), channels(INK), CALMER) : channels(color),
    ),
    data = Buffer.alloc(WIDE * TALL * 4);
  for (let y = 0, at = 0; y < TALL; y++)
    for (let x = 0; x < WIDE; x++, at += 4) {
      const up = 1 - (y + 0.5) / TALL,
        // Nothing sways at either end, or it would be cut off there.
        sways = SWAYS[hour] * uneven(x, y) * Math.sin(Math.PI * Math.min(1, up * 1.05)),
        part = left(up + sways) * Math.min(1, (1 - up) / 0.12);
      for (const [i, n] of between(end, over, turned(up + sways)).entries()) data[at + i] = Math.round(n);
      if (y === TALL - 1) continue; // Behind the hills. Herdr lets a hair of the last row show over the first.
      data[at + 3] = Math.max(0, Math.min(255, Math.floor(part * 255 + chance(x, y, 9) * 2 - 0.5)));
    }
  return { width: WIDE, height: TALL, data };
}
// A PNG file of its named parts, for draw-light.mjs too.
export const pngOf = (parts) =>
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ...[...parts, ["IEND", Buffer.alloc(0)]].map(([type, body]) => {
      const named = Buffer.concat([Buffer.from(type, "ascii"), body]),
        out = Buffer.alloc(named.length + 8);
      out.writeUInt32BE(body.length, 0);
      named.copy(out, 4);
      out.writeUInt32BE(crc32(named), named.length + 4);
      return out;
    }),
  ]);
function png({ width, height, data }) {
  const stride = width * 4,
    raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0, to = 0; y < height; y++) {
    raw[to++] = 2; // Each line as what differs from the one above.
    for (let i = y * stride; i < (y + 1) * stride; i++) raw[to++] = data[i] - (y ? data[i - stride] : 0);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return pngOf([
    ["IHDR", head],
    ["IDAT", deflateSync(raw, { level: 9 })],
  ]);
}
export const pictures = () =>
  Object.keys(SKY).flatMap((hour) =>
    [...new Set([false, isCalmer(hour, true)])].map((dark) => ({
      name: skyFile(hour, dark),
      its: picture(hour, dark),
    })),
  );

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const { name, its } of pictures()) writeFileSync(new URL(`./mods/tc-side/${name}`, import.meta.url), png(its));
