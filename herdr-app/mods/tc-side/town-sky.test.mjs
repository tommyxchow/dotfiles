// Tests for town-sky.js and its pictures (draw-sky.mjs). Run: node --test herdr-app/mods/tc-side/town-sky.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { TALL, WIDE, homeSkies, pictures, wheels } from "../../draw-sky.mjs";
import { decodePng } from "../../settle.mjs";
import { WHEELS, WIDER, airIn, skyTall } from "./town-sky.js";

const all = pictures();
const alpha = ({ data }, x, y) => data[(y * WIDE + x) * 4 + 3];

test("the sidebar and Home have exactly the skies drawn for them, clear along the top", () => {
  for (const [folder, skies] of [
    ["tc-side", all],
    ["tc-docs", homeSkies()],
  ]) {
    const dir = new URL(`../${folder}/`, import.meta.url);
    const here = readdirSync(dir).filter((name) => /^sky-.*\.png$/.test(name));
    assert.deepEqual(here.sort(), skies.map(({ name }) => name).sort());
    for (const { name, its } of skies) {
      const { width, height, data } = decodePng(readFileSync(new URL(name, dir)));
      assert.deepEqual([width, height], [its.width, its.height]);
      assert.ok(data.equals(its.data), `${folder}/${name}: run node herdr-app/draw-sky.mjs`);
      for (let x = 0; x < width; x++) assert.ok(data[4 * x + 3] <= 2, `${name}: edge at ${x}`);
    }
  }
});

test("the wheels that turn behind the hills are the ones draw-sky.mjs draws now, and there are no others", () => {
  const all = wheels(),
    here = readdirSync(import.meta.dirname).filter((name) => name.startsWith("turns-"));
  assert.deepEqual(here.sort(), all.map(({ name }) => name).sort());
  for (const { name, its } of all) {
    assert.equal(readFileSync(new URL(name, import.meta.url), "utf8"), its, `${name}: run node herdr-app/draw-sky.mjs`);
    assert.doesNotMatch(its, /NaN|undefined/, name);
  }
  for (const [name, { size, far }] of Object.entries(WHEELS)) assert.ok(far < size / 2, `${name}: its slot is on it`);
});

test("the sky has no edge: nothing of it is left at its top, and no two rows of it differ by enough to see a line", () => {
  for (const { name, its } of all) {
    const rows = Array.from({ length: TALL - 1 }, (_, y) => {
      let sum = 0;
      for (let x = 0; x < WIDE; x++) sum += alpha(its, x, y);
      return sum / WIDE;
    });
    assert.ok(rows[0] < 1.5, `${name}: ${rows[0]} at its top`);
    assert.ok(rows.at(-1) > 235, `${name}: ${rows.at(-1)} at the horizon`);
    for (let y = 1; y < rows.length; y++) assert.ok(Math.abs(rows[y] - rows[y - 1]) < 9, `${name}, row ${y}`);
  }
});

test("it fills the free room and never the sidebar's upper half, gives way to a long list, and is always as wide as the sidebar", () => {
  const at = (how) => skyTall({ town: 168, horizon: 62, whole: 1600, ...how });
  assert.equal(at({ free: 0 }), 106, "under a long list it ends where the hills' own room does");
  assert.ok(at({ free: 140 }) > 106 + 140, "a hair of it lies under the last rows");
  assert.equal(at({ free: 1200 }) + 62, 800);
  assert.ok(at({ free: 0, wide: 900 }) * WIDER >= 900);
  assert.equal(airIn(500), 0, "a short sidebar's list has all the room");
  assert.ok(airIn(1700) > airIn(900) && airIn(4000) === 140);
});
