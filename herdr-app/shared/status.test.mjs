import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { greenText, statusColor } from "./status.js";

// A theme as Herdr hands it to a mod, read from the real theme file.
const theme = (name) => {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
  return { ...colors, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])) };
};
const light = theme("flexoki-light"), dark = theme("flexoki-dark");

test("small green text takes the deeper of the theme's two greens, so never a brighter one in dark", () => {
  assert.equal(greenText(light), light.ansi10);
  assert.equal(greenText(dark), dark.ansi2);
});

test("an added file's letter matches its count", () => {
  assert.equal(statusColor("A", light), greenText(light));
});
