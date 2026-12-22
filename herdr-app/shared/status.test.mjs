import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { named } from "./look.js";
import { statusColor } from "./status.js";

// A theme as Herdr hands it to a mod, read from the real theme file and with none of our own names in it.
const OURS = new Set(Object.keys((await import("./look.js")).ROLES));
const theme = (name) => {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
  return { ...Object.fromEntries(Object.entries(colors).filter(([role]) => !OURS.has(role))), ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])) };
};
const light = theme("flexoki-light"), dark = theme("flexoki-dark");

test("in a theme without our names, small green text takes the deeper of its two greens, so never a brighter one in dark", () => {
  assert.equal(named(light).added_words, light.ansi10);
  assert.equal(named(dark).added_words, dark.ansi2);
});

test("an added file's letter matches its count", () => {
  assert.equal(statusColor("A", named(light)), named(light).added_words);
});
