import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROLES, codeColors, dress } from "./look.js";

// Our themes as Herdr hands them over, and what a see-through color comes out as on a solid one.
const themes = ["tidy-dark", "tidy-light"].map((name) => {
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

test("a row pointed at, selected, both, and pressed each look different, each clearer than the one before", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme),
      { over, on: selected, onOver, press } = t.look;
    for (const under of ["background", "chrome", "popover"]) {
      const steps = [theme[under], ...[over, selected, onOver, press].map((fill) => on(theme[under], fill))].map((c) =>
        channels(c).reduce((sum, v) => sum + v, 0),
      );
      for (let i = 1; i < steps.length; i++) {
        const more = (steps[i] - steps[i - 1]) * (name === "tidy-dark" ? 1 : -1);
        assert.ok(more >= 12, `${name}, on ${under}: step ${i} is ${more} of 765`);
      }
    }
    assert.equal(t.pressed, press);
  }
});

test("a theme that names its own colors for code, for fills and for what's new has them, and Tidy keeps the terminal's", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    assert.deepEqual(
      [codeColors(t).keyword, codeColors(t).string, codeColors(t, true).string, codeColors(t).comment],
      [theme.ansi5, theme.ansi2, theme.added_words, theme.dim],
      name,
    );
    const own = dress({
      ...theme,
      tint: "#808890",
      unread_wash: "#604080",
      code_keyword: "#123456",
      code_string: "#654321",
    });
    assert.deepEqual(
      [codeColors(own).keyword, codeColors(own).string, codeColors(own, true).string],
      ["#123456", "#654321", "#654321"],
    );
    assert.equal(own.look.over, "#80889010");
    assert.notEqual(own.look.fresh, t.look.fresh);
  }
});
