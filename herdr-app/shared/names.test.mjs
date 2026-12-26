import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { style } from "../test/fake-host.mjs";
import { contrast, dress, mix } from "./look.js";
import { nameRed, taskWords, whoWords } from "./names.js";

const { div } = await import("gpui-kit");
const themeOf = (name) => {
  const { colors, ...rest } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
  return dress({ ...rest, ...colors });
};
// A fill that lets some of what's under it through, as it looks there.
const over = (fill, under) =>
  fill.length > 7 ? mix(under.slice(0, 7), fill.slice(0, 7), parseInt(fill.slice(7), 16) / 255) : fill;

for (const name of ["tidy-dark", "tidy-light"]) {
  test(`${name}: the red of a name reads well at rest, on the open row and under the pointer`, () => {
    const t = themeOf(name);
    for (const fill of [t.chrome, t.selected, t.hover])
      assert.ok(
        contrast(nameRed(t), over(fill, t.chrome)) >= 4.5,
        `${fill}: ${contrast(nameRed(t), over(fill, t.chrome))}`,
      );
  });
  test(`${name}: a task and who does it differ in weight and in how loud they are`, () => {
    const t = themeOf(name),
      loud = (el) => contrast(style(el, "text_color"), t.chrome),
      who = whoWords(t, div());
    for (const under of [false, true]) {
      const task = taskWords(t, div(), { under });
      assert.ok(style(task, "font_medium") !== undefined && style(who, "font_medium") === undefined);
      assert.ok(loud(task) > loud(who) * 1.2, `${loud(task)} beside ${loud(who)}`);
    }
  });
}
