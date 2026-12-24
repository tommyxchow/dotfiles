import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, style } from "../test/fake-host.mjs";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { headEdge, headLamp, lamp, levelOf, pageEdge, pageLamp } = await import("./lamp.js");

test("more waiting is a stronger light, up to five", () => {
  const levels = [1, 2, 3, 4, 5, 6, 40].map(levelOf);
  assert.ok(levels.slice(1, 5).every((level, i) => level > levels[i]));
  assert.deepEqual(levels.slice(4), [1, 1, 1]);
  assert.equal(levelOf(0), levelOf(1));
});

test("each light is there before it's lit, so one can go as the other comes", () => {
  const drawn = (hue) =>
    Object.fromEntries(
      findAll(lamp(dress(theme()), "l", { hue, x: 40, reach: 100 }), (one) =>
        /^l-(needs|clear)$/.test(one.elementId),
      ).map((one) => [one.elementId, style(one, "opacity")]),
    );
  assert.deepEqual(drawn(null), { "l-needs": 0, "l-clear": 0 });
  const red = drawn("needs"),
    green = drawn("clear");
  assert.ok(red["l-needs"] > 0 && red["l-clear"] === 0 && green["l-needs"] === 0 && green["l-clear"] > 0);
});

test("red and green never mix: what comes waits for what goes, either way around", () => {
  const policy = (hue, flares) =>
    Object.fromEntries(
      findAll(lamp(dress(theme()), "l", { hue, flares, x: 40, reach: 100 }), (one) =>
        /^l-(needs|clear)$/.test(one.elementId),
      ).map((one) => [one.elementId.slice(2), style(one, "transition")[1]]),
    );
  for (const [hue, other] of [
    ["needs", "clear"],
    ["clear", "needs"],
  ])
    for (const flares of [false, true]) {
      const its = policy(hue, flares);
      assert.ok(its[hue].delay > 0 && !its[other].delay && its[other].duration <= 400, `${hue} ${flares}`);
    }
});

test("a page and the row over it draw one lamp between them, from the row's top, and neither has a lit line where they meet", () => {
  const light = { id: "l", hue: "needs", waiting: 2 },
    t = dress(theme()),
    page = pageLamp(t, light, 900),
    head = headLamp(t, light, 900);
  const box = (el) => findAll(el, (one) => one.elementId === "l-lamp")[0],
    places = (el) =>
      findAll(box(el), (one) => style(one, "w") !== undefined).map((one) =>
        ["left", "top", "w", "h", "opacity"].map((name) => style(one, name)),
      );
  assert.deepEqual(places(page), places(head));
  assert.ok(places(page).length > 3 && places(page).every(([left, , w]) => Number.isFinite(left ?? 0) && w > 0));
  assert.equal(style(box(head), "top"), -0);
  assert.ok(style(box(page), "top") < 0, "it starts over the page");
  assert.ok(!places(page).some(([, , , h]) => h === 1), "a line there would cut the light in two");
  assert.deepEqual(
    [true, false].map((off) => style(box(pageLamp(t, { ...light, off }, 900)), "opacity")),
    [0, 1],
  );
});

test("a scrolled page melts into the row over it: both are the page's own color where they meet, and neither is there at its top", (it) => {
  const t = dress(theme()),
    paints = it.mock.method(globalThis.window, "paint_path"),
    [atFoot, atTop] = [headEdge, pageEdge].map((edge) => {
      assert.deepEqual(
        [true, false].map((on) => style(edge(t, on, 900), "opacity")),
        [1, 0],
      );
      return paints.mock.calls.at(-1).arguments[1].stops.map(({ color }) => color);
    });
  assert.deepEqual([atFoot[1], atTop[0]], [t.background, t.background]);
  assert.ok(
    [atFoot[0], atTop[1]].every((color) => color.endsWith("00")),
    "and the rest of both is see-through",
  );
});

test("what needs you with nothing to count is still lit", () => {
  const [red] = findAll(
    lamp(dress(theme()), "l", { hue: "needs", waiting: undefined, x: 40, reach: 100 }),
    (one) => one.elementId === "l-needs",
  );
  assert.ok(style(red, "opacity") > 0);
});
