import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROLES, codeColors, dress, inkOn, nameColor } from "./look.js";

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

const contrast = (a, b) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

test("every role has a color, in our themes and in one that names none of them", () => {
  for (const [name, theme] of themes) {
    const { ansi } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8")),
      plain = { ...theme, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])) };
    for (const role of Object.keys(ROLES)) delete plain[role];
    for (const t of [dress(theme), dress(plain)])
      for (const role of Object.keys(ROLES)) assert.match(t[role], /^#[0-9a-f]{6}$/, `${name}: ${role}`);
  }
});

// Bearded's are held to the same in bearded.test.mjs, where one is made.
test("a name at rest and the line under it can be read in the sidebar, each a step quieter than the one before", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme),
      steps = [t.foreground, nameColor(t, false), t.muted, t.look.faint].map((color) => contrast(color, t.chrome));
    // `muted` is the name of one that's idle.
    assert.ok(steps[0] > 1.2 * steps[1] && steps[1] > 1.2 * steps[2] && steps[2] > steps[3], `${name}: ${steps}`);
    assert.ok(steps[3] >= 4.5, `${name}: ${steps}`);
    assert.equal(nameColor(t, true), t.foreground);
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

test("code can be read on the lighter card it's peeked at in, with its colors made to", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    for (const [kind, color] of Object.entries(codeColors(t))) {
      const seen = contrast(inkOn(t, color, t.popover), t.popover);
      assert.ok(seen >= 4.5, `${name}: ${kind} is ${seen}`);
    }
  }
});

test("the colors that words have can be read in the sidebar, on a page and on what floats", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    for (const role of [
      "foreground",
      "muted",
      "dim",
      "link",
      "removed",
      ...Object.keys(ROLES).filter((role) => role.endsWith("_words")),
    ])
      for (const under of ["chrome", "background", "popover"])
        assert.ok(contrast(t[role], t[under]) >= 4.5, `${name}: ${role} on ${under} is ${contrast(t[role], t[under])}`);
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
