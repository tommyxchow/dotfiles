#!/usr/bin/env node
// Draws the pictures of the light over Home, Docs and the Inbox from its colors (shared/day-light.js), one for each light and theme, into
// mods/tc-docs/. Run it after changing a color, the shape below or the embers: `node herdr-app/draw-light.mjs`. A test fails while they differ.
//
// Each is a pixel sky in the town's blocks, which hangs from the top edge: one calm color behind the line of words, and under it the horizon, which
// breaks up into level wisps, so it fades by having fewer and darker blocks. The red is the Inbox's embers over again (draw-embers.mjs).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { decodePng } from "./settle.mjs";
import { ENDS as BED_ENDS, HIGH as BED_HIGH, LONG as BED_LONG } from "./mods/tc-side/embers-bed.js";
import { chance } from "./mods/tc-side/town.js";
import { DAY, HIGH, LONG, RED } from "./shared/day-light.js";

export const SHARP = 4; // Pixels for each block, so it's as sharp on a screen of 200%.
const TONES = [3.5, 16.3, 18.3, 20.4, 22], // About the row each of the five ends in. The second is the one behind the words, so it's the tall one.
  TORN = 3.4, // How many rows the wisps go up and down from there, and
  TORN_LOW = 6.5, // how many under the words, where the sky comes to pieces.
  WORDS_END = 15, // The row the letters end in.
  WIDE = 4; // How many blocks wide the smallest piece is. One alone looks like a dead pixel.
// How long and how high the wisps are, in blocks, and how much each size counts. Their lengths go into LONG, or two pictures wouldn't meet.
const WISPS = [
  { long: 32, high: 2.4, much: 0.6 },
  { long: 12, high: 1.2, much: 0.4 },
];
const eased = (part) => part * part * (3 - 2 * part);
function wisp(x, y, { long, high }, seed) {
  const [i, j] = [Math.floor(x / long), Math.floor(y / high)],
    [across, down] = [eased(x / long - i), eased(y / high - j)],
    at = (i, j) => chance(i % (LONG / long), seed * 100 + j),
    row = (j) => at(i, j) * (1 - across) + at(i + 1, j) * across;
  return row(j) * (1 - down) + row(j + 1) * down;
}
// Which of the tones a block has, from 0 at the edge, or -1 for none. It's the same for every time of day, so one turns into the next in place.
export function toneAt(x, y) {
  const from = Math.floor(x / WIDE) * WIDE,
    torn = WISPS.reduce((sum, one, i) => sum + one.much * wisp(from, y, one, i + 1), 0) - 0.5;
  if (y < WORDS_END) return y + 0.5 + torn * 2 * TORN < TONES[0] ? 0 : 1;
  return TONES.findIndex((ends) => y + 0.5 + torn * 2 * TORN_LOW < ends);
}
// The stars stand where no line of words does, over a page or in the Inbox, or one would read as a full stop. A few are bright.
const STAR_ROWS = [1, 2, 3, 17, 18, 19],
  STARS = 0.009;
export const starAt = (x, y) =>
  STAR_ROWS.includes(y) && toneAt(x, y) >= 0 && chance(x, 700 + y) < STARS ? (chance(x, 800 + y) < 0.35 ? 0 : 1) : -1;

const rgb = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
function sky(light, theme) {
  const picture = { width: LONG * SHARP, height: HIGH * SHARP, data: Buffer.alloc(LONG * HIGH * SHARP * SHARP * 4) };
  for (let y = 0; y < HIGH; y++)
    for (let x = 0; x < LONG; x++) {
      const [tone, star] = [toneAt(x, y), light.stars ? starAt(x, y) : -1];
      if (tone < 0) continue;
      const block = Buffer.from([...rgb(star < 0 ? light[theme][tone] : light.stars[theme][star]), 255]);
      for (let row = 0; row < SHARP; row++) {
        const from = ((y * SHARP + row) * picture.width + x * SHARP) * 4;
        picture.data.fill(block, from, from + SHARP * 4);
      }
    }
  return picture;
}
// The Inbox's bed as it's lit, there and back, so it goes on seamlessly too, without its right end, which breaks up where the sidebar ends. That's a
// little short of what goes into a sky, so its first few blocks are there twice.
const WHOLE = BED_LONG - BED_ENDS,
  FITS = LONG / 2,
  thereAndBack = (many) => [...Array(many).keys(), ...[...Array(many).keys()].reverse()],
  BED = [...thereAndBack(WHOLE), ...thereAndBack(FITS / 2 - WHOLE)];
function embers(theme) {
  const film = decodePng(readFileSync(new URL(`./mods/tc-side/embers-${theme}.png`, import.meta.url))),
    picture = { width: LONG * SHARP, height: HIGH * SHARP, data: Buffer.alloc(LONG * HIGH * SHARP * SHARP * 4) };
  for (const [to, block] of [...BED, ...BED].entries())
    for (let y = 0; y < BED_HIGH * SHARP; y++) {
      const from = (y * film.width + block * SHARP) * 4;
      film.data.copy(picture.data, (y * picture.width + to * SHARP) * 4, from, from + SHARP * 4);
    }
  return picture;
}
// As a PNG with its see-through part, which settle.mjs leaves out.
function encoded({ width, height, data }) {
  const line = width * 4,
    raw = Buffer.alloc((line + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (line + 1) + 1, y * line, (y + 1) * line);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8);
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, "ascii"), body]),
      ends = [named.length - 4, crc32(named)].map((one) => {
        const four = Buffer.alloc(4);
        four.writeUInt32BE(one);
        return four;
      });
    return Buffer.concat([ends[0], named, ends[1]]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
export const pictures = () =>
  [...DAY, RED].flatMap((light) =>
    ["dark", "light"].map((theme) => ({
      name: `light-${light.id}-${theme}.png`,
      picture: light === RED ? embers(theme) : sky(light, theme),
    })),
  );

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const { name, picture } of pictures())
    writeFileSync(new URL(`./mods/tc-docs/${name}`, import.meta.url), encoded(picture));
}
