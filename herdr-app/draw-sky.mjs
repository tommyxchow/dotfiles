#!/usr/bin/env node
// Draws the pictures of the sky over the hills at the sidebar's bottom (mods/tc-side/town-sky.js, which has its colors), one for each hour
// and a calmer one of the bright hours for a dark sidebar, beside it, the wheels that turn behind what's alive there (`wheels`), and the animals on them
// (pets.mjs). Run it after changing a color or a shape: `node herdr-app/draw-sky.mjs`. A test fails while they differ.
//
// It thins out unevenly, like real air, so no line runs straight across, and each dot is a hair stronger or weaker than the one beside it: a
// long dark fade has fewer shades than dots, and even steps between those are stripes.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import { petFiles } from "./pets.mjs";
import { landFiles } from "./steps-land.mjs";
import { HOME_SKY, isCalmer, isDeep, skyFile } from "./shared/sky.js";
import {
  CALMER,
  DEEP,
  GLOWS,
  INK,
  SKY,
  STAR,
  WHEELS,
  WIDER,
  left,
  turned,
  wheelFile,
} from "./mods/tc-side/town-sky.js";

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
export function picture(hour, dark, { width = WIDE, height = TALL } = {}) {
  const isBlue = isDeep(hour, dark),
    [over, end, away] = (isBlue ? DEEP : SKY[hour]).map((color) =>
      isCalmer(hour, dark) ? between(channels(color), channels(INK), CALMER) : channels(color),
    ),
    data = Buffer.alloc(width * height * 4);
  for (let y = 0, at = 0; y < height; y++)
    for (let x = 0; x < width; x++, at += 4) {
      const up = 1 - (y + 0.5) / height,
        // Nothing sways at either end, or it would be cut off there.
        sways = SWAYS[hour] * uneven(x, y) * Math.sin(Math.PI * Math.min(1, up * 1.05)),
        part = left(up + sways, isBlue) * Math.min(1, (1 - up) / 0.12),
        [sun, wide] = GLOWS[hour] ?? [0, Infinity],
        glows = Math.exp(-(((x - width / 2) / height - sun) ** 2) / wide ** 2);
      for (const [i, n] of between(between(away, end, glows), over, turned(up + sways)).entries())
        data[at + i] = Math.round(n);
      if (y === height - 1) continue; // Behind the hills. Herdr lets a hair of the last row show over the first.
      data[at + 3] = Math.max(0, Math.min(255, Math.floor(part * 255 + chance(x, y, 9) * 2 - 0.5)));
    }
  return { width, height, data };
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
    [...new Map([false, true].map((dark) => [skyFile(hour, dark), dark])).values()].map((dark) => ({
      name: skyFile(hour, dark),
      its: picture(hour, dark),
    })),
  );
// The sidebar has its stars in a separate layer so some can twinkle. Here the few between the
// titles and the ridge are part of the night picture, so nothing needs to draw again.
function homeSky(hour, dark) {
  const sky = picture(hour, dark, HOME_SKY);
  if (hour === "night") {
    const star = channels(STAR);
    for (let i = 0; i < 40; i++) {
      const x = 2 * Math.floor((chance(i, 5) * sky.width) / 2),
        y = 30 + 2 * Math.floor(chance(i, 6) * 4);
      for (const offset of [0, 1, sky.width, sky.width + 1])
        sky.data.set([...star, Math.round(255 * (0.2 + 0.35 * chance(i, 7)))], (y * sky.width + x + offset) * 4);
    }
  } else if (dark) {
    // Keep both pictures of a changing hour quiet behind the step names. Let the low sun through below them.
    for (let y = 0; y < 40; y++) {
      const amount = 0.45 + 0.55 * soft(Math.max(0, (y - 26) / 14));
      for (let x = 0; x < sky.width; x++) sky.data[4 * (y * sky.width + x) + 3] *= amount;
    }
  }
  return sky;
}
export const homeSkies = () =>
  Object.keys(SKY).flatMap((hour) =>
    (hour === "day" ? [true, false] : [true]).map((dark) => ({
      name: skyFile(hour, dark),
      its: homeSky(hour, dark),
    })),
  );

// The wheels that turn behind a slot in the hills (mods/tc-side/town-alive.js), as drawings, one color each. At the start its top is in the slot.
// How strong a small one is all around: `rest`, and brighter toward each of `swells`, as { at, wide, most }, in degrees and in shares of whole.
const SWELLS = {
  star: {
    rest: 0.16,
    swells: [
      { at: 0, wide: 52, most: 1 },
      { at: 140, wide: 34, most: 0.4 },
      { at: 232, wide: 40, most: 0.75 },
    ],
  },
  glint: {
    rest: 0,
    swells: [
      { at: 0, wide: 30, most: 1 },
      { at: 82, wide: 22, most: 0.5 },
      { at: 150, wide: 28, most: 0.8 },
      { at: 236, wide: 24, most: 0.4 },
      { at: 296, wide: 22, most: 0.7 },
    ],
  },
  lit: { rest: 0, swells: [{ at: 0, wide: 104, most: 1, edge: 0.08 }] },
  lamp: { rest: 0.4, swells: [{ at: 0, wide: 100, most: 0.75 }] },
  gust: {
    rest: 0,
    swells: [
      { at: 0, wide: 46, most: 1 },
      { at: 165, wide: 32, most: 0.5 },
    ],
  },
};
const n = (it) => String(Math.round(it * 1000) / 1000);
function swelling({ rest, swells }, { size, far }) {
  const half = size / 2,
    parts = swells.map(({ at, wide, most, edge = 1 }, i) => {
      const turned = (at / 180) * Math.PI,
        least = Math.cos((wide / 180) * Math.PI),
        // Under half of the way around it's stronger toward the rim, so the drawing goes on past the middle for one that's lit longer.
        span = (1 - least) * edge,
        stops = [0, 0.25, 0.5, 0.75, 1].map((part) => [(least + span * part + 1) / 2, most * soft(part)]),
        [x, y] = [far * Math.sin(turned), -far * Math.cos(turned)];
      return `<linearGradient id="s${i}" gradientUnits="userSpaceOnUse" x1="${n(half - x)}" y1="${n(half - y)}" x2="${n(half + x)}" y2="${n(half + y)}">${stops
        .map(([offset, part]) => `<stop offset="${n(offset)}" stop-opacity="${n(part)}"/>`)
        .join("")}</linearGradient>`;
    }),
    disk = (more) => `<circle cx="${half}" cy="${half}" r="${half}" ${more}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><defs>${parts.join("")}</defs>${rest ? disk(`fill-opacity="${rest}"`) : ""}${parts.map((_, i) => disk(`fill="url(#s${i})"`)).join("")}</svg>\n`;
}
// Long soft patches around the rim, each of another length, as [where in degrees, how long, how thick, how strong, how far out]. They're thin enough
// to be gone at either end of their slot, where the rim is lower. A cloud is two or three, one on another's shoulder.
const PATCHES = {
  wisp: [
    [0, 50, 8, 1],
    [58, 34, 7, 0.65],
    [118, 58, 9, 0.9],
    [186, 40, 7, 0.75],
    [240, 54, 8, 1],
    [304, 36, 7, 0.6],
  ],
  cloud: [
    ...[
      [2, 104, 9, 0.9],
      [30, 58, 6, 0.55],
      [55, 128, 10, 1],
      [92, 76, 8, 0.75],
      [117, 44, 5, 0.5],
      [143, 116, 10, 0.95],
      [178, 66, 7, 0.65],
      [205, 98, 9, 0.85],
      [240, 52, 6, 0.55],
      [266, 124, 10, 1],
      [303, 70, 7, 0.7],
      [332, 90, 8, 0.8],
    ].flatMap(([at, long, thick, part], i) => [
      [at, long, thick, part],
      [at + (i % 2 ? 3 : -4), long * 0.5, thick * 0.7, part * 0.8, 3.5],
      ...(long > 95 ? [[at + (i % 3 ? 5.5 : -6), long * 0.55, thick * 0.6, part * 0.55, -3]] : []),
    ]),
  ],
};
const drifting = (patches, { size, far }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><defs><radialGradient id="p">${[
    0, 0.25, 0.5, 0.75, 1,
  ]
    .map((part) => `<stop offset="${part}" stop-opacity="${n(1 - soft(part))}"/>`)
    .join(
      "",
    )}</radialGradient></defs>${patches.map(([at, long, thick, part, out = 0]) => `<ellipse cx="${size / 2}" cy="${n(size / 2 - far - out)}" rx="${n(long / 2)}" ry="${n(thick)}" fill="url(#p)" opacity="${n(part)}" transform="rotate(${at} ${size / 2} ${size / 2})"/>`).join("")}</svg>\n`;
// Two far birds, the second a good way behind the first, lower and smaller, each with its wings another way.
const flying = ({ size, far }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><g fill="none" stroke="#000" stroke-width="1.5">${[
    [0, 0, 1, "M-4.4 0Q-2.6-2.4 0 .6Q2.6-2.4 4.4 0"],
    [-5, -5, 0.8, "M-4.4-1.4Q-2-1.6 0 .8Q2-1.6 4.4-1.4"],
  ]
    .map(
      ([at, out, times, wings]) =>
        `<path d="${wings}" transform="rotate(${at} ${size / 2} ${size / 2}) translate(${size / 2} ${n(size / 2 - far - out)}) scale(${times})"/>`,
    )
    .join("")}</g></svg>\n`;
export const wheels = () =>
  Object.entries(WHEELS).map(([name, how]) => ({
    name: wheelFile(name),
    its: PATCHES[name] ? drifting(PATCHES[name], how) : name === "birds" ? flying(how) : swelling(SWELLS[name], how),
  }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const put = (name, its, mod = "tc-side") => writeFileSync(new URL(`./mods/${mod}/${name}`, import.meta.url), its);
  for (const { name, its } of pictures()) put(name, png(its));
  for (const { name, its } of homeSkies()) put(name, png(its), "tc-docs");
  for (const { name, its } of [...wheels(), ...petFiles()]) put(name, its);
  for (const { name, its } of landFiles()) put(name, its, "tc-docs");
}
