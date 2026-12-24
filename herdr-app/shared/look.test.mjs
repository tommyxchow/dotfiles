import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROLES, dress } from "./look.js";

// Our themes, and the two from before, as Herdr hands them over, and what a see-through color comes out as on a solid one.
const themes = ["tidy-dark", "tidy-light", "flexoki-dark", "flexoki-light"].map((name) => {
  const { background, ansi, colors } = JSON.parse(
    readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"),
  );
  return [name, { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }];
});
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const on = (under, color) => {
  const alpha = color.length > 7 ? parseInt(color.slice(7), 16) / 255 : 1;
  return `#${channels(under)
    .map((a, i) =>
      Math.round(a + (channels(color)[i] - a) * alpha)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
const light = (c) =>
  channels(c)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

test("every role has a color, in our themes and in one that names none of them", () => {
  for (const [name, theme] of themes) {
    const { ansi } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8")),
      plain = { ...theme, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])) };
    for (const role of Object.keys(ROLES)) delete plain[role];
    for (const t of [dress(theme), dress(plain)])
      for (const role of Object.keys(ROLES)) assert.match(t[role], /^#[0-9a-f]{6}$/, `${name}: ${role}`);
  }
});
