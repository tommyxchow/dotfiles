#!/usr/bin/env node
// Draws the embers along the Inbox's top edge (mods/tc-side/embers-bed.js) with the town's own renderer, so their light is the town's:
//
//   node herdr-app/draw-embers.mjs
//
// It writes `embers-dark.png` and `embers-light.png` into mods/tc-side/, each a film: how they are lit at the top, and under it each
// step of how they go out. Run it after a change to their colors or to where they lie. A test fails while they differ. It needs a graphics card and takes a few seconds.
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { HEAT, HIGH, LONG, ROWS, STAGES, heatAt } from "./mods/tc-side/embers-bed.js";
import { BOX, Blocks, KIND } from "./mods/tc-side/town-box.mjs";
import { alone, heaven, packed, photograph, setting, shader } from "./mods/tc-side/town-light.mjs";
import { GROUND, WIDE } from "./mods/tc-side/town.js";

const SHARP = 4, // Pixels for each block, as in the town's pictures.
  GLOW = { dark: 1, light: 0.4 }, // How much of their light is in the air around them.
  UNDER = GROUND; // What the town's renderer shows under its ground, which is cut off.

// Runs in the page. They're drawn as a bed on the ground and turned over, since the edge they lie on is over them, and their glow is all
// gone where the words begin. The bed is longer than the town's box, so each step is two pictures, `halves` apart, that meet in the middle.
async function film({ shots, halves, wide, high, rows, sharp, glow }) {
  const canvas = Object.assign(document.createElement("canvas"), { width: wide, height: (high * shots.length) / 2 }),
    to = canvas.getContext("2d");
  for (let i = 0; i < shots.length / 2; i++) {
    const all = Object.assign(document.createElement("canvas"), { width: wide, height: high * 2 });
    for (const [k, shot] of shots.slice(2 * i, 2 * i + 2).entries()) {
      const picture = Object.assign(new Image(), { src: `data:image/webp;base64,${shot}` });
      await picture.decode();
      const from = k * (wide / 2 - halves); // In its own pixels, where its half begins.
      all
        .getContext("2d")
        .drawImage(picture, from, 0, wide / 2, picture.height, (k * wide) / 2, 0, wide / 2, picture.height);
    }
    const bed = Object.assign(document.createElement("canvas"), { width: wide, height: high }),
      on = bed.getContext("2d", { willReadFrequently: true });
    on.scale(1, -1);
    on.drawImage(all, 0, -high);
    on.resetTransform();
    // Each block as a clean square of the color in its middle: the renderer sees them a little from above, and turned over that lit sliver
    // of their tops was a pale line under every coal.
    for (let y = 0; y < high; y += sharp)
      for (let x = 0; x < wide; x += sharp) {
        const [r, g, b, a] = on.getImageData(x + sharp / 2, y + sharp / 2, 1, 1).data;
        on.clearRect(x, y, sharp, sharp);
        on.fillStyle = `rgb(${r} ${g} ${b})`;
        if (a === 255) on.fillRect(x, y, sharp, sharp);
      }
    const one = Object.assign(document.createElement("canvas"), { width: wide, height: high }),
      at = one.getContext("2d");
    for (const [filter, strong] of [
      [`blur(${2 * sharp}px)`, glow],
      ["none", 1],
    ]) {
      Object.assign(at, { filter, globalAlpha: strong });
      at.drawImage(bed, 0, 0);
    }
    const drawn = at.getImageData(0, 0, wide, high);
    for (let y = rows * sharp; y < high; y++) {
      const stays = 1 - (y - rows * sharp + 1) / (high - rows * sharp);
      for (let x = 0; x < wide; x++) drawn.data[(y * wide + x) * 4 + 3] *= stays;
    }
    at.putImageData(drawn, 0, 0);
    to.drawImage(one, 0, i * high);
  }
  return canvas.toDataURL("image/png").split(",")[1];
}

const { launchChrome } = await import(pathToFileURL(join(homedir(), ".claude/skills/uat/walk.mjs")).href),
  browser = await launchChrome({ width: 800, height: 600, waits: 20_000 });
try {
  const { cdp } = await browser.newPage();
  for (const theme of ["dark", "light"]) {
    const shots = [];
    for (const [stage, from] of STAGES.flatMap((_, stage) => [0, LONG - WIDE].map((from) => [stage, from]))) {
      const b = new Blocks(4, false);
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < LONG; x++) {
          const heat = heatAt(x, y, stage);
          if (heat) b.put(x - from, y, 0, HEAT[theme][heat - 1], KIND.lamp);
        }
      const scene = { ground: 0, high: HIGH + UNDER, pad: null, most: false, front: 0, buildings: [] },
        told = {
          ...alone(setting(scene, { deep: b.deep, flame: null }, "night", theme, SHARP), 0),
          fog: 0,
        };
      const { fails, shots: [shot] = [] } = await cdp.evaluate(
        `(${photograph})(${JSON.stringify({ shader, heaven, told, rounds: 48, quality: 1, sliceMs: 4, inARow: 6, mostMs: 12_000, box: [BOX.wide, BOX.tall, b.deep], blocks: packed(b.all), lights: [[0, 0, 0, 0, 0, 0, 0, 0, 0]], twice: false, words: [0, 0, 1, 1], mostBehind: 1 })})`,
        40_000,
      );
      if (fails) throw new Error(fails);
      shots.push(shot);
    }
    const its = {
      shots,
      halves: (LONG - WIDE) * SHARP,
      wide: LONG * SHARP,
      high: HIGH * SHARP,
      rows: ROWS,
      sharp: SHARP,
      glow: GLOW[theme],
    };
    const drawn = await cdp.evaluate(`(${film})(${JSON.stringify(its)})`, 20_000);
    writeFileSync(new URL(`./mods/tc-side/embers-${theme}.png`, import.meta.url), Buffer.from(drawn, "base64"));
  }
} finally {
  await browser.close();
}
process.exit(0);
